// Use the same translation for the displayed text and its screen reader language.
function contentTranslation(data, targetLang) {
  if (data.lang === targetLang || !data.translations) return null;
  return data.translations.find(item => item.lang === targetLang)
    || data.translations.find(item => item.lang === 'en') || null;
}

export default {
  getTitle(data, targetLang) {
    if (!data.lang) return data.title;
    if (data.lang === targetLang) return data.title;
    // 翻訳が存在しない場合は原文を表示する。
    if (data.translations === undefined) return data.title;
    const translation = data.translations.find((translation) => translation.lang === targetLang);
    if (translation === undefined) return data.title;
    return translation.title;
  },

  getDescription(data, targetLang) {
    if (!data.lang) return data.description;
    if (data.lang === targetLang) return data.description;
    // 翻訳が存在しない場合は原文を表示する。
    if (data.translations === undefined) return data.description;
    const translation = data.translations.find((translation) => translation.lang === targetLang);
    if (translation === undefined) return data.description;
    return translation.description;
  },

  getTagName(tag, targetLang) {
    if (!tag.translations) return tag.name;
    // 表示言語の翻訳がなければ元のタグ名を使う。
    const translation = tag.translations.find((translation) => translation.lang === targetLang);
    if (translation) return translation.name;
    return tag.name;
  },

  getContent(data, targetLang) {
    const translation = contentTranslation(data, targetLang);
    return translation ? translation.content : data.content;
  },

  getContentLanguage(data, targetLang) {
    return contentTranslation(data, targetLang)?.lang || data.lang || undefined;
  },

  needsTranslation(data, targetLang) {
    return !!contentTranslation(data, targetLang);
  },

  getTranslatedTagName(tagId, roomTags, targetLang) {
    if (!roomTags) return null;
    const tag = roomTags.find((tag) => tag._id === tagId);
    if (!tag) return null;
    if (!tag.translations) return tag.name;
    const translation = tag.translations.find((translation) => translation.lang === targetLang);
    if (!translation) return tag.name;
    return translation.name;
  },
};
