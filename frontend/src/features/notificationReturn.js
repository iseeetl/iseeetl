// Push links point to a particular activity. Ordinary room links remain guest-accessible.
const validId = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
const storageKey = 'iseeetl.notificationReturn';
const marker = '#activity';
const lifetime = 10 * 60 * 1000;
let memoryFallback;

function targetOf(route) {
  if (route?.name !== 'TimeLine') return null;
  const { floor_id, room_id } = route.params;
  const activity = route.query?.activity;
  return [floor_id, room_id, activity].every(validId) ? { floor_id, room_id, activity } : null;
}

function persist(record) {
  memoryFallback = null;
  try {
    if (record) sessionStorage.setItem(storageKey, JSON.stringify(record));
    else sessionStorage.removeItem(storageKey);
  } catch { memoryFallback = record; }
}

function read() {
  if (memoryFallback) return memoryFallback;
  try { return JSON.parse(sessionStorage.getItem(storageKey)); } catch { return null; }
}

function save(target, owner) {
  const { floor_id, room_id } = target;
  persist({ ...target, owner, expires: Date.now() + lifetime });
  return { name: 'Login', query: { floor_id, room_id }, hash: marker, replace: true };
}

// Keep only the three IDs and the previous account (when known) for a matching
// same-tab LINE return. The provider never receives activity or account IDs.
export function prepareLineNotification(route) {
  const saved = read();
  persist(route.hash === marker && saved ? { ...saved, line: true } : null);
}

export function consumeNotification(route, userId, lineReturn) {
  const saved = read();
  persist(null);
  if (!saved || (lineReturn ? saved.line !== true : route.hash !== marker)) return null;
  const { floor_id, room_id, activity, expires, owner } = saved;
  if (!Number.isFinite(expires) || expires <= Date.now() ||
      ![floor_id, room_id, activity].every(validId) ||
      floor_id !== route.query?.floor_id || room_id !== route.query?.room_id) return null;
  if (!userId || (owner && owner !== userId)) return { name: 'Floor' };
  return { name: 'TimeLine', params: { floor_id, room_id }, query: { activity } };
}

export function installNotificationReturn(router, auth) {
  let owner;
  // Identity checks can expire before the router starts, or while room data is loading.
  auth.onSessionExpired?.(userId => {
    const current = router.currentRoute.value;
    if (!current.matched.length) owner = userId;
    else {
      const target = targetOf(current);
      if (target) void router.replace(save(target, userId)).catch(() => undefined);
    }
  });
  router.beforeEach((to, from) => {
    const target = targetOf(to);
    if (target && !auth.isLoggedIn()) return save(target, owner);
    owner = undefined;
    // The room's own 401 handler may request Login too. Keep the same floor
    // before the edition guard decides whether to reload the whole document.
    if (to.name === 'Login' && !to.hash && !Object.keys(to.query).length) {
      const pending = read();
      if (pending && from.name === 'Login' && from.hash === marker) return false;
      const origin = targetOf(from);
      if (origin) {
        const sameNotification = pending && Object.keys(origin).every(key => pending[key] === origin[key]);
        return save(origin, auth.userId?.() || (sameNotification ? pending.owner : undefined));
      }
    }
    return true;
  });
}
