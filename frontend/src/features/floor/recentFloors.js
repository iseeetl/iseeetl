const limit = 3;
export const isFloorId = id => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);
const key = userId => 'iseeetl.recentFloors.v1.' + userId;

// Only floor IDs. Never persist names, room URLs, invitation tokens or guest activity.
export function recentFloorIds(userId) {
  if (!userId) return [];
  try {
    const ids = JSON.parse(localStorage.getItem(key(userId)));
    return Array.isArray(ids) ? [...new Set(ids.filter(isFloorId))].slice(0, limit) : [];
  } catch {
    return [];
  }
}

function save(userId, ids) {
  try {
    if (ids.length) localStorage.setItem(key(userId), JSON.stringify(ids.slice(0, limit)));
    else localStorage.removeItem(key(userId));
  } catch {
    // Storage may be disabled or full. Navigation must still work.
  }
}

export function rememberFloor(visitor, getters, id) {
  if (!visitor || !getters.userIsLogin || visitor !== getters.userId || !isFloorId(id)) return;
  save(visitor, [id, ...recentFloorIds(visitor).filter(item => item !== id)]);
}

export function forgetFloor(userId, id) {
  if (userId && isFloorId(id)) save(userId, recentFloorIds(userId).filter(item => item !== id));
}

export function clearRecentFloors(userId) {
  if (userId) save(userId, []);
}
