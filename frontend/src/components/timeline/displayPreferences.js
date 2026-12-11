import { reactive } from 'vue';

export const actionOptions = [
  ['reply', '返信'], ['reaction', 'リアクション'], ['supplement', '情報付加'],
  ['edit', '編集'], ['updateTag', 'タグ更新'], ['bell', 'displayTools.follow'],
  ['language', 'sourceLanguage.edit'], ['copyTag', 'displayTools.copy'],
  ['link', '投稿のリンク'], ['share', 'Xへ内容をポストします'], ['deleteItem', '削除'],
];
export const guestActions = ['reply', 'reaction', 'bell', 'copyTag', 'link', 'share'];
export const defaults = Object.freeze({
  reply: true, reaction: true, supplement: true, edit: true, updateTag: true,
  bell: false, language: false, copyTag: false, link: false, share: false, deleteItem: false,
  actionLabels: false, tags: false, emoji: false, phrases: false,
});
const cache = new Map();
function normalized(value) {
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) =>
    [key, typeof value?.[key] === 'boolean' ? value[key] : fallback]));
}
export function preferences(id) {
  const key = 'iseeetl.display-tools.v1.' + (id || 'guest');
  if (!cache.has(key)) {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* Storage can be disabled. */ }
    cache.set(key, reactive(normalized(saved)));
  }
  return cache.get(key);
}
export function savePreferences(id, value) {
  const next = normalized(value);
  Object.assign(preferences(id), next);
  try { localStorage.setItem('iseeetl.display-tools.v1.' + (id || 'guest'), JSON.stringify(next)); }
  catch { return false; }
  return true;
}
export const displayPreferencesMixin = {
  computed: {
    displayPrefs() { return preferences(this.$store?.getters?.userId); },
    showActionLabels() { return this.displayPrefs.actionLabels; },
  },
};
