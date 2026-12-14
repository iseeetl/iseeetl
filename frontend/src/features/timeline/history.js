// A deep link can show a post beyond the last contiguous page. Keep the
// cursor with the list, independent of any individual posts inserted into it.
const cursors = new WeakMap();

export function historyCursor(posts) {
  if (cursors.has(posts)) return cursors.get(posts);
  for (let i = posts.length - 1; i >= 0; --i) {
    const item = posts[i];
    if (!item.origin_id && !item.replyNotification && !item.reactionNotification && !item.isFocusPost) {
      return item.created_at ?? null;
    }
  }
  return null;
}

export function updateActivityPost(posts, post) {
  const index = posts.findIndex(item => item._id === post._id && !item.origin_id);
  if (index >= 0) posts.splice(index, 1, post);
  else {
    if (!cursors.has(posts)) cursors.set(posts, historyCursor(posts));
    const before = posts.findIndex(item => !item.origin_id && new Date(item.created_at) < new Date(post.created_at));
    posts.splice(before < 0 ? posts.length : before, 0, post);
  }
}

export function mergeTimelinePage(posts, page, position) {
  if (!page.length) return;
  // Refresh duplicates (including earlier jumps) in one pass over the list.
  const pending = new Map(page.map(post => [post._id, post]));
  for (let i = 0; i < posts.length; i++) {
    const id = posts[i]._id;
    if (pending.has(id)) {
      posts[i] = pending.get(id);
      pending.delete(id);
    }
  }
  for (const post of pending.values()) {
    if (position === 'head') posts.unshift(post);
    else if (new Date(posts[posts.length - 1]?.created_at) < new Date(post.created_at)) updateActivityPost(posts, post);
    else posts.push(post);
  }
  if (position === 'tail') cursors.set(posts, page[page.length - 1].created_at);
}

// Both notification cards and the activity list move focus. Only the most
// recent navigation may move it, even when two jumps share a pending page.
export function beginHistoryNavigation(context, current = () => true) {
  const generation = context.captureTimelineLifecycle?.();
  const roomId = context.$store.getters.roomId;
  const request = Symbol();
  context.activityNavigation.request = request;
  return () => context.activityNavigation.request === request && current() &&
    context.$store.getters.roomId === roomId && context.canApplyTimelineRequest?.(generation) !== false;
}

// The server limits range queries to 200 posts. Bound the work for one
// jump, then reveal the individual target and page through the gap on scroll.
const MAX_RANGE_PAGES = 2;
const RANGE_PAGE_SIZE = 200;

export async function loadHistoryThrough(context, index, postId, to, current) {
  const filter = context.timeline.filters[index];
  const live = () => current() && filter === context.timeline.filters[index];
  for (let page = 0; page < MAX_RANGE_PAGES; page++) {
    if (filter._sending) {
      try { await filter._sending; } catch { return false; }
    }
    if (!live() || filter._sending) return false;
    const posts = filter.posts || [];
    if (posts.some(item => item._id === postId && !item.origin_id) || filter._noMore || !to) return true;
    const from = historyCursor(posts);
    if (from && !(new Date(to) < new Date(from))) return true;
    const list = await context.fetchTimelinePosts(index, { from, to, position: 'tail' });
    if (!live() || list === false) return false;
    if (!list?.length || list.length < RANGE_PAGE_SIZE || list.some(item => item._id === postId)) return true;
    const next = historyCursor(filter.posts);
    if (!next || (from && !(new Date(next) < new Date(from)))) return false;
  }
  return 'distant';
}
