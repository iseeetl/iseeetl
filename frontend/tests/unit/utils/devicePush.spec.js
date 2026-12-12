import { expect, vi } from 'vitest';
import { enablePush } from '@/api/devicePush';
import { maybeLoginOneSignal, logoutOneSignal } from '@/utils/onesignalHelpers.js';
import { devicePushState, setDevicePush, watchDevicePush } from '@/utils/devicePush.js';

vi.mock('@/api/devicePush', () => ({ enablePush: vi.fn() }));

function fixture() {
  const subscription = Object.assign(new EventTarget(), {
    optedIn: false,
    id: 'subscription',
    optIn: vi.fn(async () => { subscription.optedIn = true; }),
    optOut: vi.fn(async () => { subscription.optedIn = false; }),
  });
  const os = {
    login: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    User: Object.assign(new EventTarget(), { externalId: 'external', PushSubscription: subscription }),
    Notifications: Object.assign(new EventTarget(), { permission: true, requestPermission: vi.fn() }),
  };
  vi.stubGlobal('__iseeetlOneSignalInitPromise', Promise.resolve());
  vi.stubGlobal('OneSignalDeferred', { push: (fn) => fn(os) });
  const store = {
    state: { user: { isLogin: true, id: 'user', pushEnabled: false } },
    dispatch: vi.fn((_type, options) =>
      maybeLoginOneSignal('external', { userId: 'user', ...options })),
    commit: vi.fn(),
  };
  return { os, store, subscription };
}

describe('この端末のWebプッシュ通知', () => {
  beforeEach(() => {
    enablePush.mockReset().mockResolvedValue({ data: { push_enabled: true } });
  });
  afterEach(async () => {
    await logoutOneSignal(() => false);
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('SDKの初期化、権限と購読の変更、設定画面からの復帰で再確認し、閉じたら解除する', async () => {
    const { os, subscription, store } = fixture();
    await maybeLoginOneSignal('external', { userId: 'user' });
    vi.stubGlobal('OneSignal', undefined);
    vi.stubGlobal('OneSignalDeferred', []);
    const callback = vi.fn();
    const stop = watchDevicePush(callback, store);
    expect(callback).toHaveBeenLastCalledWith(expect.objectContaining({ permission: 'loading', ready: false }));
    window.OneSignalDeferred[0](os);
    expect(callback).toHaveBeenLastCalledWith(expect.objectContaining({ permission: 'granted', ready: false }));
    subscription.optedIn = true;
    subscription.dispatchEvent(new Event('change'));
    expect(callback).toHaveBeenLastCalledWith(expect.objectContaining({ ready: true }));
    vi.stubGlobal('Notification', { permission: 'denied' });
    os.Notifications.dispatchEvent(new Event('permissionChange'));
    expect(callback).toHaveBeenLastCalledWith(expect.objectContaining({ permission: 'denied', ready: false }));
    Notification.permission = 'granted';
    window.dispatchEvent(new Event('focus'));
    expect(callback).toHaveBeenLastCalledWith(expect.objectContaining({ ready: true }));
    expect(os.Notifications.requestPermission).not.toHaveBeenCalled();
    expect(subscription.optIn).not.toHaveBeenCalled();
    expect(enablePush).not.toHaveBeenCalled();
    stop();
    callback.mockClear();
    subscription.dispatchEvent(new Event('change'));
    os.Notifications.dispatchEvent(new Event('permissionChange'));
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(callback).not.toHaveBeenCalled();
  });

  it.each(['denied', 'unsupported', 'loading'])('%s の間に権限を再要求したりアカウントを変更したりしない', async (mode) => {
    const { os, store } = fixture();
    if (mode === 'denied') vi.stubGlobal('Notification', { permission: 'denied' });
    if (mode === 'unsupported') os.Notifications.isPushSupported = () => false;
    if (mode === 'loading') os.User = undefined;
    await expect(setDevicePush(true, { os, store })).rejects.toMatchObject({ code: mode });
    expect(os.Notifications.requestPermission).not.toHaveBeenCalled();
    expect(enablePush).not.toHaveBeenCalled();
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it('ユーザー操作の直後に権限を求め、戻り値がなくても許可・購読・IDを確認してから有効にする', async () => {
    const { os, store, subscription } = fixture();
    os.Notifications.permission = false;
    os.Notifications.requestPermission.mockImplementation(async () => { os.Notifications.permission = true; });
    const result = setDevicePush(true, { os, store });
    expect(os.Notifications.requestPermission).toHaveBeenCalledOnce();
    expect(store.dispatch).not.toHaveBeenCalled();
    expect(enablePush).not.toHaveBeenCalled();
    await expect(result).resolves.toMatchObject({ ready: true });
    expect(store.dispatch).toHaveBeenCalledWith('doEnsureOneSignalIdentity', { enable: true });
    expect(subscription.optIn).toHaveBeenCalledBefore(enablePush);
    expect(enablePush).toHaveBeenCalledOnce();
    expect(store.commit).toHaveBeenCalledWith('setPushEnabled', true);
  });

  it.each(['denied', 'default'])('許可の結果が %s のときは購読やアカウントを変更しない', async (permission) => {
    const { os, store, subscription } = fixture();
    vi.stubGlobal('Notification', { permission: 'default' });
    os.Notifications.requestPermission.mockImplementation(async () => { Notification.permission = permission; });
    await expect(setDevicePush(true, { os, store })).rejects.toMatchObject({
      code: permission === 'denied' ? 'denied' : 'dismissed',
    });
    expect(subscription.optIn).not.toHaveBeenCalled();
    expect(enablePush).not.toHaveBeenCalled();
  });

  it('購読IDが後から通知されるときは確認するまでアカウントを有効にしない', async () => {
    const { os, store, subscription } = fixture();
    subscription.id = null;
    const result = setDevicePush(true, { os, store });
    await vi.waitFor(() => expect(subscription.optedIn).to.equal(true));
    expect(enablePush).not.toHaveBeenCalled();
    expect(devicePushState(os).ready).to.equal(false);
    subscription.id = 'later-id';
    subscription.dispatchEvent(new Event('change'));
    await expect(result).resolves.toMatchObject({ ready: true });
    expect(enablePush).toHaveBeenCalledOnce();
  });

  it.each(['optedOut', 'noId', 'wrongUser'])('%s のままなら有効と報告しない', async (condition) => {
    vi.useFakeTimers();
    const { os, store, subscription } = fixture();
    if (condition === 'optedOut') subscription.optIn.mockResolvedValue(undefined);
    if (condition === 'noId') subscription.id = null;
    if (condition === 'wrongUser') os.User.externalId = 'another';
    const result = expect(setDevicePush(true, { os, store })).rejects.toMatchObject({
      code: condition === 'wrongUser' ? 'identity' : 'unconfirmed',
    });
    await vi.advanceTimersByTimeAsync(5100);
    await result;
    expect(enablePush).not.toHaveBeenCalled();
    expect(store.commit).not.toHaveBeenCalled();
    if (condition === 'wrongUser') expect(subscription.optIn).not.toHaveBeenCalled();
  });

  it('既存会員も開始時に配信先を確認し、停止はこの購読だけに適用する', async () => {
    const { os, store, subscription } = fixture();
    store.state.user.pushEnabled = true;
    await setDevicePush(true, { os, store });
    expect(store.commit).not.toHaveBeenCalled();
    store.dispatch.mockClear();
    await expect(setDevicePush(false, { os, store })).resolves.toMatchObject({ ready: false, optedIn: false });
    expect(subscription.optIn).toHaveBeenCalledOnce();
    expect(subscription.optOut).toHaveBeenCalledOnce();
    expect(enablePush).toHaveBeenCalledExactlyOnceWith('external');
    expect(store.commit).not.toHaveBeenCalled();
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it.each([true, false])('アカウント有効化に失敗したら既存の購読状態 %s を維持する', async (optedIn) => {
    const { os, store, subscription } = fixture();
    subscription.optedIn = optedIn;
    enablePush.mockRejectedValueOnce(new Error('offline'));
    await expect(setDevicePush(true, { os, store })).rejects.toMatchObject({ code: 'account' });
    expect(subscription.optedIn).to.equal(optedIn);
    expect(subscription.optOut).toHaveBeenCalledTimes(optedIn ? 0 : 1);
    expect(store.commit).not.toHaveBeenCalled();
  });

  it('APIが有効化を確認できず端末の購読も戻せない場合は未確認として扱う', async () => {
    const { os, store, subscription } = fixture();
    enablePush.mockResolvedValueOnce({ data: {} });
    subscription.optOut.mockRejectedValueOnce(new Error('offline'));
    await expect(setDevicePush(true, { os, store })).rejects.toMatchObject({ code: 'unconfirmed' });
    expect(subscription.optOut).toHaveBeenCalledOnce();
    expect(store.commit).not.toHaveBeenCalled();
  });

  it('有効化の応答時にユーザーが変わっていたら新しいユーザーの購読も設定も変更しない', async () => {
    const { os, store, subscription } = fixture();
    enablePush.mockImplementationOnce(async () => {
      store.state.user.id = 'new-user';
      os.User.externalId = 'new-external';
      return { data: { push_enabled: true } };
    });
    await expect(setDevicePush(true, { os, store })).rejects.toMatchObject({ code: 'identity' });
    expect(subscription.optOut).not.toHaveBeenCalled();
    expect(store.commit).not.toHaveBeenCalled();
  });

  it('許可中にログインユーザーが切り替わったら購読に進まない', async () => {
    const { os, store, subscription } = fixture();
    os.Notifications.permission = false;
    os.Notifications.requestPermission.mockImplementation(async () => {
      store.state.user.id = 'new-user';
      os.Notifications.permission = true;
    });
    await expect(setDevicePush(true, { os, store })).rejects.toMatchObject({ code: 'identity' });
    expect(subscription.optIn).not.toHaveBeenCalled();
    expect(enablePush).not.toHaveBeenCalled();
  });

  it.each(['missing', 'different', 'failed'])('%s の購読はオンと表示せず停止もしない', async (state) => {
    const { os, store, subscription } = fixture();
    subscription.optedIn = true;
    if (state === 'missing') os.User.externalId = undefined;
    if (state === 'different') os.User.externalId = 'someone-else';
    if (state === 'failed') os.login.mockRejectedValueOnce(new Error('offline'));
    await maybeLoginOneSignal('external', { userId: 'user' });
    expect(devicePushState(os, 'user').ready).toBe(false);
    await expect(setDevicePush(false, { os, store })).rejects.toMatchObject({ code: 'identity' });
    expect(subscription.optOut).not.toHaveBeenCalled();
    expect(enablePush).not.toHaveBeenCalled();
    if (state !== 'failed') expect(os.login).not.toHaveBeenCalled();
    expect(os.logout).toHaveBeenCalledTimes(state === 'different' ? 1 : 0);
  });

  it('配信用IDへ移行した会員の別の旧端末は、操作するまで従来の購読を維持する', async () => {
    const { os, store, subscription } = fixture();
    const options = { userId: 'user', deliveryId: 'delivery' };
    subscription.optedIn = true;
    await maybeLoginOneSignal('external', options);
    expect(os.login).not.toHaveBeenCalled();
    expect(os.logout).not.toHaveBeenCalled();
    expect(devicePushState(os, 'user').ready).toBe(false);
    os.login.mockImplementation(async (id) => { os.User.externalId = id; });
    store.dispatch.mockImplementation((_, arg) => maybeLoginOneSignal('external', { ...options, ...arg }));
    const result = await setDevicePush(true, { os, store });
    expect(os.login).toHaveBeenCalledExactlyOnceWith('delivery');
    expect(enablePush).toHaveBeenCalledExactlyOnceWith('delivery');
    expect(result.ready).toBe(true);
    expect(subscription.optIn).not.toHaveBeenCalled();
    await logoutOneSignal(() => false);
    os.User.externalId = undefined;
    await maybeLoginOneSignal('external', options);
    expect(devicePushState(os, 'user').ready).toBe(true);
    expect(os.login).toHaveBeenCalledTimes(2);
    await setDevicePush(false, { os, store });
    os.User.externalId = undefined;
    await maybeLoginOneSignal('external', options);
    expect(os.login).toHaveBeenLastCalledWith('external');
    expect(subscription.optIn).not.toHaveBeenCalled();
    expect(devicePushState(os, 'user').ready).toBe(false);
  });

  it('本人の配信用IDと一致する既存購読をそのまま復帰する', async () => {
    const { os, subscription } = fixture();
    subscription.optedIn = true;
    await maybeLoginOneSignal('legacy', { userId: 'user', deliveryId: 'external' });
    expect(devicePushState(os, 'user').ready).toBe(true);
    expect(devicePushState(os, 'another-account').ready).toBe(false);
    expect(os.login).toHaveBeenCalledExactlyOnceWith('external');
    expect(subscription.optIn).not.toHaveBeenCalled();
    expect(enablePush).not.toHaveBeenCalled();
  });

  it('別タブで通知先が変わった時点で表示を更新し、別人の購読を解除しない', async () => {
    const { os, store, subscription } = fixture();
    vi.stubGlobal('OneSignal', os);
    const changed = vi.fn();
    subscription.optedIn = true;
    const stop = watchDevicePush(changed, store);
    await maybeLoginOneSignal('external', { userId: 'user' });
    expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ ready: true }));
    os.User.externalId = 'new-owner';
    os.User.dispatchEvent(new Event('change'));
    expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ ready: false }));
    await expect(setDevicePush(false, { os, store })).rejects.toMatchObject({ code: 'identity' });
    expect(subscription.optOut).not.toHaveBeenCalled();
    stop();
  });

  it('ログインの遅れと別利用者への切替が重なっても最後の利用者だけを確定する', async () => {
    const { os, subscription } = fixture();
    let finish;
    os.login.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const first = maybeLoginOneSignal('external', { userId: 'user' });
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    os.login.mockImplementationOnce(async id => { os.User.externalId = id; });
    const next = maybeLoginOneSignal('second', { userId: 'new', enable: true });
    expect(os.login).toHaveBeenCalledTimes(1);
    finish();
    expect(await first).toBeNull();
    expect(await next).toBe('second');
    expect(devicePushState(os, 'user').ready).toBe(false);
    expect(subscription.optOut).not.toHaveBeenCalled();
  });

  it('許可を求めた直後にSDKの購読が作られても、本人照合失敗時に停止しない', async () => {
    const { os, store, subscription } = fixture();
    os.Notifications.permission = false;
    os.Notifications.requestPermission.mockImplementation(async () => {
      os.Notifications.permission = true;
      subscription.optedIn = true;
    });
    os.login.mockRejectedValueOnce(new Error('lost connection'));
    await expect(setDevicePush(true, { store, os })).rejects.toMatchObject({ code: 'identity' });
    expect(subscription.optOut).not.toHaveBeenCalled();
    expect(enablePush).not.toHaveBeenCalled();
  });

  it('権限がSDKの照合中に取り消された場合は購読を開始しない', async () => {
    const { os, store, subscription } = fixture();
    os.login.mockImplementation(async () => { os.Notifications.permission = false; });
    await expect(setDevicePush(true, { os, store })).rejects.toMatchObject({ code: 'unconfirmed' });
    expect(subscription.optIn).not.toHaveBeenCalled();
    expect(enablePush).not.toHaveBeenCalled();
  });

  it('配信先確認が完了するまで、この端末にはオンと表示しない', async () => {
    const { os, store } = fixture();
    let acknowledge;
    enablePush.mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve; }));
    const starting = setDevicePush(true, { os, store });
    await vi.waitFor(() => expect(acknowledge).toBeTypeOf('function'));
    expect(devicePushState(os, 'user')).toMatchObject({ subscribed: true, ready: false });
    acknowledge({ data: { push_enabled: true } });
    await expect(starting).resolves.toMatchObject({ ready: true });
  });
});
