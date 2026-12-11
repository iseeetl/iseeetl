<template>
  <UiDialog class="action-display-dialog" :open="open" :title-id="titleId" data-testid="action-display-dialog"
    initial-focus=".options-grid input" close-on-escape close-on-backdrop
    @request-close="open = false" @closed="$emit('close')">
    <template #title>
      <h2 :id="titleId" class="ui-dialog__heading">{{ $t('displayTools.always') }}</h2>
    </template>
    <DisplayOptions v-model="draft" compact actions-enabled />
    <template #actions>
      <UiButton appearance="filled" tone="neutral" data-testid="action-display-cancel" @click="open = false">
        {{ $t('キャンセル') }}
      </UiButton>
      <UiButton appearance="filled" tone="primary" data-testid="action-display-save" @click="save">
        {{ $t('決定') }}
      </UiButton>
    </template>
  </UiDialog>
</template>

<script>
import { useId } from 'vue';
import UiDialog from '@/components/ui/UiDialog.vue';
import UiButton from '@/components/ui/UiButton.vue';
import { showSnackbar } from '@/utils/snackbar';
import DisplayOptions from '../DisplayOptions.vue';
import { preferences, savePreferences } from '../displayPreferences';

export default {
  components: { UiDialog, UiButton, DisplayOptions },
  emits: ['close'],
  setup() { return { titleId: 'action-display-' + useId() }; },
  data() {
    const account = this.$store.getters.userId;
    return { account, open: true, draft: { ...preferences(account) } };
  },
  watch: {
    '$store.getters.userId'() { this.open = false; },
  },
  methods: {
    save() {
      if (this.account === this.$store.getters.userId && !savePreferences(this.account, this.draft)) {
        showSnackbar(this.$store, this.$t('displayTools.temporary'), 'alert');
      }
      this.open = false;
    },
  },
};
</script>

<style scoped>
:global(.action-display-dialog .ui-dialog__panel) { width: 460px; }
:global(.action-display-dialog .ui-dialog__content) { padding: 4px 14px 0; }
:global(.action-display-dialog .ui-dialog__actions) { gap: 10px; padding: 10px 14px 16px; }
.action-display-dialog .ui-dialog__heading { white-space: normal; overflow-wrap: anywhere; padding: 8px 14px; }
.action-display-dialog .ui-button { flex: 1; min-height: 44px; margin: 0; white-space: normal; overflow-wrap: anywhere; }
</style>
