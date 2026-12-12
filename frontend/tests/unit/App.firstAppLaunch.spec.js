import { expect, vi } from 'vitest';
import { reactive } from 'vue';
import { flushPromises } from '@vue/test-utils';
import App from '@/App.vue';
import { shallowMount } from './helpers/testUtils';
import { offerFirstAppSetup } from '@/utils/firstAppLaunch';
import { maybeLoginOneSignal } from '@/utils/onesignalHelpers';

const floorId = '123456789012345678901234';
const home = { name: 'Floor', fullPath: '/', params: {}, query: {} };
const floor = { name: 'Room', fullPath: '/floor/' + floorId, params: { floor_id: floorId }, query: {} };
const login = { name: 'Login', fullPath: '/login', params: {}, query: {} };
const guest = { isLogin: false, pushEnabled: false };
const signedIn = { isLogin: true, id: 'user', pushEnabled: true };
const SetupStub = {
  name: 'DeviceSetupDialog',
  props: { firstLaunch: Boolean },
  emits: ['close', 'login', 'profile'],
  template: '<div />',
};
let wrappers;
let os;

function mountApp({ initialRoute = home, user = guest, available = true } = {}) {
  const route = reactive({ ...initialRoute });
  const store = {
    state: reactive({ user: { ...user } }),
    getters: { lang: 'ja', oneSignalPushAvailable: available },
    dispatch: vi.fn(),
  };
  const router = { push: vi.fn() };
  const wrapper = shallowMount(App, {
    stubs: { DeviceSetupDialog: SetupStub },
    mocks: { $route: route, $router: router, $store: store, $i18n: { locale: 'ja' }, $t: (key) => key },
  });
  wrappers.push(wrapper);
  return { wrapper, route, router, store, setup: () => wrapper.findComponent(SetupStub) };
}

const displayMode = (installed) => {
  vi.stubGlobal('matchMedia', (query) => ({ matches: installed && query === '(display-mode: standalone)' }));
};

describe('インストール後の初回起動時だけ通知設定を案内する', () => {
  beforeEach(() => {
    wrappers = [];
    displayMode(true);
    os = {
      User: { PushSubscription: { optedIn: false, optIn: vi.fn() } },
      Notifications: { permission: false, requestPermission: vi.fn() },
    };
    vi.stubGlobal('OneSignal', os);
  });

  afterEach(() => {
    while (wrappers.length) wrappers.pop().unmount();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
  });

  it.each(['iPhone', 'Android Chrome', 'Desktop Chrome'])('%s で「あとで」と初回起動を区別し、再読込後はメニューから開ける', async (ua) => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ua);
    if (ua === 'iPhone') {
      displayMode(false);
      vi.stubGlobal('navigator', { standalone: true, userAgent: ua, language: 'ja' });
    }
    localStorage.setItem('iseeetl.deviceSetup.seen', '1');
    const { setup } = mountApp();
    await flushPromises();
    expect(setup().props('firstLaunch')).toBe(true);
    setup().vm.$emit('close');
    await flushPromises();
    expect(setup().exists()).toBe(false);
    wrappers.pop().unmount();

    const reloaded = mountApp();
    await flushPromises();
    expect(reloaded.setup().exists()).toBe(false);
    reloaded.wrapper.findComponent({ name: 'AppMenu' }).vm.$emit('open-device-setup');
    await flushPromises();
    expect(reloaded.setup().props('firstLaunch')).toBe(false);
    expect(os.Notifications.requestPermission).not.toHaveBeenCalled();
    expect(os.User.PushSubscription.optIn).not.toHaveBeenCalled();
  });

  it('通常ブラウザや機能停止中に初回を消費しない', async () => {
    displayMode(false);
    const browser = mountApp();
    await flushPromises();
    expect(browser.setup().exists()).toBe(false);
    displayMode(true);
    const disabled = mountApp({ available: false });
    await flushPromises();
    expect(disabled.setup().exists()).toBe(false);
    await expect(offerFirstAppSetup(floor, guest)).resolves.toBe(true);
  });

  it.each([
    login,
    { name: 'TimeLine', fullPath: floor.fullPath + '/room/test' },
    { name: 'PrivateRoomInvite', fullPath: floor.fullPath + '/room/test/join#invite' },
    { ...home, fullPath: '/?q=test' },
    { ...home, redirectedFrom: { fullPath: '/unknown' } },
    { ...floor, fullPath: floor.fullPath + '#fragment' },
    { ...floor, fullPath: floor.fullPath + '?armode=on' },
    { ...floor, fullPath: '/floor/test', params: { floor_id: 'test' } },
  ])('別の目的で開いた $fullPath で割り込まず、画面移動でも出さない', async (initialRoute) => {
    const { route, setup } = mountApp({ initialRoute: { query: {}, ...initialRoute } });
    await flushPromises();
    expect(setup().exists()).toBe(false);
    Object.assign(route, home);
    await flushPromises();
    expect(setup().exists()).toBe(false);
    await expect(offerFirstAppSetup(home, guest)).resolves.toBe(true);
  });

  it('フロアを保ってログインし、戻ったときは通常の通知設定を表示する', async () => {
    const { setup, router, store, route } = mountApp({ initialRoute: floor });
    await flushPromises();
    expect(setup().props('firstLaunch')).toBe(true);
    setup().vm.$emit('login');
    expect(router.push).toHaveBeenCalledWith({ name: 'Login', query: { floor_id: floorId } });
    Object.assign(route, login);
    await flushPromises();
    expect(setup().exists()).toBe(false);
    store.state.user.isLogin = true;
    Object.assign(route, floor);
    await flushPromises();
    expect(setup().props('firstLaunch')).toBe(false);
    expect(sessionStorage.getItem('iseeetl.deviceSetup.standaloneLogin')).toBeNull();
  });

  it('同じタブでLINE認証を経た後も、明示的なログインからの復帰を一度だけ扱う', async () => {
    const first = mountApp();
    await flushPromises();
    first.setup().vm.$emit('login');
    wrappers.pop().unmount();
    const callback = { ...login, fullPath: '/login#oauth=line', hash: '#oauth=line' };
    const returned = mountApp({ initialRoute: callback });
    await flushPromises();
    expect(returned.setup().exists()).toBe(false);
    returned.store.state.user.isLogin = true;
    Object.assign(returned.route, home);
    await flushPromises();
    expect(returned.setup().props('firstLaunch')).toBe(false);
    const second = mountApp({ initialRoute: callback });
    second.store.state.user.isLogin = true;
    Object.assign(second.route, home);
    await flushPromises();
    expect(second.setup().exists()).toBe(false);
  });

  it('SDK初期化後に購読済みなら開かず、あとからオフにしても再表示しない', async () => {
    let resolveInit;
    vi.stubGlobal('__iseeetlOneSignalInitPromise', new Promise((resolve) => { resolveInit = resolve; }));
    os.login = vi.fn();
    os.User.externalId = 'external';
    vi.stubGlobal('OneSignalDeferred', { push: (fn) => fn(os) });
    maybeLoginOneSignal('external', { userId: signedIn.id });
    const { setup } = mountApp({ user: signedIn });
    await flushPromises();
    expect(setup().exists()).toBe(false);
    os.Notifications.permission = true;
    Object.assign(os.User.PushSubscription, { id: 'device', optedIn: true });
    resolveInit();
    await flushPromises();
    expect(setup().exists()).toBe(false);
    os.User.PushSubscription.optedIn = false;
    await expect(offerFirstAppSetup(home, signedIn)).resolves.toBe(false);
  });

  it('初期化中に移動したら、あとの画面に割り込まない', async () => {
    let resolveInit;
    vi.stubGlobal('__iseeetlOneSignalInitPromise', new Promise((resolve) => { resolveInit = resolve; }));
    const { setup, route } = mountApp({ user: signedIn });
    Object.assign(route, login);
    await flushPromises();
    resolveInit();
    await flushPromises();
    expect(setup().exists()).toBe(false);
  });

  it('アカウントの通知がオンでも別端末が未購読なら案内する', async () => {
    const { setup } = mountApp({ user: signedIn });
    await flushPromises();
    expect(setup().props('firstLaunch')).toBe(true);
    expect(os.Notifications.requestPermission).not.toHaveBeenCalled();
    expect(os.User.PushSubscription.optIn).not.toHaveBeenCalled();
  });

  it('永続保存が使えない環境ではタブ内の再読込でも繰り返さない', async () => {
    vi.stubGlobal('localStorage', undefined);
    await expect(offerFirstAppSetup(home, guest)).resolves.toBe(true);
    await expect(offerFirstAppSetup(home, guest)).resolves.toBe(false);
    vi.stubGlobal('sessionStorage', undefined);
    await expect(offerFirstAppSetup(home, guest)).resolves.toBe(false);
  });
});
