import { describe, expect, it } from 'vitest';
import { defaults, preferences, savePreferences } from '@/components/timeline/displayPreferences';

describe('表示オプション', () => {
  it('返信とリアクションのほか共同編集の入口を最初から残す', () => {
    expect(Object.keys(defaults).filter(key => defaults[key])).toEqual(['reply', 'reaction', 'supplement', 'edit', 'updateTag']);
  });
  it('個人別に保存し、未指定の項目は初期値を使う', () => {
    savePreferences('preview-a', { reply: false, link: true, tags: true, phrases: 'unexpected' });
    expect(preferences('preview-a')).toEqual({ ...defaults, reply: false, link: true, tags: true });
    expect(preferences('preview-b')).toEqual(defaults);
    savePreferences('preview-a', defaults);
    expect(preferences('preview-a')).toEqual(defaults);
  });
});
