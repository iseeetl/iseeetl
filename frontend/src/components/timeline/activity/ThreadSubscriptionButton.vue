<template>
  <UiTooltip v-if="center?.enabled" ref="tooltip" :text="$t(subscribed ? 'activity.unfollow' : 'activity.follow')">
    <UiButton class="thread-subscription" appearance="text" tone="neutral" density="dense" :icon-only="!labelled" :disabled="busy" :aria-pressed="String(subscribed)"
      :aria-label="$t(subscribed ? 'activity.unfollow' : 'activity.follow')" @click.stop="toggle">
      <UiIcon :name="subscribed ? 'notifications_active' : 'notifications_none'" :size="20" />
    <span v-if="labelled" class="action-label" style="margin-inline-start:4px;color:rgb(195,209,255)">{{ $t(subscribed ? 'activity.unfollow' : 'activity.follow') }}</span>
    </UiButton>
  </UiTooltip>
</template>
<script>
import UiButton from '@/components/ui/UiButton.vue';
import UiIcon from '@/components/ui/UiIcon.vue';
import UiTooltip from '@/components/ui/UiTooltip.vue';
export default { components: { UiButton, UiIcon, UiTooltip }, props: { labelled: Boolean, postId: String },
  inject: { activityController: { default: null } }, data: () => ({ busy: false }),
  computed: { center() { return this.activityController?.center(); }, subscribed() { return this.center?.subscribedIds.includes(this.postId) || false; } },
  methods: {
    async toggle() {
      if (this.busy) return;
      this.$refs.tooltip?.hideTooltip();
      this.busy = true;
      try {
        await this.center.subscribe(this.postId, !this.subscribed);
      } finally {
        this.busy = false;
      }
    },
  },
};
</script>

<style scoped>
.thread-subscription.ui-button { color: rgb(195, 209, 255); }
.thread-subscription.ui-button[aria-pressed="true"] { color: #ffdb67; }
.thread-subscription.ui-button:focus-visible { outline-color: currentColor; }
</style>
