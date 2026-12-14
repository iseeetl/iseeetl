import { describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import Timeline from '@/views/Timeline.vue';
import chatApi from '@/api/chat';

// Newest first, like the shared timeline list endpoint for guests and members.
function fixture(count = 300) {
  const rows = Array.from({ length: count }, (_, i) => ({
    _id: String(i + 1), created_at: new Date(Date.UTC(2026, 1, 1) - i * 60000).toISOString(),
    replies: [{ _id: 'reply-' + (i + 1) }],
  }));
  const page = ({ from, to }) => ({
    data: rows.filter(post => (!from || post.created_at < from) && (!to || post.created_at >= to))
      .slice(0, to ? 200 : 10),
  });
  const list = vi.spyOn(chatApi, 'fetchPosts').mockImplementation(async body => page(body));
  const detail = vi.spyOn(chatApi, 'fetchDetail').mockImplementation(async ({ post_id }) => ({
    data: rows.find(post => post._id === post_id),
  }));
  const ctx = {
    ...Timeline.methods, timelineResourcesReady: true, infra: { isSocketConnect: true },
    $store: { getters: { userIsLogin: true, roomId: 'room', floorId: 'floor' } },
    timeline: reactive({ filters: [{ conditions: null, posts: [] }] }),
    ui: { currentTabIndex: 0, queryFilters: {} }, activityNavigation: {},
    $nextTick: async fn => fn?.(), $t: key => key, matchesAny: () => true,
    captureTimelineLifecycle: () => 1, isTimelineLifecycleCurrent: () => true,
    canApplyTimelineRequest: () => true, shouldIgnoreTimelineRequestError: () => false,
    reevaluateAutoLoad: vi.fn(), queueUpdateAnimationObserver: vi.fn(), setSnackbar: vi.fn(),
    ensureSmartphoneTabVisible: vi.fn(), focusActivityLocation: vi.fn(() => true),
  };
  const filter = ctx.timeline.filters[0];
  const jump = number => ctx.navigateToActivity({
    available: true, post: rows[number - 1], target: { postId: String(number), replyId: 'reply-' + number },
  }, 'Reply');
  const card = number => ({ origin_id: String(number), created_at: rows[number - 1].created_at,
    replyNotification: { _id: 'reply-' + number } });
  const readRest = async () => {
    for (let i = 0; i <= count / 10 && !filter._noMore; i++) await ctx.getNextPosts(0);
    expect(filter._noMore).toBe(true);
    expect(filter.posts.filter(p => !p.origin_id).map(p => p._id)).toEqual(rows.map(p => p._id));
  };
  return { ctx, filter, rows, list, detail, page, jump, card, readRest };
}

describe('古い通知を開いた後のタイムライン', () => {
  it.each([210, 211, 212, 280, 300])('300件中の%d件目に移動後も全件を順番に読める', async number => {
    const { ctx, list, jump, readRest, filter } = fixture();
    await ctx.fetchTimelinePosts(0);
    expect(await jump(number)).toBe(true);
    expect(list).toHaveBeenCalledTimes(number > 210 ? 3 : 2);
    expect(filter.posts.at(-1)._id).toBe(String(number));
    await readRest();
  });

  it.each(['activity', 'card'])('遠い投稿は個別に表示し、直前の一連の履歴から再開する (%s)', async mode => {
    const { ctx, filter, list, detail, jump, card, readRest, rows } = fixture(520);
    await ctx.fetchTimelinePosts(0);
    if (mode === 'activity') expect(await jump(501)).toBe(true);
    else await ctx.onPressNotification(card(501), 0);
    expect(list).toHaveBeenCalledTimes(3);
    expect(detail).toHaveBeenCalledTimes(mode === 'card' ? 1 : 0);
    expect(filter.posts.at(-1)._id).toBe('501');
    await ctx.getNextPosts(0);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ from: rows[409].created_at, to: null }));
    expect(filter.posts.slice(-2).map(p => p._id)).toEqual(['420', '501']);
    await readRest();
  });

  it('通知カードだけを表示している列でも通知日時をページの末尾として扱わない', async () => {
    const { ctx, filter, list, card, readRest } = fixture();
    filter.posts.push({ ...card(280), _id: 'notification' });
    await ctx.onPressNotification(card(280), 0);
    expect(list.mock.calls[0][0].from).toBe(null);
    expect(filter.posts.at(-1)._id).toBe('280');
    await readRest();
  });

  it('ゲストの絞り込み列で2ページ目も同じ条件を使う', async () => {
    const { ctx, filter, list, jump } = fixture();
    ctx.$store.getters.userIsLogin = false;
    ctx.ui.queryFilters.globalConditions = { keyword: 'global' };
    filter.conditions = { keyword: 'column' };
    ctx.timeline.filters.push({ conditions: null, posts: [] });
    await ctx.fetchTimelinePosts(0);
    expect(await jump(280)).toBe(true);
    expect(list).toHaveBeenCalledTimes(3);
    for (const [options] of list.mock.calls) expect(options).toMatchObject({
      globalServerQuery: { keyword: 'global' }, serverQuery: { keyword: 'column' }, isGuest: true,
    });
    expect(ctx.timeline.filters[1].posts).toEqual([]);
  });

  it('初回読込と通知移動が重なっても最新の操作だけにフォーカスする', async () => {
    const { ctx, list, page, jump, readRest } = fixture();
    let resolve;
    list.mockImplementationOnce(body => new Promise(done => { resolve = () => done(page(body)); }));
    const first = ctx.fetchTimelinePosts(0);
    const previous = jump(280);
    const next = jump(230);
    resolve();
    await first;
    expect(await previous).toBe(false);
    expect(await next).toBe(true);
    expect(ctx.focusActivityLocation).toHaveBeenCalledTimes(1);
    expect(ctx.activityNavigation.target.postId).toBe('230');
    await readRest();
  });

  it('取得中に列を変更した場合は新しい列に古い応答を追加しない', async () => {
    const { ctx, list, page, jump } = fixture();
    await ctx.fetchTimelinePosts(0);
    let resolve;
    list.mockImplementationOnce(body => new Promise(done => { resolve = () => done(page(body)); }));
    const pending = jump(280);
    ctx.ui.queryFilters.active = true;
    ctx.dialogs = { filter: {} };
    ctx.captureTimelineOperation = () => null;
    ctx.reportTimelineOperation = vi.fn();
    await ctx.successUpdateFilter(0, { conditions: { keyword: 'new' } });
    resolve();
    expect(await pending).toBe(false);
    expect(ctx.timeline.filters[0].posts).toHaveLength(10);
    expect(ctx.timeline.filters[0]._sending).toBeUndefined();
    expect(ctx.focusActivityLocation).not.toHaveBeenCalled();
  });

  it('対象範囲が空でも過去の全件を取得済みにしない', async () => {
    const { ctx, filter, list, card, readRest } = fixture();
    await ctx.fetchTimelinePosts(0);
    list.mockResolvedValueOnce({ data: [] });
    await ctx.onPressNotification(card(280), 0);
    expect(filter._noMore).toBe(false);
    await readRest();
  });

  it('同じ範囲が返されたら再取得を繰り返さず通常の読込位置を保つ', async () => {
    const { ctx, list, jump, rows, readRest } = fixture();
    await ctx.fetchTimelinePosts(0);
    const repeated = { data: rows.slice(10, 210) };
    list.mockResolvedValueOnce(repeated).mockResolvedValueOnce(repeated);
    expect(await jump(280)).toBe(false);
    expect(list).toHaveBeenCalledTimes(3);
    await readRest();
  });

  it('2ページ目の失敗時はジャンプを中止して通常の追加読込を維持する', async () => {
    const { ctx, list, page, jump, readRest } = fixture();
    await ctx.fetchTimelinePosts(0);
    list.mockImplementationOnce(async body => page(body)).mockRejectedValueOnce(new Error('offline'));
    expect(await jump(280)).toBe(false);
    expect(ctx.focusActivityLocation).not.toHaveBeenCalled();
    expect(ctx.setSnackbar).toHaveBeenCalledTimes(1);
    await readRest();
  });
});
