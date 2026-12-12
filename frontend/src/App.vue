<template>
  <div id="app_container" :inert="$store.getters.inertAppContainer || null">
    <header v-if="!isArMode" role="banner">
      <AppMenu v-model:menuVisible="menuVisible" @open-profile="showProfileDialog" @open-device-setup="showDeviceSetup" />

      <div class="header-item" :aria-hidden="menuVisible ? 'true' : null" :inert="menuVisible || null">
        <a href="/" id="app_title" :aria-label="$t('アイシータイムライン')" @click="handleAppTitleClick">
          <span class="iseee"> ISeee </span>
          <span> TimeLine </span>
        </a>

        <div v-if="userIsLogin" ref="accountActions" class="avatar-content account-actions"
          @focusout="onAccountFocusOut" @keydown.esc="dismissAccountMenu">
          <UiButton
            class="profile-button"
            ref="profileButton"
            data-testid="app-profile-button"
            icon-only
            :aria-label="$t('アカウントメニュー')"
            :aria-expanded="accountMenuOpen"
            aria-controls="account-actions-panel"
            @click="toggleAccountMenu"
          >
            <UiAvatar v-if="typeof userImageName === 'undefined' || userImageName === null">
              <UiIcon name="person" :size="32" />
            </UiAvatar>
            <UiAvatar v-else>
              <img
                aria-hidden="true"
                :src="'/profile/' + $store.getters.userId + '/' + $store.getters.userImageName"
                alt=""
              />
            </UiAvatar>
          </UiButton>
          <div v-show="accountMenuOpen" id="account-actions-panel" class="account-actions__panel"
            role="group" :aria-label="$t('アカウントメニュー')">
            <button type="button" data-testid="account-profile" :disabled="logoutPending" @click="selectAccountProfile">
              <UiIcon name="person" :size="20" />{{ $t('プロフィール') }}
            </button>
            <button type="button" data-testid="account-logout" :disabled="logoutPending" @click="selectAccountLogout">
              <UiIcon name="exit_to_app" :size="20" />{{ $t('ログアウト') }}
            </button>
            <p v-if="logoutError" role="alert">{{ $t('ネットワーク接続を確認してから、再試行してください。') }}</p>
          </div>
        </div>
        <div class="avatar-content" v-else-if="$store.getters.guestId">
          <UiButton
            class="guest-profile-button"
            icon-only
            :aria-label="$t('ゲストプロフィール設定')"
            @click="showGuestProfileDialog"
          >
            <UiAvatar>
              <UiIcon name="person" :size="32" />
            </UiAvatar>
          </UiButton>
        </div>
      </div>
    </header>

    <main
      id="app_content"
      :aria-hidden="contentInert ? 'true' : null"
      :inert="contentInert || null"
    >
      <router-view :key="routeViewKey" />
    </main>

    <ProfileDialog
      :dialog-visible="profileDialogVisible"
      @open-device-setup="showDeviceSetup"
      @success="successProfile"
      @close="closeProfileDialog"
      @change-password="changePassword"
    />

    <GuestProfileDialog
      :dialog-visible="guestProfileDialogVisible"
      @success="successGuestProfile"
      @close="closeGuestProfileDialog"
    />

    <DeviceSetupDialog
      v-if="deviceSetupVisible"
      :first-launch="firstAppSetup"
      @close="deviceSetupVisible = false"
      @login="loginForDeviceSetup"
      @profile="showSetupProfile"
    />

    <HelpDialog :dialog-visible="helpDialogVisible" @close="closeHelpDialog" />

    <div class="screen-reader-only" role="status" aria-live="polite">
      {{ $store.getters.politeMessage }}
    </div>
    <div class="screen-reader-only" role="alert" aria-live="assertive">
      {{ $store.getters.assertiveMessage }}
    </div>
    <UiSnackbar
      data-testid="app-snackbar"
      v-model="snackbarActiveProxy"
      :message="$store.getters.snackbarMessage"
      :action-label="$store.getters.snackbarAction?.label || ''"
      @action="$store.getters.snackbarAction?.run?.()"
      :position="$store.getters.snackbarPosition"
      :duration="$store.getters.snackbarDuration"
      :is-infinity="$store.getters.snackbarIsInfinity"
    />
  </div>
</template>

<script>
import { mapState } from 'vuex';
import { isCrawlerUserAgent, normalizeSupportedLocale, resolveBrowserLocale } from '@/utils/locale.js';
import { updateDocumentTitle } from '@/router.js';
import { logoutToFloor } from '@/features/profile/logoutToFloor';
import AppMenu from '@/components/app/AppMenu.vue';
import GuestProfileDialog from '@/components/app/GuestProfileDialog.vue';
import DeviceSetupDialog from '@/components/app/DeviceSetupDialog.vue';
import { offerFirstAppSetup, rememberSetupLogin, consumeSetupLogin } from '@/utils/firstAppLaunch';
import { withRoomContextQuery } from '@/utils/routeRoomContext';
import HelpDialog from '@/components/help/HelpDialog.vue';
import ProfileDialog from '@/components/profile/ProfileDialog.vue';
import UiAvatar from '@/components/ui/UiAvatar.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiIcon from '@/components/ui/UiIcon.vue';
import UiSnackbar from '@/components/ui/UiSnackbar.vue';
import {
  beginPlannedPageLeave,
  resetPlannedPageLeave,
  shouldBeginPlannedPageLeaveForClick,
} from '@/utils/plannedPageLeave';

export default {
  components: {
    AppMenu,
    DeviceSetupDialog,
    GuestProfileDialog,
    HelpDialog,
    ProfileDialog,
    UiAvatar,
    UiButton,
    UiIcon,
    UiSnackbar,
  },
  inject: {
    analyticsPageReporter: {
      from: 'analyticsPageReporter',
      default: null,
    },
  },
  provide() {
    return {
      openDeviceSetup: this.showDeviceSetup,
      passwordChangeNavigation: {
        getReturnTo: () => this.passwordChangeOrigin || { name: 'Floor' },
        reopenProfile: this.reopenProfileAfterNavigation,
      },
    };
  },
  data() {
    return {
      deviceSetupVisible: false,
      firstAppSetup: false,
      resumeDeviceSetup: consumeSetupLogin(this.$route),
      menuVisible: false,
      accountMenuOpen: false,
      logoutPending: false,
      logoutError: false,

      profileDialogVisible: false,
      profilePendingRouteName: null,
      passwordChangeOrigin: null,
      profileAnalyticsToken: null,
      guestProfileDialogVisible: false,
      helpDialogVisible: false,
    };
  },
  beforeCreate() {
    // 起動時に復元した状態を使って表示言語を決める。
    if (isCrawlerUserAgent(window.navigator.userAgent)) {
      this.$i18n.locale = 'ja';
    } else {
      // 保存済みの言語設定がなければ、ブラウザの言語を使用する。
      if (typeof this.$store.getters.lang === 'undefined' || this.$store.getters.lang === null) {
        const browserLang = resolveBrowserLocale(window.navigator);

        this.$i18n.locale = browserLang;

        this.$store.dispatch('doSetLang', {
          lang: browserLang,
        });
      } else {
        const browserLang = resolveBrowserLocale(window.navigator);
        const normalizedLang = normalizeSupportedLocale(this.$store.getters.lang, browserLang);
        this.$i18n.locale = normalizedLang;
        if (normalizedLang !== this.$store.getters.lang) {
          this.$store.dispatch('doSetLang', { lang: normalizedLang });
        }
      }
    }
  },
  mounted() {
    this.synchronizeDocumentLocale(this.$i18n.locale);
    this.setFillHeight();

    window.addEventListener('load', this.setFillHeight);
    window.addEventListener('resize', this.setFillHeight);
    window.addEventListener('pagehide', this.handlePageHide);
    window.addEventListener('pageshow', this.handlePageShow);
    document.addEventListener('keydown', this.handleGlobalHelpShortcut);
    document.addEventListener('pointerdown', this.onAccountPointerDown, true);
    void this.offerSetupOnLaunch();
  },
  beforeUnmount() {
    this._launchCancelled = true;
    this.endProfileAnalytics(false);
    document.removeEventListener('keydown', this.handleGlobalHelpShortcut);
    document.removeEventListener('pointerdown', this.onAccountPointerDown, true);
    window.removeEventListener('load', this.setFillHeight);
    window.removeEventListener('resize', this.setFillHeight);
    window.removeEventListener('pagehide', this.handlePageHide);
    window.removeEventListener('pageshow', this.handlePageShow);
  },
  watch: {
    userIsLogin(isLogin) {
      if (!isLogin) {
        this.deviceSetupVisible = false;
        this.resumeDeviceSetup = false;
        this.accountMenuOpen = false;
        this.passwordChangeOrigin = null;
        this.profileDialogVisible = false;
        this.profilePendingRouteName = null;
        this.endProfileAnalytics(true);
      }
    },
    '$route.fullPath'() {
      this._launchCancelled = true;
      this.accountMenuOpen = false;
      this.deviceSetupVisible = false;
      if (this.resumeDeviceSetup && this.$route.name !== 'Login') {
        this.resumeDeviceSetup = false;
        consumeSetupLogin(this.$route);
        if (this.userIsLogin) this.$nextTick(this.showDeviceSetup);
      }
      if (
        this.$route.name !== 'ChangePassword' &&
        !(this.$route.name === 'SendResetPasswordLink' && this.$route.query.from === 'ChangePassword')
      ) {
        this.passwordChangeOrigin = null;
      }
      this.profileDialogVisible = false;
      this.profilePendingRouteName = null;
      if (!this.profileAnalyticsToken) return;
      this.endProfileAnalytics(false, {
        deferUntilNavigation: true,
        navigationAlreadyChanged: true,
      });
    },
    // 言語変更時に文書言語とページタイトルを同期する。画面配置は常にLTRとする。
    '$i18n.locale'(newVal) {
      const normalizedLang = normalizeSupportedLocale(newVal);
      if (newVal !== normalizedLang) {
        this.$i18n.locale = normalizedLang;
        this.$store.dispatch('doSetLang', { lang: normalizedLang });
        return;
      }
      this.synchronizeDocumentLocale(normalizedLang);
    },
  },
  computed: {
    ...mapState({
      userIsLogin: (state) => state.user.isLogin,
      userImageName: (state) => state.user.imageName,
    }),
    snackbarActiveProxy: {
      get() {
        return this.$store.getters.snackbarVisible;
      },
      set(newVal) {
        if (newVal === false) {
          this.$store.dispatch('doHideSnackbar');
        }
      },
    },
    isArMode() {
      return this.$route.query.armode === 'on';
    },
    routeViewKey() {
      if (this.$route.name === 'Room') {
        const floorId = String(this.$route.params?.floor_id || '');
        return `room-list:${floorId}`;
      }
      if (['TimeLine', 'TimeLinePostDetail'].includes(this.$route.name)) {
        const floorId = String(this.$route.params?.floor_id || '');
        const roomId = String(this.$route.params?.room_id || '');
        return `timeline:${floorId}:${roomId}`;
      }
      const matchedRoutes = Array.isArray(this.$route.matched) ? this.$route.matched : [];
      return matchedRoutes[matchedRoutes.length - 1]?.path || this.$route.name || 'route';
    },
    contentInert() {
      return this.menuVisible;
    },
  },
  methods: {
    synchronizeDocumentLocale(locale) {
      document.documentElement.setAttribute('lang', locale);
      document.documentElement.setAttribute('dir', 'ltr');
      void this.$nextTick(() => {
        updateDocumentTitle({
          route: this.$route,
          translate: (key) => this.$t(key),
          documentObject: document,
        });
      });
    },
    setFillHeight() {
      const vh = window.innerHeight * 0.01;
      document.documentElement.style.setProperty('--vh', `${vh}px`);
    },

    closeNavigationUi() {
      this.accountMenuOpen = false;
      this.menuVisible = false;
    },
    handleAppTitleClick(event) {
      if (shouldBeginPlannedPageLeaveForClick(event)) {
        beginPlannedPageLeave();
      }
    },
    handlePageHide() {
      beginPlannedPageLeave();
    },
    handlePageShow() {
      this.setFillHeight();
      resetPlannedPageLeave();
    },
    toggleAccountMenu() {
      this.logoutError = false;
      this.accountMenuOpen = !this.accountMenuOpen;
    },
    onAccountPointerDown(event) {
      if (this.accountMenuOpen && !this.$refs.accountActions?.contains(event.target)) this.accountMenuOpen = false;
    },
    onAccountFocusOut(event) {
      if (event.relatedTarget && !this.$refs.accountActions?.contains(event.relatedTarget)) this.accountMenuOpen = false;
    },
    dismissAccountMenu(event) {
      if (!this.accountMenuOpen) return;
      event.stopPropagation();
      this.accountMenuOpen = false;
      this.$refs.profileButton?.$el?.focus();
    },
    selectAccountProfile() {
      this.accountMenuOpen = false;
      this.$refs.profileButton?.$el?.focus();
      this.showProfileDialog();
    },
    async selectAccountLogout() {
      if (this.logoutPending) return;
      this.logoutPending = true;
      this.logoutError = false;
      try {
        await logoutToFloor(this, () => { this.accountMenuOpen = false; });
      } catch {
        this.logoutError = true;
        if (!this.accountMenuOpen) {
          this.$store.dispatch('doShowSnackbar', { message: this.$t('ネットワーク接続を確認してから、再試行してください。'), role: 'alert' });
        }
      } finally {
        this.logoutPending = false;
      }
    },
    async offerSetupOnLaunch() {
      if (!this.$store.getters.oneSignalPushAvailable) return;
      if (!await offerFirstAppSetup(this.$route, this.$store.state.user)) return;
      if (this._launchCancelled || this.$store.getters.inertAppContainer || this.shouldIgnoreHelpShortcut()) return;
      this.showDeviceSetup(true);
    },
    showDeviceSetup(firstLaunch = false) {
      this._launchCancelled = true;
      this.firstAppSetup = firstLaunch === true;
      this.deviceSetupVisible = true;
    },
    showSetupProfile() {
      this.deviceSetupVisible = false;
      this.helpDialogVisible = false;
      if (!this.profileDialogVisible) this.$nextTick(this.showProfileDialog);
    },
    loginForDeviceSetup() {
      this.deviceSetupVisible = false;
      this.helpDialogVisible = false;
      this.resumeDeviceSetup = true;
      rememberSetupLogin(this.$route);
      this.$router.push(withRoomContextQuery({ name: 'Login' }, this.$route, { source: 'params' }));
    },
    showProfileDialog() {
      if (this.userIsLogin) {
        this.profilePendingRouteName = null;
        this.profileDialogVisible = true;
        this.beginProfileAnalytics();
      }
    },
    async reopenProfileAfterNavigation() {
      // 画面遷移時のダイアログ終了と、戻り先の描画が済んでから開く。
      await this.$nextTick();
      this.$refs.profileButton?.$el?.focus();
      this.showProfileDialog();
    },
    successProfile() {
      this.profilePendingRouteName = null;
      this.profileDialogVisible = false;
    },
    closeProfileDialog() {
      this.profileDialogVisible = false;
      const changePasswordRequested = this.profilePendingRouteName === 'ChangePassword';
      const alreadyOnChangePassword = this.$route.name === 'ChangePassword';
      const deferredAnalyticsToken =
        changePasswordRequested && !alreadyOnChangePassword
          ? this.profileAnalyticsToken
          : null;
      this.endProfileAnalytics(
        !changePasswordRequested || alreadyOnChangePassword,
        changePasswordRequested && !alreadyOnChangePassword
          ? { deferUntilNavigation: true }
          : undefined
      );
      if (changePasswordRequested) {
        this.profilePendingRouteName = null;
        if (!alreadyOnChangePassword) {
          if (!(this.$route.name === 'SendResetPasswordLink' && this.$route.query.from === 'ChangePassword')) {
            this.passwordChangeOrigin = this.$route.fullPath;
          }
          try {
            const navigation = this.$router.push({ name: 'ChangePassword' });
            if (navigation && typeof navigation.then === 'function') {
              void navigation
                .then((failure) => {
                  if (failure) {
                    this.restoreProfileAnalyticsAfterNavigationFailure(deferredAnalyticsToken);
                  }
                })
                .catch(() => {
                  this.restoreProfileAnalyticsAfterNavigationFailure(deferredAnalyticsToken);
                });
            }
          } catch (_error) {
            this.restoreProfileAnalyticsAfterNavigationFailure(deferredAnalyticsToken);
          }
        }
      }
    },
    changePassword() {
      this.profilePendingRouteName = 'ChangePassword';
      this.profileDialogVisible = false;
    },
    beginProfileAnalytics() {
      if (this.profileAnalyticsToken) return true;
      try {
        this.profileAnalyticsToken =
          this.analyticsPageReporter?.beginVirtualPage?.('Profile') || null;
        return this.profileAnalyticsToken !== null;
      } catch (_error) {
        this.profileAnalyticsToken = null;
        return false;
      }
    },
    endProfileAnalytics(restore, {
      deferUntilNavigation = false,
      navigationAlreadyChanged = false,
    } = {}) {
      const token = this.profileAnalyticsToken;
      this.profileAnalyticsToken = null;
      if (!token) return false;
      try {
        const options = { restore: restore === true };
        if (deferUntilNavigation === true) options.deferUntilNavigation = true;
        if (navigationAlreadyChanged === true) options.navigationAlreadyChanged = true;
        return this.analyticsPageReporter?.endVirtualPage?.(token, options) === true;
      } catch (_error) {
        return false;
      }
    },
    restoreProfileAnalyticsAfterNavigationFailure(token) {
      this.profileDialogVisible = false;
      this.profilePendingRouteName = null;
      try {
        return this.analyticsPageReporter?.restoreDeferredVirtualPage?.(token) === true;
      } catch (_error) {
        return false;
      }
    },
    showGuestProfileDialog() {
      this.guestProfileDialogVisible = true;
    },
    successGuestProfile() {
      this.guestProfileDialogVisible = false;
    },
    closeGuestProfileDialog() {
      this.guestProfileDialogVisible = false;
    },

    isHelpShortcutKey(event) {
      if (!event || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) {
        return false;
      }
      return event.key === '?' || (event.key === '/' && event.shiftKey) || (event.code === 'Slash' && event.shiftKey);
    },

    isEditableShortcutTarget(target) {
      if (!target || !target.tagName) return false;
      const tagName = target.tagName.toLowerCase();
      if (['input', 'textarea', 'select'].indexOf(tagName) !== -1) return true;
      if (target.isContentEditable) return true;
      if (typeof target.closest === 'function') {
        return !!target.closest('[contenteditable="true"], [role="textbox"], .multiselect, .tag-group');
      }
      return false;
    },

    isDialogShortcutTarget(target) {
      return !!(target && typeof target.closest === 'function' && target.closest('[role="dialog"]'));
    },

    shouldIgnoreHelpShortcut(event) {
      const target = event && event.target ? event.target : document.activeElement;
      return (
        this.menuVisible ||
        this.accountMenuOpen ||
        this.profileDialogVisible ||
        this.guestProfileDialogVisible ||
        this.deviceSetupVisible ||
        this.helpDialogVisible ||
        this.isEditableShortcutTarget(target) ||
        this.isDialogShortcutTarget(target)
      );
    },

    handleGlobalHelpShortcut(event) {
      if (!this.isHelpShortcutKey(event) || this.shouldIgnoreHelpShortcut(event)) return;
      event.preventDefault();
      this.openHelpDialog();
    },

    openHelpDialog() {
      this.helpDialogVisible = true;
    },

    closeHelpDialog() {
      this.helpDialogVisible = false;
    },
  },
};
</script>

<style scoped>
.skip-link {
  position: absolute;
  top: -40px;
  inset-inline-start: 0;
  background: #000;
  color: #fff;
  padding: 8px;
  z-index: 100;
  transition: top 0.3s ease;
}
.skip-link:focus {
  top: 0;
}

header {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 4px;
  background-color: #000000;
}
#app_title {
  color: #ffffff !important;
  font-size: 20px;
}
.iseee {
  font-weight: bold;
}
.header-item {
  display: flex;
  align-items: center;
  width: 100%;
}
.avatar-content {
  margin-inline-start: auto;
}
.account-actions {
  position: relative;
}
.account-actions__panel {
  position: absolute;
  z-index: 20;
  top: calc(100% + 4px);
  inset-inline-end: 4px;
  width: max-content;
  min-width: 11rem;
  max-width: calc(100vw - 16px);
  padding: 4px;
  color: #18212c;
  background: #fff;
  border: 1px solid #ccc;
  border-radius: 6px;
  box-shadow: 0 3px 12px #0003;
}
.account-actions__panel button {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.account-actions__panel button:hover,
.account-actions__panel button:focus-visible {
  background: #eef2fa;
}
.account-actions__panel p {
  max-width: 18rem;
  margin: 6px;
}
.profile-button,
.guest-profile-button {
  width: 40px;
  min-width: 40px;
  min-height: 40px;
  margin: 0 6px;
  color: #fff;
}
</style>
