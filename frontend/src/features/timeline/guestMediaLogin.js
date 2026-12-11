import { buildRoomContextQuery } from '@/utils/routeRoomContext';
import { availableTagIds } from './postDefaults';

// One visit to Login and a direct return to this room in the same tab.
// Keep unsent text out of URLs, history state and persistent browser storage.
const drafts = new WeakMap();

export function guestLoginRoute(route) {
  const query = buildRoomContextQuery(route, { source: 'params', includePathFallback: true });
  if (route?.query?.lang) query.lang = route.query.lang;
  return { name: 'Login', query };
}

export function loginFromComposer(router, route, draft) {
  const login = guestLoginRoute(route);
  const { floor_id, room_id } = login.query;
  const stop = router.afterEach((to, from, failure) => {
    if (failure || to.name === 'Login') return;
    stop();
    if (from.name === 'Login' && ['TimeLine', 'TimeLinePostDetail'].includes(to.name) &&
        to.params.floor_id === floor_id && to.params.room_id === room_id) {
      drafts.set(to, draft);
    }
  });
  return router.push(login).then(failure => {
    if (failure) stop();
  }, error => {
    stop();
    throw error;
  });
}

export function takeComposerDraft(route) {
  const draft = drafts.get(route);
  drafts.delete(route);
  return draft;
}

export function restoreComposerDraft(editor, field) {
  const draft = editor.loginDraft;
  editor.loginDraft = null;
  if (!draft) return;
  editor.content = draft.content;
  editor.sourceLanguage = draft.sourceLanguage;
  editor[field] = availableTagIds(draft.tags, editor.selectableRoomTags);
  editor.tagSource = null;
}
