import { shallowRef } from 'vue';

export const installPrompt = shallowRef(null);
export const appInstalled = shallowRef(false);

export function mobilePlatform(nav = navigator) {
  const ua = nav.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua) || (/Macintosh/i.test(ua) && nav.maxTouchPoints > 1)) return 'ios';
  return /Android/i.test(ua) ? 'android' : '';
}

// A desktop install prompt may also be offered by other Chromium browsers.
// Keep the illustrated menu path specific to Google Chrome.
export function desktopChrome(nav = navigator) {
  const ua = nav.userAgent || '';
  if (mobilePlatform(nav) || !/Chrome\//.test(ua) || /Edg\/|OPR\/|Vivaldi\/|SamsungBrowser\//.test(ua)) return false;
  const brands = nav.userAgentData?.brands;
  return !brands?.length || brands.some(({ brand }) => brand === 'Google Chrome');
}

export function standalone() {
  return navigator.standalone === true || Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches);
}

export function isIosBrowser() {
  return mobilePlatform() === 'ios' && !standalone();
}

export function needsExternalBrowser(platform, ua = navigator.userAgent) {
  if (/\b(Line|Slack|FBAN|FBAV|Instagram|wv)\b/i.test(ua)) return true;
  if (platform === 'ios') return !/Version\/.*Safari/i.test(ua);
  return platform === 'android' && (!/Chrome\//i.test(ua) || /EdgA|SamsungBrowser|OPR/i.test(ua));
}

// Only an ordinary floor URL is portable. Never propagate a room invitation,
// notification target, OAuth callback, query string or fragment.
export function setupPath(route) {
  const floor = route?.params?.floor_id;
  return typeof floor === 'string' && /^[0-9a-f]{24}$/i.test(floor) ? '/floor/' + floor : '/';
}

export function listenForInstall(target = window) {
  const capture = (event) => {
    if (standalone()) return;
    const android = mobilePlatform() === 'android' && !needsExternalBrowser('android');
    if (!android && !desktopChrome()) return;
    event.preventDefault();
    installPrompt.value = event;
  };
  const installed = () => {
    installPrompt.value = null;
    appInstalled.value = true;
  };
  target.addEventListener('beforeinstallprompt', capture);
  target.addEventListener('appinstalled', installed);
  return () => {
    target.removeEventListener('beforeinstallprompt', capture);
    target.removeEventListener('appinstalled', installed);
    installPrompt.value = null;
  };
}

// A consumed prompt cannot be reused, even when the user cancels.
export async function requestInstall() {
  const event = installPrompt.value;
  if (!event) return;
  installPrompt.value = null;
  try {
    await event.prompt();
  } catch {
    // The manual steps stay available if Chrome invalidates its prompt.
  }
}
