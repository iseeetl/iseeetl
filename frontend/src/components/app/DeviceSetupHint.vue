<template>
  <aside v-if="visible" class="setup-hint" data-testid="setup-hint">
    <UiButton tone="primary" @click="open">
      <UiIcon name="notifications_none" :size="20" />
      {{ $t('deviceSetup.receive') }}
    </UiButton>
    <UiButton data-testid="setup-later" @click="later">{{ $t('deviceSetup.later') }}</UiButton>
  </aside>
</template>

<script>
import UiButton from '@/components/ui/UiButton.vue';
import UiIcon from '@/components/ui/UiIcon.vue';
import { mobilePlatform, standalone } from '@/utils/installGuide';
import { devicePushState } from '@/utils/devicePush';

const seenKey = 'iseeetl.deviceSetup.seen';

export default {
  name: 'DeviceSetupHint',
  components: { UiButton, UiIcon },
  inject: { openDeviceSetup: { default: null } },
  data: () => ({ visible: false }),
  mounted() {
    if (!this.openDeviceSetup || standalone() || !mobilePlatform()) return;
    const user = this.$store.state.user;
    if (user.pushEnabled && devicePushState(window.OneSignal, user.id).ready) return;
    try {
      if (localStorage.getItem(seenKey)) return;
    } catch { /* Private browsing may prevent persistence. */ }
    this.visible = true;
  },
  methods: {
    remember() {
      try {
        localStorage.setItem(seenKey, '1');
      } catch { /* The menu works without storage. */ }
    },
    open() {
      this.remember();
      this.visible = false;
      document.getElementById('app_menu_button')?.focus({ preventScroll: true });
      this.openDeviceSetup();
    },
    later() {
      this.remember();
      this.visible = false;
      document.getElementById('app_menu_button')?.focus({ preventScroll: true });
      this.$store.dispatch('doShowSnackbar', { message: this.$t('deviceSetup.reopen') });
    },
  },
};
</script>

<style scoped>
.setup-hint {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  border-radius: 8px;
  background: #eef5fb;
  margin-block: 0 12px;
}
.setup-hint .ui-button {
  min-height: 44px;
  height: auto;
  white-space: normal;
  gap: 6px;
}
.setup-hint .ui-button:first-child { color: #3032b9; }
</style>
