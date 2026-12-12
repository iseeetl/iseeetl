import { enablePush } from '@/api/devicePush';
import { confirmedDeliveryId, rememberPushConsent, PUSH_IDENTITY_CHANGE } from './onesignalHelpers.js';
import { captureAuthSnapshot, isAuthSnapshotCurrent } from '@/store/root/authRuntime.js';

function permissionOf(os) {
  const native = globalThis.Notification?.permission;
  if (native === 'denied') return 'denied';
  if (!os?.Notifications || !os.User?.PushSubscription) return 'loading';
  if (os.Notifications.isPushSupported?.() === false) return 'unsupported';
  return native || (os.Notifications.permission ? 'granted' : 'default');
}

// This is the browser's subscription, independent of the account's delivery preferences.
export function devicePushState(os = globalThis.OneSignal, userId) {
  const owner = confirmedDeliveryId(userId, os) ? userId : null;
  const permission = permissionOf(os);
  const subscription = os?.User?.PushSubscription;
  const optedIn = subscription?.optedIn === true;
  const subscribed = optedIn && Boolean(subscription.id);
  return {
    supported: permission !== 'unsupported' && permission !== 'loading',
    permission,
    optedIn,
    subscribed,
    owner,
    ready: permission === 'granted' && subscribed && Boolean(owner),
  };
}

export function watchDevicePush(callback, store) {
  let active = true;
  let os;
  const sync = () => {
    if (!active) return;
    const subject = store && captureAuthSnapshot(store);
    callback(devicePushState(os, subject?.subjectType === 'user' ? subject.subjectId : null));
  };
  const listen = (sdk) => {
    if (!active || os || !sdk?.User?.PushSubscription || !sdk.Notifications) return;
    os = sdk;
    os.User.addEventListener?.('change', sync);
    os.User.PushSubscription.addEventListener?.('change', sync);
    os.Notifications.addEventListener?.('permissionChange', sync);
    sync();
  };
  if (window.OneSignal?.User?.PushSubscription && window.OneSignal.Notifications) {
    listen(window.OneSignal);
  } else {
    sync();
    window.OneSignalDeferred ||= [];
    window.OneSignalDeferred.push(listen);
  }
  window.addEventListener(PUSH_IDENTITY_CHANGE, sync);
  window.addEventListener('focus', sync);
  document.addEventListener('visibilitychange', sync);
  return () => {
    active = false;
    window.removeEventListener(PUSH_IDENTITY_CHANGE, sync);
    os?.User?.removeEventListener?.('change', sync);
    os?.User?.PushSubscription?.removeEventListener?.('change', sync);
    os?.Notifications.removeEventListener?.('permissionChange', sync);
    window.removeEventListener('focus', sync);
    document.removeEventListener('visibilitychange', sync);
  };
}

class DevicePushError extends Error {
  constructor(code, cause) {
    super(code, { cause });
    this.code = code;
  }
}

// The subscription ID and the login identity can arrive in later SDK change events.
function waitForChange(target, confirmed, code) {
  if (confirmed()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      target.removeEventListener?.('change', check);
      if (confirmed()) resolve();
      else reject(new DevicePushError(code));
    };
    const check = () => {
      if (confirmed()) finish();
    };
    const timer = setTimeout(finish, 5000);
    target.addEventListener?.('change', check);
  });
}

export async function setDevicePush(enabled, { store, os = globalThis.OneSignal }) {
  const snapshot = captureAuthSnapshot(store);
  const userId = snapshot.subjectId;
  const readDevice = () => devicePushState(os, userId);
  const initial = readDevice();
  if (snapshot.subjectType !== 'user' || !userId) throw new DevicePushError('identity');
  if (!initial.supported || initial.permission === 'denied') throw new DevicePushError(initial.permission);

  let subscription = os.User.PushSubscription;
  let identity;
  const ownsDevice = () => Boolean(identity && isAuthSnapshotCurrent(snapshot) &&
    confirmedDeliveryId(userId, os, true) === identity);
  const checkIdentity = () => {
    if (!ownsDevice()) throw new DevicePushError('identity');
  };
  let phase = 'failed';
  let started = false;
  try {
    if (!enabled) {
      identity = confirmedDeliveryId(userId, os);
      if (!identity || !initial.ready) throw new DevicePushError('identity');
      await subscription.optOut();
      await waitForChange(subscription, () => subscription.optedIn === false, 'unconfirmed');
      checkIdentity();
      rememberPushConsent(identity, false);
      return readDevice();
    }

    // Permission must be requested directly in the button gesture on iOS.
    if (initial.permission !== 'granted') {
      await os.Notifications.requestPermission();
      const { permission } = readDevice();
      if (permission !== 'granted') throw new DevicePushError(permission === 'denied' ? 'denied' : 'dismissed');
      if (!isAuthSnapshotCurrent(snapshot)) throw new DevicePushError('identity');
    }

    phase = 'identity';
    identity = await store.dispatch('doEnsureOneSignalIdentity', { enable: true });
    if (!identity || !isAuthSnapshotCurrent(snapshot)) throw new DevicePushError('identity');
    await waitForChange(os.User, () => os.User.externalId === identity, 'identity');
    checkIdentity();

    phase = 'failed';
    // Login may replace the SDK's subscription object.
    subscription = os.User.PushSubscription;
    if (readDevice().permission !== 'granted') throw new DevicePushError('unconfirmed');
    if (!readDevice().subscribed) {
      started = !subscription.optedIn;
      await subscription.optIn();
    }
    await waitForChange(subscription, () => readDevice().subscribed, 'unconfirmed');
    checkIdentity();
    if (readDevice().permission !== 'granted') throw new DevicePushError('unconfirmed');

    // The server also checks the destination when delivery was already enabled.
    phase = 'account';
    const response = await enablePush(identity);
    checkIdentity();
    if (response?.data?.push_enabled !== true) throw new DevicePushError('account');
    const device = readDevice();
    if (!device.subscribed || device.permission !== 'granted') throw new DevicePushError('unconfirmed');
    if (store.state?.user?.pushEnabled !== true) store.commit('setPushEnabled', true);
    rememberPushConsent(identity, true);
    const current = readDevice();
    if (!current.ready) throw new DevicePushError('unconfirmed');
    return current;
  } catch (error) {
    if (started && subscription.optedIn && ownsDevice()) {
      try {
        await subscription.optOut();
        await waitForChange(subscription, () => subscription.optedIn === false, 'unconfirmed');
      } catch (cause) {
        throw new DevicePushError('unconfirmed', cause);
      }
    }
    if (error instanceof DevicePushError) throw error;
    if (readDevice().permission === 'denied') throw new DevicePushError('denied', error);
    throw new DevicePushError(phase, error);
  }
}
