import { beginPlannedPageLeave } from '@/utils/plannedPageLeave';

/* global __ISEEETL_EDITION__ */
export const edition = typeof __ISEEETL_EDITION__ === 'string' ? __ISEEETL_EDITION__ : '';

export function editingTimeline(doc) {
  return Array.from(doc?.querySelectorAll?.('.timeline-editor-dialog') || [])
    .some((el) => el.getClientRects().length > 0);
}

export function destination(route) {
  const floor = route.params?.floor_id ?? (/^\/login\/?$/i.test(route.path) ? route.query?.floor_id : null);
  return typeof floor === 'string' && /^[a-f0-9]{24}$/i.test(floor) ? floor.toLowerCase() : 'home';
}

// Resolve a floor independently in each tab. Access control remains in the API.
export function createEditionGuard(win, build) {
  let revision = 0;
  return async (to, from) => {
    const ticket = ++revision;
    if (!build || !win || !from.matched?.length) return true;
    const floor = destination(to);
    if (floor === destination(from)) return true;
    if (editingTimeline(win.document)) return false;
    let reload = false;
    try {
      const response = await win.fetch('/__ui/resolve/' + floor, { cache: 'no-store' });
      if (!response.ok) throw new Error('No edition');
      reload = (await response.json()).build !== build;
    } catch {
      // Let the canonical document request display the server's recovery page.
      reload = true;
    }
    if (ticket !== revision || editingTimeline(win.document)) return false;
    if (!reload) return true;
    if (!to.fullPath.startsWith('/') || to.fullPath.startsWith('//')) return false;
    const target = new URL(to.fullPath, win.location.origin);
    if (target.origin !== win.location.origin) return false;
    beginPlannedPageLeave();
    if (win.location.href === target.href || from.path === '/login') win.location.replace(target.href);
    else win.location.assign(target.href);
    return false;
  };
}
