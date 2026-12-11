import { expect, it, vi } from 'vitest';
import Login from '@/views/Login.vue';

const floor = '1'.repeat(24);
const room = '2'.repeat(24);
const key = '3'.repeat(48);
const hash = '#room-invite-' + [floor, room, key].join('-');
const invite = { name: 'PrivateRoomInvite', params: { floor_id: floor, room_id: room }, hash: '#' + key };
const context = () => ({
  ...Login.methods,
  $router: { push: vi.fn(), replace: vi.fn() },
  $route: { hash, query: {}, params: {} },
  $store: { dispatch: vi.fn(), getters: { lang: 'id' } },
  $i18n: { locale: 'id' }, $t: key => key, setSnackbar: vi.fn(),
});

it('Google・LINEのポップアップと通常ログインは招待の確認画面に戻る', () => {
  const ctx = context();
  ctx.afterLogin({ user_id: 'synthetic', lang: 'id' });
  expect(ctx.$router.replace).toHaveBeenCalledWith(invite);
  expect(ctx.$router.push).not.toHaveBeenCalled();
});

it('LINEが同じタブで認証しても対応する招待に一度だけ戻り、外部URLに招待情報を付けない', () => {
  const ctx = context();
  const query = Login.computed.roomContextQuery.call(ctx);
  expect(query).toEqual({ floor_id: floor, room_id: room });
  ctx.rememberLineInvite();
  ctx.$route = { hash: '#oauth=line', query, params: {} };
  ctx.afterLogin({ user_id: 'synthetic', lang: 'id' }, true);
  expect(ctx.$router.replace).toHaveBeenCalledWith(invite);
  expect(ctx.consumeLineInvite()).toBeNull();
});

it('別のルームからの復帰、または期限切れの招待情報を使用しない', () => {
  const ctx = context();
  ctx.rememberLineInvite();
  ctx.$route.query = { floor_id: floor, room_id: floor };
  expect(ctx.consumeLineInvite()).toBeNull();
  ctx.rememberLineInvite();
  ctx.$route.query.room_id = room;
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 610000);
  try { expect(ctx.consumeLineInvite()).toBeNull(); } finally { clock.mockRestore(); }
});
