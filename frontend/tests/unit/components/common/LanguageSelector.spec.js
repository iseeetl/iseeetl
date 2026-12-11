import { expect } from 'vitest';
import { shallowMount } from '../../helpers/testUtils';
import LanguageSelector from '@/components/common/LanguageSelector.vue';
import { LANGUAGES } from '@/constants/languages';
import { createApplicationI18n } from '@/i18n';

const makeTranslateMock = () => {
  const calls = [];
  const translate = (key, named, options) => {
    const locale = options?.locale;
    calls.push({ key, named, locale });
    return locale ? `${key}:${locale}` : key;
  };
  return { translate, calls };
};

describe('言語選択（LanguageSelector）', () => {
  it('既定のcontrolIdでラベルとselectを関連付ける', () => {
    const { translate } = makeTranslateMock();
    const wrapper = shallowMount(LanguageSelector, {
      props: { modelValue: 'ja' },
      mocks: { $t: translate },
    });

    expect(wrapper.find('label').attributes('for')).to.equal('lang');
    expect(wrapper.find('select').attributes('id')).to.equal('lang');
  });

  it('指定したcontrolIdでラベルとselectを関連付ける', () => {
    const { translate } = makeTranslateMock();
    const wrapper = shallowMount(LanguageSelector, {
      props: { modelValue: 'ja', controlId: 'guest_profile_lang' },
      mocks: { $t: translate },
    });

    expect(wrapper.find('label').attributes('for')).to.equal('guest_profile_lang');
    expect(wrapper.find('select').attributes('id')).to.equal('guest_profile_lang');
  });

  it('初期選択はmodelValueを反映し、選択肢はLANGUAGESと一致する', () => {
    const { translate, calls } = makeTranslateMock();
    const initValue = LANGUAGES[0] ? LANGUAGES[0].value : null;

    const wrapper = shallowMount(LanguageSelector, {
      props: { modelValue: initValue },
      mocks: {
        $t: translate,
      },
    });

    expect(wrapper.vm.selectedLang).to.equal(initValue);
    expect(wrapper.vm.languages).to.deep.equal(LANGUAGES);

    const options = wrapper.findAll('option');
    expect(options.length).to.equal(LANGUAGES.length);

    expect(calls.length).to.equal(LANGUAGES.length + 1);
    expect(calls[0]).to.deep.equal({ key: '言語', named: undefined, locale: undefined });
    LANGUAGES.forEach(({ value, label }, index) => {
      expect(calls[index + 1]).to.deep.equal({ key: label, named: {}, locale: value });
      expect(options[index].attributes('value')).to.equal(value);
      expect(options[index].attributes('lang')).to.equal(value);
      expect(options[index].attributes('dir')).to.equal('auto');
      expect(options[index].text()).to.equal(`${label}:${value}`);
    });
    expect(wrapper.get('select').attributes('translate')).to.equal('no');
  });

  it('言語を選択するとchangeイベントで新しい言語を通知する', async () => {
    const { translate } = makeTranslateMock();
    // 値の変更を検証するには、言語の選択肢が2件以上必要。
    const values = LANGUAGES.map((l) => l.value);
    const initial = values[0] || null;
    const next = values[1] || values[0] || null;

    const wrapper = shallowMount(LanguageSelector, {
      props: { modelValue: initial },
      mocks: { $t: translate },
    });

    const select = wrapper.find('select');
    await select.setValue(next);

    expect(wrapper.vm.selectedLang).to.equal(next);
    expect(select.attributes('lang')).to.equal(next);
    expect(wrapper.emitted()['update:modelValue']).to.deep.equal([[next]]);
    expect(wrapper.emitted().change).to.exist;
    expect(wrapper.emitted().change[0]).to.deep.equal([next]);
  });

  it('modelValueの変更を選択状態へ反映する', async () => {
    const { translate } = makeTranslateMock();
    const values = LANGUAGES.map((l) => l.value);
    const a = values[0] || null;
    const b = values[1] || values[0] || null;

    const wrapper = shallowMount(LanguageSelector, {
      props: { modelValue: a },
      mocks: { $t: translate },
    });

    expect(wrapper.vm.selectedLang).to.equal(a);
    await wrapper.setProps({ modelValue: b });
    expect(wrapper.vm.selectedLang).to.equal(b);
  });

  it('未選択の間は選択欄に言語を固定しない', () => {
    const wrapper = shallowMount(LanguageSelector, { mocks: { $t: makeTranslateMock().translate } });
    expect(wrapper.get('select').attributes('lang')).to.equal(undefined);
  });

  it('画面言語の変更は欄のラベルに反映し、各言語名は自称を維持する', async () => {
    const i18n = createApplicationI18n({ locale: 'ja' });
    const wrapper = shallowMount(LanguageSelector, {
      props: { modelValue: 'ja' },
      global: { plugins: [i18n] },
    });
    const names = () => wrapper.findAll('option').map(option => option.text());
    const initial = names();
    expect(initial).to.have.lengthOf(LANGUAGES.length);
    expect(wrapper.get('option[value="ja"]').text()).to.equal('日本語');
    expect(wrapper.get('option[value="en"]').text()).to.equal('English');
    expect(wrapper.get('option[value="ko"]').text()).to.equal('한국어');
    expect(wrapper.get('option[value="he"]').text()).to.equal('עברית');
    expect(wrapper.get('option[value="id"]').text()).to.equal('Bahasa Indonesia');
    for (const [locale, label] of [['ja', '言語'], ['id', 'Bahasa'], ['he', 'שפה']]) {
      i18n.global.locale.value = locale;
      await wrapper.setProps({ modelValue: locale });
      await wrapper.vm.$nextTick();
      expect(wrapper.get('label').text()).to.equal(label);
      expect(wrapper.get('select').attributes('lang')).to.equal(locale);
      expect(names()).to.deep.equal(initial);
    }
  });
});
