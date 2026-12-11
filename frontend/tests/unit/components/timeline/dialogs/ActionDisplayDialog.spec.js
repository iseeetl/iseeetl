import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import ActionDisplayDialog from '@/components/timeline/dialogs/ActionDisplayDialog.vue';
import { preferences, savePreferences, defaults } from '@/components/timeline/displayPreferences';

function setup(userId) {
  return mount(ActionDisplayDialog, {
    global: {
      mocks: { $store: { getters: { userId } }, $t: key => key },
      stubs: {
        UiDialog: { template: '<div><slot name="title" /><slot /><slot name="actions" /></div>' },
      },
    },
  });
}

describe('「…」から開く表示設定', () => {
  it('操作名と配置だけを選べ、決定までは設定を書き換えない', async () => {
    const id = 'action-display-test';
    savePreferences(id, { ...defaults, emoji: true, tags: true });
    const wrapper = setup(id);
    expect(wrapper.find('[data-option="emoji"], [data-option="tags"], [data-option="phrases"], [data-option="share"]').exists()).toBe(false);
    await wrapper.get('[data-option="bell"]').setValue(true);
    await wrapper.get('[data-option="actionLabels"]').setValue(true);
    expect(preferences(id).bell).toBe(false);
    await wrapper.get('[data-testid="action-display-save"]').trigger('click');
    expect(preferences(id)).toMatchObject({ bell: true, actionLabels: true, emoji: true, tags: true });
    expect(wrapper.vm.open).toBe(false);
    wrapper.unmount();
  });
  it('ゲストの設定ではログインが必要な操作を除外し、キャンセルすると元に戻る', async () => {
    const before = { ...preferences(null) };
    const wrapper = setup(null);
    const keys = wrapper.findAll('[data-option]').map(input => input.attributes('data-option'));
    expect(keys).toEqual(['reply', 'reaction', 'bell', 'copyTag', 'link', 'actionLabels']);
    await wrapper.get('[data-option="reply"]').setValue(!before.reply);
    await wrapper.get('[data-testid="action-display-cancel"]').trigger('click');
    expect(preferences(null)).toEqual(before);
    expect(wrapper.vm.open).toBe(false);
    wrapper.unmount();
  });
});
