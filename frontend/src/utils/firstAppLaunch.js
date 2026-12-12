import { setupPath, standalone } from '@/utils/installGuide';
import { devicePushState } from '@/utils/devicePush';
import { waitForPushLogin } from '@/utils/onesignalHelpers';

// An installed app can share storage with the browser where "Later" was selected.
const seenKey = 'iseeetl.deviceSetup.standaloneSeen';
const loginKey = 'iseeetl.deviceSetup.standaloneLogin';

function ordinaryStart(route) {
  if (route.redirectedFrom) return false;
  if (route.name === 'Floor') return route.fullPath === '/';
  return route.name === 'Room' && route.fullPath !== '/' && route.fullPath === setupPath(route);
}

function claimFirstLaunch() {
  for (const key of ['localStorage', 'sessionStorage']) {
    try {
      const storage = window[key];
      if (storage.getItem(seenKey)) return false;
      storage.setItem(seenKey, '1');
      return true;
    } catch { /* Try tab storage if persistent storage is unavailable. */ }
  }
  // Without either store, an automatic dialog would return on every reload.
  return false;
}

// Run at App mount, after state restoration and router.isReady(), never on subsequent navigation.
export async function offerFirstAppSetup(route, user) {
  if (!ordinaryStart(route) || !standalone() || !claimFirstLaunch()) return false;
  if (user.isLogin && user.pushEnabled) {
    // Script loading can finish before the SDK has restored its local subscription.
    try {
      await window.__iseeetlOneSignalInitPromise;
      await waitForPushLogin(user.id);
    } catch {
      return false;
    }
    if (devicePushState(window.OneSignal, user.id).ready) return false;
  }
  return true;
}

// LINE replaces the page in the same tab. Preserve only the explicit intent to return,
// never the floor, identity, URL or OAuth response. Other sign-in flows stay in App.
export function rememberSetupLogin(route) {
  if (!ordinaryStart(route) || !standalone()) return;
  try {
    sessionStorage.setItem(loginKey, String(Date.now() + 600000));
  } catch { /* The in-memory return path is still available. */ }
}

export function consumeSetupLogin(route) {
  try {
    const expires = Number(sessionStorage.getItem(loginKey));
    if (!expires) return false;
    sessionStorage.removeItem(loginKey);
    return expires > Date.now() && route.name === 'Login' && standalone() &&
      new URLSearchParams((route.hash || '').slice(1)).get('oauth') === 'line' &&
      Object.keys(route.query || {}).every((key) => key === 'floor_id');
  } catch {
    return false;
  }
}
