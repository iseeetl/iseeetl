import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { loginFromComposer, takeComposerDraft, restoreComposerDraft } from '@/features/timeline/guestMediaLogin';

const setup = async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/floor/:floor_id/room/:room_id', name: 'TimeLine', component: {} },
    { path: '/login', name: 'Login', component: {} },
    { path: '/', name: 'Home', component: {} },
  ] });
  await router.push('/floor/f/room/r?lang=id');
  const draft = { content: '入力中', tags: ['a', 'b'], sourceLanguage: 'id', replyTo: 'post1' };
  await loginFromComposer(router, router.currentRoute.value, draft);
  expect(router.currentRoute.value.query).toEqual({ floor_id: 'f', room_id: 'r', lang: 'id' });
  return { router, draft };
};

describe('ゲストの添付・録音からログイン', () => {
  it('同じルームに一度だけ下書きを渡し、有効なタグだけを戻す', async () => {
    const { router, draft } = await setup();
    await router.push('/floor/f/room/r');
    const loginDraft = takeComposerDraft(router.currentRoute.value);
    expect(loginDraft).toEqual(draft);
    expect(takeComposerDraft(router.currentRoute.value)).toBeUndefined();
    const editor = { loginDraft, selectableRoomTags: [{ _id: 'a' }] };
    restoreComposerDraft(editor, 'roomTagsSelected');
    expect(editor).toMatchObject({ loginDraft: null, content: '入力中', roomTagsSelected: ['a'], sourceLanguage: 'id' });
  });

  it.each(['/floor/f/room/other', '/floor/other/room/r', '/'])('別の画面を経由すると引き継がない %s', async path => {
    const { router } = await setup();
    await router.push(path);
    expect(takeComposerDraft(router.currentRoute.value)).toBeUndefined();
    await router.push('/floor/f/room/r');
    expect(takeComposerDraft(router.currentRoute.value)).toBeUndefined();
  });
});
