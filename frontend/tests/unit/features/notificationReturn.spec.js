import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import { createApplicationStore } from '@/store';
import { createStoreAdapters } from '@/application';
import { createApplicationRouter } from '@/router';
import { bootstrapApp } from '@/bootstrapApp';
import { createCapabilityValues } from '@/store/root/capabilities';
import { setApiApplicationStore, resetApiApplicationStore } from '@/api/apiStoreAdapter';
import api from '@/api/apiClient';
import { handleAuthError } from '@/utils/authError';
import Login from '@/views/Login.vue';
import { consumeNotification } from '@/features/notificationReturn';

const floor_id = 'a'.repeat(24);
const room_id = 'b'.repeat(24);
const activity = 'c'.repeat(24);
const account = 'd'.repeat(24);
const room = '/floor/' + floor_id + '/room/' + room_id;
const notice = room + '?activity=' + activity;
const adapter = api.defaults.adapter;
const paths = { Floor: '/', Login: '/login', Room: '/floor/:floor_id',
  TimeLine: '/floor/:floor_id/room/:room_id', PrivateRoomInvite: '/floor/:floor_id/room/:room_id/join' };
let store, router;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  store = createApplicationStore();
  setApiApplicationStore(store);
  router = createApplicationRouter({
    ...createStoreAdapters(store), history: createMemoryHistory(),
    routes: Object.entries(paths).map(([name, path]) => ({ name, path, component: {}, meta: { isPublic: true } })),
  });
  api.defaults.adapter = async config => {
    switch (config.url) {
      case '/api/capabilities': return { data: { ...createCapabilityValues(), oneSignalPush: true } };
      case '/api/capabilities/onesignal': return { data: { appId: 'unit' } };
      case '/api/guest/refresh': return { data: { guest_id: 'guest' } };
      case '/api/auth/logout': return { data: {} };
      case '/api/auth/login':
      case '/api/auth/google/login':
        return { data: { user_id: account, user_role: 'Author' } };
      case '/api/auth/push-identity':
      case '/api/room':
        throw Object.assign(new Error('expired'), { config, response: { status: 401, data: { code: 'TOKEN_EXPIRED' } } });
      default: throw new Error('unexpected request');
    }
  };
});
afterEach(() => {
  consumeNotification({}, null, false);
  api.defaults.adapter = adapter;
  resetApiApplicationStore();
  localStorage.clear();
  sessionStorage.clear();
});

function signIn() {
  store.commit('setLoginUser', { id: account, role: 'Author', token: crypto.randomUUID() });
}
function loginView() {
  return { ...Login.methods, $route: router.currentRoute.value, $router: router, $store: store,
    $i18n: { locale: 'ja' }, $t: key => key, v$: { $touch() {}, $reset() {} } };
}
function navigated() {
  return new Promise(resolve => {
    const stop = router.afterEach((to, from, failure) => {
      if (!failure) { stop(); resolve(to.fullPath); }
    });
  });
}

it.each(['mail', 'google', 'line', 'line-same-tab'])('起動時の通知ID照合で期限切れになっても同じ返信へ戻る (%s)', async provider => {
  signIn();
  const logger = vi.spyOn(window.console, 'error').mockImplementation(() => {});
  await bootstrapApp({ store, initializeOneSignalSdkImpl: async () => true });
  expect(logger).toHaveBeenCalledWith('[bootstrapApp] doEnsureOneSignalIdentity failed', expect.any(Error));
  expect(store.getters.userIsLogin).toBe(false);
  await router.push(notice + '&returnTo=https://example.invalid#unrelated');
  expect(router.currentRoute.value.name).toBe('Login');
  expect(router.currentRoute.value.query).toEqual({ floor_id, room_id });
  const view = loginView();
  const done = navigated();
  if (provider === 'mail') await view.login();
  if (provider === 'google') await view.onGoogleSuccess('sample');
  if (provider === 'line') view.onLineSuccess({ user_id: account });
  if (provider === 'line-same-tab') {
    view.rememberLineInvite();
    view.$route = { hash: '#oauth=line', query: { floor_id, room_id } };
    view.afterLogin({ user_id: account }, true);
  }
  expect(await done).toBe(notice);
  expect(consumeNotification(view.$route, account, provider === 'line-same-tab')).toBeNull();
});

it.each([true, false])('入室時の期限切れで画面側にも401処理があっても通知の行き先は同じ (%s)', async withHandler => {
  signIn();
  await router.push(notice);
  expect(router.currentRoute.value.fullPath).toBe(notice);
  const login = navigated();
  const error = await api.get('/api/room').catch(value => value);
  if (withHandler) handleAuthError(error, { store, router });
  await login;
  expect(router.currentRoute.value.query).toEqual({ floor_id, room_id });
  const done = navigated();
  loginView().afterLogin({ user_id: account });
  expect(await done).toBe(notice);
});

it('別のアカウントでは通知を自動で開かない', async () => {
  signIn();
  await router.push(notice);
  const login = navigated();
  await api.get('/api/room').catch(() => {});
  await login;
  const done = navigated();
  loginView().afterLogin({ user_id: 'e'.repeat(24) });
  expect(await done).toBe('/');
});

it.each([room, room + '/join#sample', room + '?activity=bad', notice + '&activity=' + activity,
  '/floor/invalid/room/' + room_id + '?activity=' + activity])('通常のゲストや招待を強制ログインに変更しない %s', async path => {
  await router.push(path);
  expect(router.currentRoute.value.fullPath).toBe(path);
});

it.each(['../other', '//example.invalid/', [room_id, room_id]])('不正なルームIDは復帰先に使わない %s', async value => {
  await router.push({ name: 'Login', query: { floor_id, room_id: value, activity } });
  const done = navigated();
  loginView().afterLogin({ user_id: account });
  expect(await done).toBe('/');
});

it('期限経過後や別ルームのLINE認証では通知を引き継がない', async () => {
  await router.push(notice);
  const view = loginView();
  view.rememberLineInvite();
  expect(consumeNotification({ query: { floor_id, room_id: floor_id } }, account, true)).toBeNull();
  await router.push('/');
  await router.push(notice);
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 610000);
  expect(consumeNotification(router.currentRoute.value, account, false)).toBeNull();
});

it('タブの保存が拒否されてもページ遷移のないログインなら復帰できる', async () => {
  const blocked = () => { throw new Error('storage unavailable'); };
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
  await router.push(notice);
  const done = navigated();
  loginView().afterLogin({ user_id: account });
  expect(await done).toBe(notice);
});

it('別タブや通常のログインURLに転記した場合は通知を自動復元しない', async () => {
  await router.push(notice);
  const view = loginView();
  expect(view.$route.fullPath).not.toContain(activity);
  expect(Login.computed.roomContextQuery.call(view)).toEqual({ floor_id, room_id });
  sessionStorage.clear();
  const done = navigated();
  view.afterLogin({ user_id: account });
  expect(await done).toBe(room);
});

it('有効な保存データがあっても通知を経由しない通常ログインには使わない', async () => {
  await router.push(notice);
  await router.push('/');
  await router.push({ name: 'Login', query: { floor_id, room_id } });
  const done = navigated();
  loginView().afterLogin({ user_id: account });
  expect(await done).toBe(room);
});
