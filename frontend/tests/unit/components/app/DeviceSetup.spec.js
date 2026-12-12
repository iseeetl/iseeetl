import { expect, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { nextTick } from 'vue';
import Setup from '@/components/app/DeviceSetupDialog.vue';
import Hint from '@/components/app/DeviceSetupHint.vue';
import { listenForInstall, mobilePlatform, setupPath, appInstalled, desktopChrome } from '@/utils/installGuide';
import { devicePushState, watchDevicePush, setDevicePush } from '@/utils/devicePush';
import userApi from '@/api/user';

vi.mock('@/api/user', () => ({ default: { fetchDetail: vi.fn() } }));
vi.mock('@/utils/devicePush', () => ({
  devicePushState: vi.fn(),
  watchDevicePush: vi.fn(),
  setDevicePush: vi.fn(),
}));

const floor = '123456789012345678901234';
const route = { fullPath: '/floor/' + floor, params: { floor_id: floor } };
const ios = 'iPhone Version/18.0 Mobile Safari/604.1';
const android = 'Android Chrome/131 Mobile';
const enabled = { owner: 'user-1', permission: 'granted', ready: true, subscribed: true };
const disabled = { permission: 'default', ready: false, subscribed: false };
let store;
let stop;
const useUA = (value) => vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(value);
const mountGuide = (component = Setup, currentRoute = route) => mount(component, {
  global: {
    stubs: {
      UiDialog: { template: '<div><slot name="title" /><slot /><slot name="actions" /></div>' },
    },
    mocks: { $store: store, $route: currentRoute, $t: (k) => k },
    provide: { openDeviceSetup: vi.fn() },
  },
});

describe('スマホのインストールと通知の案内', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store = { state: { user: { isLogin: false, id: 'user-1' } }, getters: { oneSignalPushAvailable: true }, dispatch: vi.fn() };
    devicePushState.mockReturnValue(disabled);
    watchDevicePush.mockImplementation((fn) => { fn(devicePushState()); return vi.fn(); });
    userApi.fetchDetail.mockResolvedValue({ data: { push_enabled: false } });
    stop = listenForInstall();
  });
  afterEach(() => {
    stop();
    appInstalled.value = false;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.removeItem('iseeetl.deviceSetup.seen');
  });

  it('iOSのSafariではログインより先に追加方法だけを示す', () => {
    useUA(ios);
    const w = mountGuide();
    expect(w.get('[data-testid="install-steps-ios"] > p:first-child').text()).toBe('deviceSetup.iosRequired');
    expect(w.text()).not.toContain('deviceSetup.iconBenefit');
    expect(w.findAll('ol li')).toHaveLength(4);
    expect(w.findAll('ol svg[aria-hidden="true"]')).toHaveLength(4);
    expect(w.text()).toContain('deviceSetup.share');
    expect(w.text()).toContain('deviceSetup.iosMore');
    expect(w.text()).toContain('deviceSetup.launch');
    expect(w.find('[data-testid="setup-login"]').exists()).toBe(false);
    expect(watchDevicePush).not.toHaveBeenCalled();
    expect(mobilePlatform({ userAgent: 'Macintosh', maxTouchPoints: 5 })).toBe('ios');
  });

  it('ホーム画面からはインストール手順を省き、本人がボタンを押した場合だけ登録する', async () => {
    useUA(ios);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    store.state.user.isLogin = true;
    setDevicePush.mockResolvedValue(enabled);
    userApi.fetchDetail.mockResolvedValue({ data: { push_enabled: false, reply_push_enabled: false } });
    const w = mountGuide();
    await flushPromises();
    expect(w.find('ol').exists()).toBe(false);
    expect(w.text()).not.toContain('deviceSetup.iosRequired');
    expect(w.text()).not.toContain('deviceSetup.iconBenefit');
    expect(setDevicePush).not.toHaveBeenCalled();
    await w.get('[data-testid="setup-toggle"]').trigger('click');
    await flushPromises();
    expect(setDevicePush).toHaveBeenCalledWith(true, { store });
    expect(w.text()).toContain('deviceSetup.repliesOff');
    expect(w.text()).toContain('deviceSetup.disable');
  });

  it('Chromeの案内を断ると同じイベントを使わず、再度開いたときも手動手順が残る', async () => {
    useUA(android);
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = vi.fn().mockResolvedValue({ outcome: 'dismissed' });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(event.prompt).not.toHaveBeenCalled();
    const w = mountGuide();
    expect(w.get('section:first-child').text()).toContain('deviceSetup.optional');
    expect(w.get('.install-options').text()).toContain('deviceSetup.iconBenefit');
    expect(w.find('section + .install-options').exists()).toBe(true);
    await w.get('[data-testid="setup-install"]').trigger('click');
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(w.text()).toContain('deviceSetup.androidAlt');
    const reopened = mountGuide();
    expect(reopened.text()).toContain('deviceSetup.androidAlt');
    expect(reopened.text()).toContain('deviceSetup.iconBenefit');
    window.dispatchEvent(new Event('appinstalled'));
    await nextTick();
    expect(reopened.text()).toContain('deviceSetup.installed');
    expect(reopened.text()).not.toContain('deviceSetup.androidAlt');
    expect(reopened.text()).not.toContain('deviceSetup.iconBenefit');
  });

  it('PCのChromeではモバイル向けの案内を省き、ブラウザ通知とアプリ追加を別々に選べる', async () => {
    useUA('Mozilla/5.0 (Macintosh) Chrome/145.0.0.0 Safari/537.36');
    const w = mountGuide();
    expect(w.findAll('[data-testid="install-steps-desktop"] svg')).toHaveLength(3);
    expect(w.text()).toContain('deviceSetup.optional');
    expect(w.get('.install-options').text()).toContain('deviceSetup.desktopBenefit');
    expect(w.text()).not.toContain('deviceSetup.iconBenefit');
    expect(w.text()).not.toContain('deviceSetup.iosRequired');
    expect(w.text()).toContain('deviceSetup.castMenu');
    expect(w.text()).toContain('deviceSetup.pageApp');
    expect(w.text()).not.toContain('deviceSetup.androidAlt');
    expect(w.text()).not.toContain('deviceSetup.shareTip');
    expect(w.get('[data-testid="setup-login"]').exists()).toBe(true);
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = vi.fn().mockResolvedValue({ outcome: 'dismissed' });
    window.dispatchEvent(event);
    await nextTick();
    expect(event.defaultPrevented).toBe(true);
    expect(event.prompt).not.toHaveBeenCalled();
    await w.get('[data-testid="setup-install"]').trigger('click');
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(w.get('[data-testid="setup-manual"]').text()).toContain('deviceSetup.pageApp');
    expect(setDevicePush).not.toHaveBeenCalled();
  });

  it('PCの他ブラウザではChrome専用メニューを表示しない', () => {
    useUA('Mozilla/5.0 Chrome/145.0.0.0 Safari/537.36 Edg/145.0');
    const event = new Event('beforeinstallprompt', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(desktopChrome({ userAgent: 'Firefox/124' })).toBe(false);
    expect(desktopChrome({ userAgent: 'Chrome/100', userAgentData: { brands: [{ brand: 'Chromium' }] } })).toBe(false);
    const w = mountGuide();
    expect(w.find('[data-testid="setup-install"]').exists()).toBe(false);
    expect(w.find('.install-guide').exists()).toBe(false);
  });

  it('ホーム画面から初めて開いたゲストにはあとでを表示し、通常タブ向けの案内を重ねない', async () => {
    useUA(android);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const hint = mountGuide(Hint);
    const w = mountGuide();
    await w.setProps({ firstLaunch: true });
    expect(hint.find('aside').exists()).toBe(false);
    expect(w.find('.install-guide').exists()).toBe(false);
    expect(w.get('[data-testid="setup-login"]').exists()).toBe(true);
    expect(w.get('[data-testid="setup-close"]').text()).toBe('deviceSetup.later');
    await w.get('[data-testid="setup-close"]').trigger('click');
    expect(w.emitted('close')).toHaveLength(1);
    expect(setDevicePush).not.toHaveBeenCalled();
  });

  it('あとでを選ぶと再訪でも案内を省き、再開先を知らせる', async () => {
    useUA(android);
    const w = mountGuide(Hint);
    await nextTick();
    await w.get('[data-testid="setup-later"]').trigger('click');
    expect(store.dispatch).toHaveBeenCalledWith('doShowSnackbar', { message: 'deviceSetup.reopen' });
    expect(mountGuide(Hint).find('aside').exists()).toBe(false);
    expect(mountGuide().text()).toContain('deviceSetup.androidAlt');
  });

  it('アプリ内では招待先から通常のフロアURLだけを案内する', () => {
    useUA('Android wv Chrome/123');
    const w = mountGuide(Setup, { ...route, fullPath: route.fullPath + '/room/abc/join?token=ignore#invite' });
    expect(w.get('a').attributes('href')).toBe(location.origin + route.fullPath);
    expect(w.text()).not.toContain('invite');
    expect(w.text()).toContain('deviceSetup.external');
    expect(setupPath({ params: { floor_id: '//example.org' } })).toBe('/');
  });

  it('拒否済みでは許可ダイアログを繰り返さず、Chromeでの解除方法を示す', async () => {
    useUA(android);
    store.state.user.isLogin = true;
    devicePushState.mockReturnValue({ permission: 'denied', ready: false });
    const w = mountGuide();
    await flushPromises();
    expect(w.text()).toContain('deviceSetup.androidDenied');
    expect(w.find('[data-testid="setup-toggle"]').exists()).toBe(false);
    expect(setDevicePush).not.toHaveBeenCalled();
  });

  it('登録済みでもアカウント全体がオフなら有効と誤表示しない', async () => {
    useUA(android);
    store.state.user.isLogin = true;
    devicePushState.mockReturnValue(enabled);
    const w = mountGuide();
    await flushPromises();
    expect(w.get('[data-testid="setup-toggle"]').text()).toBe('deviceSetup.enable');
    expect(w.get('[role="status"]').text()).toBe('deviceSetup.disabled');
  });

  it('アカウント切替後は前の端末の登録をオンとして表示しない', async () => {
    useUA(android);
    store.state.user.isLogin = true;
    devicePushState.mockReturnValue({ ...enabled, owner: 'other-account' });
    userApi.fetchDetail.mockResolvedValue({ data: { push_enabled: true } });
    const w = mountGuide();
    await flushPromises();
    expect(w.get('[data-testid="setup-toggle"]').text()).toBe('deviceSetup.enable');
    expect(w.get('[role="status"]').text()).toBe('deviceSetup.disabled');
    expect(setDevicePush).not.toHaveBeenCalled();
  });
});
