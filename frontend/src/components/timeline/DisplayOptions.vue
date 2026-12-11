<template>
  <section class="display-tools">
    <fieldset v-if="!inputOnly" :disabled="!actionsEnabled">
      <legend class="screen-reader-only">{{ $t('displayTools.always') }}</legend>
      <div class="options-grid">
        <label v-for="[key, label] in availableActions" :key="key">
          <input type="checkbox" :data-option="key" :checked="modelValue[key]" @change="change(key, $event.target.checked)" />
          <TagCopyIcon v-if="key === 'copyTag'" />
          <img v-else-if="key === 'share'" class="share-icon" src="/assets/image/x.svg" alt="" />
          <UiIcon v-else :name="icons[key]" :size="19" />
          <span>{{ $t(key === 'language' ? 'sourceLanguage.label' : label) }}</span>
        </label>
      </div>
    </fieldset>
    <label v-if="!inputOnly" class="label-option">
      <input type="checkbox" data-option="actionLabels" :checked="modelValue.actionLabels"
        @change="change('actionLabels', $event.target.checked)" />
      <span>{{ $t('displayTools.actionLabels') }}</span>
    </label>
    <fieldset v-else>
      <legend class="screen-reader-only">{{ $t('displayTools.input') }}</legend>
      <label v-for="key in inputKeys" :key="key">
        <input type="checkbox" :data-option="key" :checked="modelValue[key]" @change="change(key, $event.target.checked)" />
        {{ $t(`displayTools.${key}`) }}
      </label>
    </fieldset>
    <div v-if="!compact" class="option-actions">
      <button v-if="!inputOnly" type="button" :disabled="!actionsEnabled" @click="showAll">{{ $t('displayTools.all') }}</button>
      <button type="button" :data-testid="inputOnly ? 'reset-input-tools' : 'reset-tools'" @click="resetSection">{{ $t('displayTools.reset') }}</button>
    </div>
  </section>
</template>
<script>
import UiIcon from '@/components/ui/UiIcon.vue';
import TagCopyIcon from './items/TagCopyIcon.vue';
import { actionOptions, defaults, guestActions } from './displayPreferences';
const inputKeys = ['emoji', 'phrases', 'tags'];
const icons = {
  reply: 'reply', reaction: 'add_reaction', supplement: 'post_add', edit: 'create', updateTag: 'tag',
  bell: 'notifications_none', language: 'translate', link: 'link', deleteItem: 'delete',
};
export default {
  components: { UiIcon, TagCopyIcon },
  inject: { externalShareEnabled: { default: () => () => false } },
  props: { modelValue: { type: Object, required: true }, actionsEnabled: Boolean, compact: Boolean, inputOnly: Boolean },
  emits: ['update:modelValue'],
  data: () => ({ icons, inputKeys }),
  computed: {
    availableActions() {
      return actionOptions.filter(([key]) => {
        if (key === 'share') return this.externalShareEnabled();
        return this.$store.getters.userId || guestActions.includes(key);
      });
    },
  },
  methods: {
    change(key, value) { this.$emit('update:modelValue', { ...this.modelValue, [key]: value }); },
    resetSection() {
      const keys = this.inputOnly ? inputKeys : [...this.availableActions.map(([key]) => key), 'actionLabels'];
      this.$emit('update:modelValue', { ...this.modelValue, ...Object.fromEntries(keys.map(key => [key, defaults[key]])) });
    },
    showAll() {
      this.$emit('update:modelValue', { ...this.modelValue, ...Object.fromEntries(this.availableActions.map(([key]) => [key, true])) });
    },
  },
};
</script>
<style scoped>
.option-actions { display: flex; flex-wrap: wrap; gap: 4px 12px; }
.option-actions button {
  background: transparent;
  border: 0;
  color: #343eb4;
  font: inherit;
  padding: 6px;
  min-height: 40px;
  cursor: pointer;
}
.option-actions button:disabled { color: #677487; cursor: default; }
.option-actions button:hover { text-decoration: underline; }
.display-tools fieldset > label { margin-bottom: 6px; }
.display-tools fieldset { min-width: 0; margin: 0; padding: 0; border: 0; color: inherit; }
.display-tools .options-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.display-tools label {
  display: flex;
  align-items: center;
  overflow-wrap: anywhere;
  cursor: pointer;
  box-sizing: border-box;
  min-width: 0;
  min-height: 44px;
  border: 1px solid #c4c9d4;
  border-radius: 7px;
  padding: 7px;
  line-height: 1.32;
  gap: 5px;
}
.display-tools fieldset label:has(:checked) { background: #eef0ff; border-color: #7277de; color: #242d89; }
.display-tools label:focus-within { outline: 2px solid #343eb4; outline-offset: -2px; }
.display-tools input { flex: none; width: 16px; height: 16px; margin: 0; accent-color: #454ad6; }
.display-tools .label-option { margin-top: 8px; border-color: transparent; gap: 8px; }
.display-tools .ui-icon, .share-icon { flex: none; width: 19px; height: 19px; }
.share-icon { filter: brightness(0); }
.display-tools label > span:last-child { text-wrap: balance; }
@media (max-width: 360px) {
  .display-tools label { padding: 5px; gap: 4px; }
}
</style>
