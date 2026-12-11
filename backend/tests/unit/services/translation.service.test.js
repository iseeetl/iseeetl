jest.mock('../../../integrations/google/translate.client', () => ({
  translateText: jest.fn(),
  translateTextWithMetadata: jest.fn(),
}));
jest.mock('../../../services/googleApiUsage.service', () => ({
  canTranslate: jest.fn(),
}));
jest.mock('../../../utils/logger', () => ({
  error: jest.fn(),
}));
const mockIsGoogleTranslateEnabled = jest.fn(() => true);
jest.mock('../../../config/featureFlags', () => ({
  isGoogleTranslateEnabled: mockIsGoogleTranslateEnabled,
}));

const { translateText, translateTextWithMetadata } = require('../../../integrations/google/translate.client');
const { canTranslate } = require('../../../services/googleApiUsage.service');
const logger = require('../../../utils/logger');
const translationService = require('../../../services/translation.service');

describe('translationのサービス', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockIsGoogleTranslateEnabled.mockReturnValue(true);
  });

  test.each([
    ['translateTag', { name: '学校' }, 'name', 'sekolah'],
    ['translateQuickTextGroup', { title: 'あいさつ' }, 'content', 'Salam'],
    ['translateQuickTextItem', { label: 'ありがとう' }, 'content', 'Terima kasih'],
  ])('%s はインドネシア語を翻訳先に含め、原文言語と重複を除く', async (method, input, key, translated) => {
    canTranslate.mockResolvedValue(true);
    translateText.mockResolvedValue([translated]);
    const result = await translationService[method]('u1', { ...input, lang: 'ja' }, ['ja', 'id', 'id']);
    expect(translateText).toHaveBeenCalledTimes(1);
    expect(translateText).toHaveBeenCalledWith({
      contents: Object.values(input), sourceLanguageCode: 'ja', targetLanguageCode: 'id',
    });
    expect(result).toEqual([{ user: 'u1', lang: 'id', [key]: translated }]);
  });

  test('インドネシア語の投稿本文を日本語に翻訳する', async () => {
    canTranslate.mockResolvedValue(true);
    translateText.mockResolvedValue(['ありがとう']);
    const result = await translationService.translateContent('u1', 'Terima kasih', 'id', ['ja', 'id']);
    expect(translateText).toHaveBeenCalledWith({
      contents: ['Terima kasih'], sourceLanguageCode: 'id', targetLanguageCode: 'ja',
    });
    expect(result).toEqual([{ user: 'u1', guest_id: null, lang: 'ja', content: 'ありがとう' }]);
  });

  test.each([
    ['translateTitleAndDescription', () => translationService.translateTitleAndDescription('u1', 'title', 'desc', 'ja', ['en'])],
    ['translateTag', () => translationService.translateTag('u1', { name: 'tag', lang: 'ja' }, ['en'])],
    ['translateQuickTextGroup', () => translationService.translateQuickTextGroup('u1', { title: 'group', lang: 'ja' }, ['en'])],
    ['translateQuickTextItem', () => translationService.translateQuickTextItem('u1', { label: 'item', lang: 'ja' }, ['en'])],
    ['translateTranscription', () => translationService.translateTranscription('u1', 'hello', ['ja'])],
    ['translateContent', () => translationService.translateContent('u1', 'hello', 'ja', ['en'])],
    ['translateGuestContent', () => translationService.translateGuestContent('g1', 'hello', 'ja', ['en'])],
  ])('%sは利用量DBの障害を一度だけERRORに記録して翻訳を中止する', async (operation, translate) => {
    canTranslate.mockRejectedValue(Object.assign(new Error('private-fixture'), { code: 13 }));

    await expect(translate()).resolves.toEqual(operation === 'translateTranscription' ? {lang:null,translations:[]} : []);

    expect(translateText).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(`[translation.service] ${operation} failed`, {
      reason: 'usage_check_failed', source_language: operation === 'translateTranscription' ? null : 'ja', target_languages: operation === 'translateTranscription' ? ['ja'] : ['en'],
      error_code: 13, error_type: 'Error', http_status: null, request_id: null,
    });
  });

  test('API失敗のログにAI解析の対象情報と診断項目だけを記録する', async () => {
    canTranslate.mockResolvedValue(true);
    translateText.mockRejectedValue(Object.assign(new Error('private-fixture response'), {
      code: 8, response: { status: 429, headers: { 'x-request-id': 'fixture-request' }, data: 'private-fixture' },
    }));
    const context = {
      source_type: 'reply', source_id: 'reply-1', post_id: 'post-1', reply_id: 'reply-1',
      setting_id: 'setting-1', kind: 'video', field: 'title',
    };
    const result = await translationService.translateContent('u1', 'private-fixture input', 'ja', ['en'], {
      ...context, content: 'private-fixture', error: 'private-fixture', token: 'private-fixture',
    });

    expect(result).toEqual([]);
    expect(translationService.getFailedTranslationLanguages(result)).toEqual(['en']);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith('[translation.service] translateContent:en failed', {
      ...context, reason: 'provider_failed', target_language: 'en',
      error_code: 8, error_type: 'Error', http_status: 429, request_id: 'fixture-request',
    });
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('private-fixture');
  });

  test('利用量DBの障害にもAI解析の対象情報を付ける', async () => {
    canTranslate.mockRejectedValue(new Error('private-fixture'));
    await translationService.translateContent('u1', 'hello', 'ja', ['en'], {
      post_id: 'post-1', setting_id: 'setting-1', field: 'body',
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith('[translation.service] translateContent failed', expect.objectContaining({
      post_id: 'post-1', setting_id: 'setting-1', field: 'body', reason: 'usage_check_failed',
    }));
  });

  test.each([
    ['タイトルと説明', () => translationService.translateTitleAndDescription('u1', 'title', 'desc', 'ja', ['en'])],
    ['タグ', () => translationService.translateTag('u1', { name: 'tag', lang: 'ja' }, ['en'])],
    ['単語グループ', () => translationService.translateQuickTextGroup('u1', { title: 'group', lang: 'ja' }, ['en'])],
    ['単語', () => translationService.translateQuickTextItem('u1', { label: 'item', lang: 'ja' }, ['en'])],
    ['本文', () => translationService.translateContent('u1', 'hello', 'ja', ['en'])],
    ['ゲストの本文', () => translationService.translateGuestContent('g1', 'hello', 'ja', ['en'])],
  ])('Google翻訳無効時は%sの利用量確認と外部サービス呼出しを省く', async (_label, translate) => {
    mockIsGoogleTranslateEnabled.mockReturnValue(false);

    await expect(translate()).resolves.toEqual([]);

    expect(canTranslate).not.toHaveBeenCalled();
    expect(translateText).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  describe('タイトルと説明の翻訳', () => {
    test('入力が空の場合は何もしない', async () => {
      const res = await translationService.translateTitleAndDescription('u1', '', '', 'ja', ['en']);

      expect(res).toEqual([]);
      expect(canTranslate).not.toHaveBeenCalled();
      expect(translateText).not.toHaveBeenCalled();
    });

    test('canTranslate が false の場合は空配列', async () => {
      canTranslate.mockResolvedValue(false);

      const res = await translationService.translateTitleAndDescription('u1', 't', 'd', 'ja', ['en']);

      expect(canTranslate).toHaveBeenCalledWith('td', 'ja', ['en']);
      expect(translateText).not.toHaveBeenCalled();
      expect(res).toEqual([]);
    });

    test('翻訳結果を返す', async () => {
      canTranslate.mockResolvedValue(true);
      translateText.mockResolvedValueOnce(['TITLE_FR', 'DESC_FR']).mockResolvedValueOnce(['TITLE_JA', 'DESC_JA']);

      const res = await translationService.translateTitleAndDescription('u1', 'Title', 'Desc', 'en', [
        'en',
        'fr',
        'ja',
      ]);

      expect(canTranslate).toHaveBeenCalledWith('TitleDesc', 'en', ['fr', 'ja']);
      expect(translateText).toHaveBeenCalledWith({
        contents: ['Title', 'Desc'],
        sourceLanguageCode: 'en',
        targetLanguageCode: 'fr',
      });
      expect(res).toEqual([
        { user: 'u1', lang: 'fr', title: 'TITLE_FR', description: 'DESC_FR' },
        { user: 'u1', lang: 'ja', title: 'TITLE_JA', description: 'DESC_JA' },
      ]);
    });

    test('例外時は空配列', async () => {
      canTranslate.mockResolvedValue(true);
      translateText.mockRejectedValue(new Error('fail'));

      const res = await translationService.translateTitleAndDescription('u1', 'Title', 'Desc', 'en', ['fr']);

      expect(res).toEqual([]);
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('translateTitleAndDescription'),
        expect.objectContaining({ reason: 'provider_failed', error_type: 'Error', target_language: 'fr' })
      );
    });
  });

  describe('単語グループの翻訳', () => {
    test('ソースを除外した target に対して翻訳する', async () => {
      canTranslate.mockResolvedValue(true);
      translateText.mockResolvedValueOnce(['HELLO']).mockResolvedValueOnce(['BONJOUR']);

      const res = await translationService.translateQuickTextGroup('u1', { title: 'hello', lang: 'ja' }, [
        'ja',
        'en',
        'en',
        'fr',
      ]);

      expect(canTranslate).toHaveBeenCalledWith('hello', 'ja', ['en', 'fr']);
      expect(translateText).toHaveBeenCalledTimes(2);
      expect(res).toEqual([
        { user: 'u1', lang: 'en', content: 'HELLO' },
        { user: 'u1', lang: 'fr', content: 'BONJOUR' },
      ]);
    });
  });

  describe('単語の翻訳', () => {
    test('ラベルが空の場合は空配列', async () => {
      const res = await translationService.translateQuickTextItem('u1', { label: '', lang: 'ja' }, ['en']);

      expect(res).toEqual([]);
      expect(canTranslate).not.toHaveBeenCalled();
      expect(translateText).not.toHaveBeenCalled();
    });

    test('翻訳結果を返す', async () => {
      canTranslate.mockResolvedValue(true);
      translateText.mockResolvedValueOnce(['LABEL_EN']);

      const res = await translationService.translateQuickTextItem('u1', { label: 'Label', lang: 'ja' }, ['en', 'ja']);

      expect(canTranslate).toHaveBeenCalledWith('Label', 'ja', ['en']);
      expect(res).toEqual([{ user: 'u1', lang: 'en', content: 'LABEL_EN' }]);
    });
  });

  describe('タグの翻訳', () => {
    test('name が空の場合は空配列', async () => {
      const res = await translationService.translateTag('u1', { name: '', lang: 'ja' }, ['en']);
      expect(res).toEqual([]);
      expect(canTranslate).not.toHaveBeenCalled();
    });

    test('lowerCase で返す', async () => {
      canTranslate.mockResolvedValue(true);
      translateText.mockResolvedValueOnce(['TagName']);

      const res = await translationService.translateTag('u1', { name: 'Tag', lang: 'ja' }, ['en']);

      expect(canTranslate).toHaveBeenCalledWith('Tag', 'ja', ['en']);
      expect(res).toEqual([{ user: 'u1', lang: 'en', name: 'tagname' }]);
    });

    test('例外時は空配列', async () => {
      canTranslate.mockResolvedValue(true);
      translateText.mockRejectedValue(new Error('fail'));

      const res = await translationService.translateTag('u1', { name: 'Tag', lang: 'ja' }, ['en']);

      expect(res).toEqual([]);
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('translateTag'),
        expect.objectContaining({ reason: 'provider_failed', error_type: 'Error', target_language: 'en' })
      );
    });
  });

  describe('本文の翻訳', () => {
    test('canTranslate が false の場合は空配列', async () => {
      canTranslate.mockResolvedValue(false);

      const res = await translationService.translateContent('u1', 'hello', 'ja', ['en']);

      expect(res).toEqual([]);
      expect(translateText).not.toHaveBeenCalled();
    });

    test('翻訳結果を返す', async () => {
      canTranslate.mockResolvedValue(true);
      translateText.mockResolvedValueOnce(['HELLO']);

      const res = await translationService.translateContent('u1', 'hello', 'ja', ['en', 'ja']);

      expect(canTranslate).toHaveBeenCalledWith('hello', 'ja', ['en']);
      expect(res).toEqual([{ user: 'u1', guest_id: null, lang: 'en', content: 'HELLO' }]);
    });

    test('一部言語が失敗しても成功した翻訳を保持し、失敗言語を通知用メタデータへ残す', async () => {
      canTranslate.mockResolvedValue(true);
      translateText
        .mockResolvedValueOnce(['HELLO'])
        .mockRejectedValueOnce(new Error('provider failed'))
        .mockResolvedValueOnce(['HALLO']);

      const res = await translationService.translateContent('u1', 'hello', 'ja', ['en', 'fr', 'de']);

      expect(res).toEqual([
        { user: 'u1', guest_id: null, lang: 'en', content: 'HELLO' },
        { user: 'u1', guest_id: null, lang: 'de', content: 'HALLO' },
      ]);
      expect(translationService.getFailedTranslationLanguages(res)).toEqual(['fr']);
      expect(Object.keys(res)).toEqual(['0', '1']);
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('translateContent:fr'),
        expect.objectContaining({ reason: 'provider_failed', error_type: 'Error', target_language: 'fr' })
      );
    });

    test('翻訳先を正規化し、未対応言語と不正型を利用量計算から除外する', async () => {
      canTranslate.mockResolvedValue(true);
      translateText.mockResolvedValueOnce(['HELLO']);

      const res = await translationService.translateContent('u1', 'hello', 'ja', [
        ' EN ',
        'zz',
        1,
        null,
        'en',
        'JA',
      ]);

      expect(canTranslate).toHaveBeenCalledWith('hello', 'ja', ['en']);
      expect(translateText).toHaveBeenCalledTimes(1);
      expect(res).toEqual([{ user: 'u1', guest_id: null, lang: 'en', content: 'HELLO' }]);
    });

    test('例外時は空配列', async () => {
      canTranslate.mockResolvedValue(true);
      translateText.mockRejectedValue(new Error('fail'));

      const res = await translationService.translateContent('u1', 'hello', 'ja', ['en']);

      expect(res).toEqual([]);
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('translateContent'),
        expect.objectContaining({ reason: 'provider_failed', error_type: 'Error', target_language: 'en' })
      );
    });
  });

  describe('ゲストの本文の翻訳', () => {
    test('内容が空の場合は空配列', async () => {
      const res = await translationService.translateGuestContent('g1', '', 'ja', ['en']);
      expect(res).toEqual([]);
      expect(canTranslate).not.toHaveBeenCalled();
    });

    test('翻訳結果を返す', async () => {
      canTranslate.mockResolvedValue(true);
      translateText.mockResolvedValueOnce(['HELLO']);

      const res = await translationService.translateGuestContent('g1', 'hello', 'ja', ['en', 'ja']);

      expect(canTranslate).toHaveBeenCalledWith('hello', 'ja', ['en']);
      expect(res).toEqual([{ user: null, guest_id: 'g1', lang: 'en', content: 'HELLO' }]);
    });

    test('未対応言語だけの場合は利用量を加算しない', async () => {
      const targets = Array.from({ length: 100 }, (_, index) => `invalid-${index}`);

      const res = await translationService.translateGuestContent('g1', 'hello', 'ja', targets);

      expect(res).toEqual([]);
      expect(canTranslate).not.toHaveBeenCalled();
      expect(translateText).not.toHaveBeenCalled();
    });

    test('例外時は空配列', async () => {
      canTranslate.mockResolvedValue(true);
      translateText.mockRejectedValue(new Error('fail'));

      const res = await translationService.translateGuestContent('g1', 'hello', 'ja', ['en']);

      expect(res).toEqual([]);
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('translateGuestContent'),
        expect.objectContaining({ reason: 'provider_failed', error_type: 'Error', target_language: 'en' })
      );
    });
  });
});


describe('transcript source detection', () => {
  beforeEach(() => { jest.resetAllMocks(); mockIsGoogleTranslateEnabled.mockReturnValue(true); canTranslate.mockResolvedValue(true); });
  test('detects the spoken language independently and includes the post language among targets', async () => {
    translateTextWithMetadata.mockImplementation(async ({targetLanguageCode}) => [{text:targetLanguageCode === 'ja' ? '展示は右側です。' : 'The exhibit is on the right.',detectedLanguageCode:'en'}]);
    const result = await translationService.translateTranscription('u', 'The exhibit is on the right.', ['ja','en','ja']);
    expect(result.lang).toBe('en'); expect(result.translations.map(x=>x.lang)).toEqual(['ja','en']);
    for (const [request] of translateTextWithMetadata.mock.calls) expect(request).not.toHaveProperty('sourceLanguageCode');
  });
  test.each([null, 'xx', 'ja'])('conflicting or unavailable detection (%s) stays unknown', async (second) => {
    translateTextWithMetadata.mockResolvedValueOnce([{text:'訳',detectedLanguageCode:'en'}]).mockResolvedValueOnce([{text:'text',detectedLanguageCode:second}]);
    expect((await translationService.translateTranscription('u','sample',['ja','en'])).lang).toBeNull();
  });
  test('a failed target retains the successful translation and original language',async()=>{
    translateTextWithMetadata.mockResolvedValueOnce([{text:'説明',detectedLanguageCode:'en'}]).mockRejectedValueOnce(new Error('fixture failure'));
    const result=await translationService.translateTranscription('u','description',['ja','fr']);
    expect(result.lang).toBe('en'); expect(result.translations).toHaveLength(1);
    expect(translationService.getFailedTranslationLanguages(result.translations)).toEqual(['fr']);
  });
  test('disabled translation neither requests nor assigns the post language',async()=>{
    mockIsGoogleTranslateEnabled.mockReturnValue(false);
    expect(await translationService.translateTranscription('u','description',['ja'])).toEqual({lang:null,translations:[]});
    expect(translateTextWithMetadata).not.toHaveBeenCalled();
  });
});
