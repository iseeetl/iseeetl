<template>
  <slot v-for="key in direct" :key="key" :name="key" :labelled="showActionLabels" />
  <div v-if="guest || openDisplayTools || secondary.length" class="action-disclosure" :class="{ 'has-login': guest }" @keydown.esc="collapse">
    <UiTooltip :disabled="expanded" :text="$t('その他')">
      <UiButton ref="more" class="more-actions" appearance="text" tone="neutral" density="dense"
        :icon-only="!showActionLabels" :aria-label="$t('その他')" :aria-expanded="expanded" :aria-controls="panelId"
        @click.stop="expanded = !expanded">
        <UiIcon name="more_horiz" :size="20" />
        <span v-if="showActionLabels">{{ $t('その他') }}</span>
      </UiButton>
    </UiTooltip>
    <div v-show="expanded" :id="panelId" class="additional-actions">
      <slot v-for="key in secondary" :key="key" :name="key" :labelled="showActionLabels" />
      <template v-if="guest && expanded">
        <UiTooltip v-for="[key, label] in loginActions" :key="key" :text="$t(label)" :disabled="!!loginAction">
          <UiButton class="guest-action" appearance="text" tone="neutral" density="dense"
            :icon-only="!showActionLabels" :aria-label="$t(label)" aria-haspopup="dialog"
            :aria-description="$t('ログインが必要です')"
            :data-testid="'guest-action-' + key" @click.stop="loginAction = label">
            <LockedActionIcon :name="actionIcons[key]" />
            <span v-if="showActionLabels" class="action-label">{{ $t(label) }}</span>
          </UiButton>
        </UiTooltip>
      </template>
      <UiTooltip v-if="openDisplayTools" :text="$t('displayTools.choose')" :disabled="showActionLabels">
        <button type="button" class="choose-tools" aria-haspopup="dialog" :aria-label="$t('displayTools.choose')" @click.stop="openDisplayTools()">
          <UiIcon name="tune" :size="18" />
          <span v-if="showActionLabels">{{ $t('displayTools.always') }}</span>
        </button>
      </UiTooltip>
    </div>
  </div>
  <ConfirmDialog v-if="guest && loginAction" class="guest-action-login" :dialog-visible="true"
    :title="$t(loginAction)" :message="$t('ログインが必要です')"
    :cancel-label="$t('キャンセル')" :confirm-label="$t('ログイン')" confirm-tone="primary"
    text-actions close-on-escape close-on-backdrop
    cancel-test-id="guest-action-cancel" confirm-test-id="guest-action-login"
    @confirm="$router.push(loginRoute)" @closed="loginAction = null" />
</template>
<script>
import { useId } from 'vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LockedActionIcon from './LockedActionIcon.vue';
import { guestLoginRoute } from '@/features/timeline/guestMediaLogin';
import UiButton from '@/components/ui/UiButton.vue';
import UiIcon from '@/components/ui/UiIcon.vue';
import UiTooltip from '@/components/ui/UiTooltip.vue';
import { actionOptions, guestActions, displayPreferencesMixin } from './displayPreferences';
const keys = actionOptions.map(([key]) => key);
export default {
  components: { UiButton, UiIcon, UiTooltip, ConfirmDialog, LockedActionIcon },
  props: { hasTags: Boolean, hasText: Boolean },
  mixins: [displayPreferencesMixin],
  inject: { openDisplayTools: { default: null } },
  setup() {
    // Only offer actions for which signing in is sufficient on another person's item.
    const actionIcons = { supplement: 'post_add', updateTag: 'tag', language: 'translate' };
    return { panelId: 'more-' + useId(), actionIcons };
  },
  data() { return { expanded: false, loginAction: null }; },
  computed: {
    guest() { return this.$store.getters.userId === null; },
    loginActions() {
      return actionOptions.filter(([key]) => this.actionIcons[key] &&
        (key !== 'updateTag' || this.hasTags) && (key !== 'language' || this.hasText));
    },
    loginRoute() { return guestLoginRoute(this.$route); },
    availableKeys() {
      return this.guest ? keys.filter(key => guestActions.includes(key)) : keys;
    },
    direct() { return this.availableKeys.filter(key => this.displayPrefs[key]); },
    secondary() { return this.availableKeys.filter(key => !this.displayPrefs[key]); },
  },
  methods: {
    collapse(event) {
      if (!this.expanded || event.defaultPrevented) return;
      event.stopPropagation();
      this.expanded = false;
      this.$refs.more?.focus();
    },
  },
};
</script>
<style scoped>
.action-disclosure { display:contents; }
.action-disclosure:not(.has-login):not(:has(.additional-actions :is(button, a))) { display:none; }
.additional-actions { display:flex; flex-wrap:wrap; align-items:center; flex-basis:100%; gap:4px; min-width:0; padding-block:4px; }
.more-actions, .more-actions .ui-icon, .choose-tools { color:rgb(195,209,255); }
.choose-tools { max-width:100%; min-width:36px; justify-content:center; overflow-wrap:anywhere; display:flex; align-items:center; gap:5px; background:transparent; border:0; cursor:pointer; padding:6px; min-height:36px; }
.guest-action.ui-button { margin: 0 2px; color: rgb(195,209,255); }
.guest-action .action-label { margin-inline-start: 7px; }

:global(.guest-action-login .ui-dialog__heading) {
  padding-inline: 12px;
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
