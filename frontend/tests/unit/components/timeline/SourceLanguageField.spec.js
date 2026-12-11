import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import Field from '@/components/timeline/SourceLanguageField.vue';
import { createApplicationI18n } from '@/i18n';

describe('本文の言語', () => {
  it.each(['ja', 'id', 'en'])('%s でラベルと選択欄を関連付け、説明文や空の参照を残さない', async (locale) => {
    const i18n = createApplicationI18n({ locale });
    const wrapper = mount(Field, {
      props: { modelValue: 'ja', controlId: 'source' },
      global: { plugins: [i18n] },
    });
    const select = wrapper.get('select');
    expect(select.attributes('id')).toBe('source');
    expect(wrapper.get('label').attributes('for')).toBe('source');
    expect(wrapper.get('label').text()).toBe(i18n.global.t('sourceLanguage.label'));
    expect(wrapper.find('.ui-field__description').exists()).toBe(false);
    expect(select.attributes('aria-describedby')).toBeUndefined();
    expect(select.get('option[value="ja"]').text()).toBe(i18n.global.t('日本語'));
    await select.setValue('id');
    expect(wrapper.emitted('update:modelValue')).toEqual([['id']]);
    wrapper.unmount();
  });
});
