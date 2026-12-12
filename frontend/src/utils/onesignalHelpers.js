export const ONESIGNAL_SDK_URL = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
export const ONESIGNAL_SDK_SCRIPT_ID = 'iseeetl-onesignal-sdk';
export const ONESIGNAL_SDK_LOAD_TIMEOUT_MS = 5000;

export function initializeOneSignal(
  appId = import.meta.env.VITE_ONESIGNAL_APP_ID,
  windowRef = typeof window === 'undefined' ? null : window
) {
  const normalizedAppId = appId == null ? '' : String(appId).trim();
  if (!windowRef || !normalizedAppId || windowRef.__iseeetlOneSignalInitQueued) return false;

  windowRef.__iseeetlOneSignalInitQueued = true;
  windowRef.OneSignalDeferred = windowRef.OneSignalDeferred || [];
  windowRef.OneSignalDeferred.push(async (oneSignal) => {
    if (!windowRef.__iseeetlOneSignalInitPromise) {
      windowRef.__iseeetlOneSignalInitPromise = Promise.resolve().then(() =>
        oneSignal.init({
          appId: normalizedAppId,
          notifyButton: { enable: false },
          // Permission and subscription changes are initiated by this browser's setup button.
          autoResubscribe: false,
          welcomeNotification: { disable: true },
          promptOptions: { slidedown: { prompts: [{ type: 'push', autoPrompt: false }] } },
        })
      );
    }
    await windowRef.__iseeetlOneSignalInitPromise;
  });
  return true;
}

export function loadOneSignalSdk(
  documentRef = typeof document === 'undefined' ? null : document,
  windowRef = typeof window === 'undefined' ? null : window
) {
  if (!documentRef || !windowRef) return Promise.resolve(false);
  if (windowRef.__iseeetlOneSignalSdkPromise) return windowRef.__iseeetlOneSignalSdkPromise;

  const existingScript = documentRef.getElementById(ONESIGNAL_SDK_SCRIPT_ID);
  if (existingScript?.dataset?.loaded === 'true') return Promise.resolve(true);

  const script = existingScript || documentRef.createElement('script');
  if (!existingScript) {
    script.id = ONESIGNAL_SDK_SCRIPT_ID;
    script.src = ONESIGNAL_SDK_URL;
    script.defer = true;
  }

  const loading = new Promise((resolve, reject) => {
    let settled = false;
    let timeoutId;

    const cleanup = () => {
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
      windowRef.clearTimeout(timeoutId);
    };
    const settle = (callback) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const handleLoad = () => {
      settle(() => {
        script.dataset.loaded = 'true';
        resolve(true);
      });
    };
    const handleError = () => {
      settle(() => {
        if (windowRef.__iseeetlOneSignalSdkPromise === loading) {
          windowRef.__iseeetlOneSignalSdkPromise = null;
        }
        script.remove();
        reject(new Error('OneSignal SDK failed to load'));
      });
    };
    const handleTimeout = () => {
      settle(() => {
        if (windowRef.__iseeetlOneSignalSdkPromise === loading) {
          windowRef.__iseeetlOneSignalSdkPromise = null;
        }
        script.remove();
        reject(new Error('OneSignal SDK load timed out'));
      });
    };

    script.addEventListener('load', handleLoad, { once: true });
    script.addEventListener('error', handleError, { once: true });
    timeoutId = windowRef.setTimeout(handleTimeout, ONESIGNAL_SDK_LOAD_TIMEOUT_MS);
    if (!existingScript) documentRef.head.appendChild(script);
  });

  windowRef.__iseeetlOneSignalSdkPromise = loading;
  return loading;
}

export async function initializeOneSignalSdk(
  appId = import.meta.env.VITE_ONESIGNAL_APP_ID,
  windowRef = typeof window === 'undefined' ? null : window,
  documentRef = typeof document === 'undefined' ? null : document
) {
  const queued = initializeOneSignal(appId, windowRef);
  if (!queued && !windowRef?.__iseeetlOneSignalInitQueued) return false;

  return loadOneSignalSdk(documentRef, windowRef);
}

// OneSignal is shared across accounts in the same browser. Never infer ownership
// from permission or optedIn alone, and never persist a successful SDK login.
const consentKey = 'iseeetl.devicePush.delivery';
export const PUSH_IDENTITY_CHANGE = 'iseeetl:push-identity';
let current;
let operations = Promise.resolve();

function notifyIdentity() {
  window.dispatchEvent(new Event(PUSH_IDENTITY_CHANGE));
}

function runInOrder(operation) {
  const result = operations.then(operation);
  operations = result.catch(() => {});
  return result;
}

function hasConsent(id) {
  try { return localStorage.getItem(consentKey) === id; } catch { return false; }
}

export function rememberPushConsent(id, enabled) {
  if (enabled && current?.deliveryId === id) {
    current.pending = false;
    notifyIdentity();
  }
  try {
    if (enabled) localStorage.setItem(consentKey, id);
    else if (hasConsent(id)) localStorage.removeItem(consentKey);
  } catch { /* The active SDK identity is still available in this browser. */ }
}

export function confirmedDeliveryId(userId, sdk = globalThis.OneSignal, includePending = false) {
  if (current?.pending && !includePending) return null;
  if (!userId || current?.userId !== userId || !current.confirmed || !current.isCurrent()) return null;
  return current.deliveryId === sdk?.User?.externalId ? current.deliveryId : null;
}

export function waitForPushLogin(userId) {
  return current?.userId === userId ? current?.result : null;
}

export function logoutOneSignal(isCurrent) {
  current = null;
  notifyIdentity();
  return runInOrder(async () => {
    if (isCurrent()) await window.OneSignal?.logout?.();
  });
}

export function maybeLoginOneSignal(extId, {
  userId, deliveryId, enable = false, isCurrent = () => true,
} = {}) {
  const legacy = String(extId || '').trim();
  if (!legacy) return Promise.resolve(null);
  const session = { userId, deliveryId: deliveryId || legacy, confirmed: false, pending: enable, isCurrent };
  current = session;
  notifyIdentity();
  const active = () => current === session && isCurrent();
  session.result = new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      if (active()) {
        current = null;
        notifyIdentity();
      }
      resolve(null);
    }, ONESIGNAL_SDK_LOAD_TIMEOUT_MS);
    const complete = (value) => {
      window.clearTimeout(timer);
      resolve(value);
    };
    try {
      window.OneSignalDeferred ||= [];
      window.OneSignalDeferred.push(async (sdk) => {
        try {
          if (!window.__iseeetlOneSignalInitPromise || !active()) return complete(null);
          await window.__iseeetlOneSignalInitPromise;
          const id = await runInOrder(async () => {
            if (!active()) return null;
            const previous = sdk.User?.externalId;
            const destination = session.deliveryId;
            const returning = previous === destination || ((!previous || previous === legacy) && hasConsent(destination));
            // Never transfer an unrelated active subscription to the next account on login.
            if (!enable && !returning && sdk.User?.PushSubscription?.optedIn) {
              // Detach only this browser from the previous user. Keep an old destination
              // belonging to the current account until this device explicitly opts in.
              if (previous && previous !== legacy && previous !== destination) await sdk.logout();
              return null;
            }
            const target = enable || returning ? destination : legacy;
            await sdk.login(target);
            return active() && target === destination ? destination : null;
          });
          if (active() && id) {
            session.confirmed = true;
            notifyIdentity();
          }
          complete(active() ? id : null);
        } catch {
          // A failed push login must not prevent signing in to the application.
          complete(null);
        }
      });
    } catch {
      complete(null);
    }
  });
  return session.result;
}
