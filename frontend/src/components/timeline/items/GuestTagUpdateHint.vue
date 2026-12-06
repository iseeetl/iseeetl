<template>
  <UiTooltip ref="tooltip" :text="$t('タグ更新にはログインが必要です')">
    <UiButton appearance="text" tone="neutral" density="dense" iconOnly class="guest-tag-hint"
      :aria-label="$t('タグ更新にはログインが必要です')" data-testid="guest-tag-update-hint" @click.stop="explain">
      <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
        <path d="M8 3 5 18M14 3l-1.5 7M3 8h14M2 13h8" />
        <rect x="12" y="14" width="10" height="8" rx="1.5" />
        <path d="M14 14v-2a3 3 0 0 1 6 0v2" />
      </svg>
    </UiButton>
  </UiTooltip>
</template>

<script>
import UiButton from '@/components/ui/UiButton.vue';
import UiTooltip from '@/components/ui/UiTooltip.vue';
import { showSnackbar } from '@/utils/snackbar';

export default {
  name: 'GuestTagUpdateHint',
  components: { UiButton, UiTooltip },
  methods: {
    explain() {
      this.$refs.tooltip.hideTooltip();
      showSnackbar(this.$store, this.$t('タグ更新にはログインが必要です'));
    },
  },
};
</script>

<style scoped>
.ui-button.guest-tag-hint {
  color: #bdc5d3;
}
</style>
