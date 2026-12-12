<template>
  <UiDialog :open="true" class="device-setup" title-id="device_setup_title" panel-test-id="device-setup"
    initial-focus="#device_setup_title" @request-close="$emit('close')">
    <template #title>
      <h2 id="device_setup_title" tabindex="-1" class="ui-dialog__heading">{{ $t(showLater ? 'deviceSetup.firstTitle' : inApp ? 'Webプッシュ通知設定' : 'deviceSetup.title') }}</h2>
    </template>
    <div class="setup-body">
      <template v-if="external || needsCleanPage">
        <p>{{ external ? $t('deviceSetup.external', { browser: ios ? 'Safari' : 'Chrome' }) : $t('deviceSetup.clean') }}</p>
        <a :href="cleanUrl">{{ cleanUrl }}</a>
        <UiButton v-if="external" tone="primary" @click="copy">{{ $t('コピー') }}</UiButton>
      </template>
      <InstallSteps v-else-if="ios && !inApp" platform="ios" />
      <template v-if="!external && (!ios || inApp)">
        <section>
          <h3 v-if="!inApp || showLater">{{ $t(notificationHeading) }}</h3>
          <p v-if="chrome && !inApp && !installed">{{ $t('deviceSetup.optional') }}</p>
          <p v-if="!available || unsupported">{{ $t('deviceSetup.unsupported') }}</p>
          <p v-else-if="device.permission === 'denied'" role="status">
            {{ $t(ios ? 'deviceSetup.iosDenied' : android ? 'deviceSetup.androidDenied' : 'deviceSetup.denied') }}
          </p>
          <UiButton v-else-if="!loggedIn" appearance="filled" tone="primary" data-testid="setup-login" @click="$emit('login')">
            {{ $t('ログイン') }}
          </UiButton>
          <p v-else-if="loading" role="status">{{ $t('deviceSetup.loading') }}</p>
          <template v-else-if="!loadFailed">
            <p role="status">{{ $t(active ? 'deviceSetup.enabled' : 'deviceSetup.disabled') }}</p>
            <UiButton data-testid="setup-toggle" :disabled="busy" :appearance="active ? 'text' : 'filled'"
              tone="primary" @click="toggle">{{ $t(active ? 'deviceSetup.disable' : 'deviceSetup.enable') }}</UiButton>
            <p v-if="active">{{ $t(replies ? 'deviceSetup.repliesOn' : 'deviceSetup.repliesOff') }}</p>
            <UiButton v-if="active" tone="primary" @click="$emit('profile')">{{ $t('プロフィール') }}</UiButton>
          </template>
          <p v-if="showLater" class="later-tip">{{ $t('deviceSetup.firstLater') }}</p>
        </section>
        <section v-if="!inApp && !needsCleanPage && chrome" class="install-options">
          <h3>{{ $t(desktop ? 'deviceSetup.installApp' : 'deviceSetup.add') }}</h3>
          <p v-if="!installed">{{ $t(desktop ? 'deviceSetup.desktopBenefit' : 'deviceSetup.iconBenefit') }}</p>
          <p v-if="installed" role="status">{{ $t('deviceSetup.installed') }}</p>
          <template v-else-if="promptAvailable">
            <UiButton appearance="filled" tone="primary" data-testid="setup-install" @click="install">
              {{ $t('deviceSetup.install') }}
            </UiButton>
            <details class="manual-options">
              <summary>{{ $t('deviceSetup.manual') }}</summary>
              <InstallSteps :platform="desktop ? 'desktop' : 'android'" />
            </details>
          </template>
          <div v-else data-testid="setup-manual">
            <InstallSteps :platform="desktop ? 'desktop' : 'android'" />
          </div>
        </section>
      </template>
      <p v-if="message" role="status">{{ $t(message) }}</p>
    </div>
    <template #actions>
      <UiButton tone="primary" data-testid="setup-close" @click="$emit('close')">{{ $t(showLater ? 'deviceSetup.later' : '閉じる') }}</UiButton>
    </template>
  </UiDialog>
</template>

<script>
import InstallSteps from './InstallSteps.vue';
import UiDialog from '@/components/ui/UiDialog.vue';
import UiButton from '@/components/ui/UiButton.vue';
import userApi from '@/api/user';
import { copyText } from '@/utils/clipboard';
import { devicePushState, setDevicePush, watchDevicePush } from '@/utils/devicePush';
import { mobilePlatform, desktopChrome, standalone, needsExternalBrowser, setupPath,
  installPrompt, appInstalled, requestInstall } from '@/utils/installGuide';

export default {
  name: 'DeviceSetupDialog',
  components: { UiButton, UiDialog, InstallSteps },
  props: { firstLaunch: Boolean },
  emits: ['close', 'login', 'profile'],
  data() {
    return {
      platform: mobilePlatform(), desktop: desktopChrome(), inApp: standalone(),
      device: devicePushState(), busy: false, message: '', timedOut: false,
      account: null, loadFailed: false, replies: false,
    };
  },
  computed: {
    notificationHeading() {
      if (this.platform) return 'deviceSetup.receive';
      return this.desktop ? 'deviceSetup.onDesktop' : 'Webプッシュ通知設定';
    },
    cleanUrl() { return window.location.origin + setupPath(this.$route); },
    ios() { return this.platform === 'ios'; },
    android() { return this.platform === 'android'; },
    chrome() { return this.android || this.desktop; },
    showLater() { return this.firstLaunch && !this.active; },
    external() { return this.platform && !this.inApp && needsExternalBrowser(this.platform); },
    needsCleanPage() {
      return (this.platform || this.desktop) && !this.inApp && this.$route.fullPath !== setupPath(this.$route);
    },
    promptAvailable() { return Boolean(installPrompt.value); },
    installed() { return appInstalled.value; },
    loggedIn() { return this.$store.state.user.isLogin; },
    available() { return this.$store.getters.oneSignalPushAvailable; },
    unsupported() {
      return this.device.permission === 'unsupported' || (this.device.permission === 'loading' && this.timedOut);
    },
    loading() { return this.device.permission === 'loading' || (!this.loadFailed && this.account === null); },
    userId() { return this.$store.state.user.id; },
    active() { return this.account && this.device.ready && this.device.owner === this.userId; },
  },
  watch: {
    userId() { this.$emit('close'); },
  },
  mounted() {
    if (this.external || (this.ios && !this.inApp) || !this.available || !this.loggedIn) return;
    this.stopWatching = watchDevicePush((device) => {
      this.device = device;
    }, this.$store);
    this.loadTimeout = setTimeout(() => { this.timedOut = true; }, 7000);
    this.checkAccount();
  },
  beforeUnmount() {
    clearTimeout(this.loadTimeout);
    this.stopWatching?.();
  },
  methods: {
    install: requestInstall,
    async copy() {
      try {
        await copyText(this.cleanUrl);
        this.message = 'クリップボードへコピーしました';
      } catch {
        this.message = 'クリップボードへのコピーに失敗しました';
      }
    },
    async checkAccount() {
      try {
        const { data } = await userApi.fetchDetail();
        this.account = data.push_enabled ?? this.$store.state.user.pushEnabled ?? false;
        this.replies = data.reply_push_enabled ?? this.$store.state.user.replyPushEnabled ?? true;
      } catch {
        this.loadFailed = true;
        this.message = 'エラーが発生しました';
      }
    },
    async toggle() {
      if (this.busy) return;
      this.busy = true;
      this.message = '';
      const enable = !this.active;
      try {
        this.device = await setDevicePush(enable, { store: this.$store });
        if (enable) this.account = true;
      } catch (error) {
        this.device = devicePushState(window.OneSignal, this.userId);
        if (this.device.permission !== 'denied') this.message = 'deviceSetup.' + (error.code || 'failed');
      } finally {
        this.busy = false;
      }
    },
  },
};
</script>

<style scoped>
:global(.ui-dialog.device-setup) { --ui-dialog-width: 30rem; }
:global(.device-setup .ui-dialog__header) { padding-inline: 0.85rem; }
:global(.device-setup .ui-dialog__actions) { padding: 0 10px 6px; }
:global(.device-setup .ui-dialog__content) { padding: 0 clamp(14px, 4vw, 24px) 4px; }
#device_setup_title { font-size: 1.1rem; line-height: 1.45; white-space: normal; overflow-wrap: anywhere; }
#device_setup_title:focus-visible { outline-offset: 2px; border-radius: 3px; }
.setup-body { overflow-wrap: anywhere; line-height: 1.6; }
.setup-body h3 { font-size: 1rem; margin: 0 0 0.5rem; }
.setup-body p { margin: 0.5rem 0; }
.setup-body .later-tip { color: #394e67; font-size: 0.9rem; margin-top: 1rem; }
.setup-body .install-options {
  border-block-start: 1px solid #d5dce4;
  margin-block-start: 0.6rem;
  padding-block-start: 0.8rem;
}
.manual-options summary { padding-block: 0.6rem; cursor: pointer; }
.setup-body .ui-button { white-space: normal; height: auto; min-height: 44px; max-width: 100%; margin-inline: 0; }
@media (max-height: 850px) and (max-width: 520px), (max-height: 680px) {
  .setup-body > section > .ui-button { margin-block: 0.25rem; }
  .setup-body .install-options h3 { margin-top: 0; }
  .setup-body p, .setup-body h3 { margin-block: 0.25rem; }
  .setup-body .install-options { margin-block-start: 0.25rem; padding-block-start: 0.25rem; }
}
</style>
