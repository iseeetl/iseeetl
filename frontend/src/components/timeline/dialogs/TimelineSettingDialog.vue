<template>
  <BaseEditDialog
    class="timeline-setting-dialog"
    :visible="visible"
    :sending="sending"
    title-id="timeline_setting_dialog_title"
    :title-text="$t('タイムライン設定')"
    :cancel-label="$t('キャンセル')"
    :confirm-label="$t('決定')"
    :actions-adjacent="true"
    progress-mode="indeterminate"
    cancel-test-id="dialog-timeline-setting-cancel-desktop"
    mobile-cancel-test-id="dialog-timeline-setting-cancel-mobile"
    confirm-test-id="dialog-timeline-setting-confirm"
    data-testid="dialog-timeline-setting"
    initial-focus="#display_name"
    @cancel="onPressCancelButton"
    @confirm="onPressDoneButton"
    @opened="openedDialog"
    @closed="closedDialog"
  >
    <div class="timeline-options">
      <h3 id="timeline_setting_display_title">
        {{ $t('timelineSettingDialog.displayItems') }}
        <small>{{ $t('aiVisibility.allRooms') }}</small>
      </h3>
      <div class="setting-grid" role="group" aria-labelledby="timeline_setting_display_title">
        <label class="setting-choice" for="display_name">
          <input type="checkbox" id="display_name" v-model="displayName" />
          <span :title="$t('supplementTitle.displayHeadings')">{{ $t('timelineSettingDialog.headings') }}</span>
        </label>
        <label class="setting-choice" for="display_date">
          <input type="checkbox" id="display_date" v-model="displayDate" />
          <span :title="$t('「日付」を表示する')">{{ $t('timelineSettingDialog.date') }}</span>
        </label>
        <label class="setting-choice" for="display_tag">
          <input type="checkbox" id="display_tag" v-model="displayTag" />
          <span :title="$t('「タグ」を表示する')">{{ $t('タグ') }}</span>
        </label>
        <label class="setting-choice" for="display_alternative_text">
          <input type="checkbox" id="display_alternative_text" v-model="displayAlternativeText" />
          <span :title="$t('altText.display')">{{ $t('代替テキスト') }}</span>
        </label>
        <label class="setting-choice" for="display_supplement">
          <input type="checkbox" id="display_supplement" v-model="displaySupplement" />
          <span :title="$t('「付加情報」を表示する')">{{ $t('付加情報') }}</span>
        </label>
        <label class="setting-choice" for="display_actionbutton">
          <input type="checkbox" id="display_actionbutton" v-model="displayActionButton" />
          <span :title="$t('timelineSettingDialog.showActionButtons')">{{ $t('timelineSettingDialog.actions') }}</span>
        </label>
        <label
          v-if="canManageFloor"
          class="setting-choice manage"
          for="display_user_kick_button"
        >
          <input type="checkbox" id="display_user_kick_button" v-model="displayUserKickButton" />
          <span :title="$t('「ユーザキックボタン」を表示する')">{{ $t('timelineSettingDialog.kickButton') }}</span>
        </label>
      </div>
      <details class="setting-fold" ref="toolsSection" data-testid="display-tools">
        <summary>{{ $t('displayTools.always') }}</summary>
        <DisplayOptions v-model="toolDraft" :actions-enabled="displayActionButton" />
      </details>
      <details class="setting-fold" ref="inputSection" data-testid="input-tools">
        <summary>{{ $t('displayTools.input') }}</summary>
        <DisplayOptions v-model="toolDraft" input-only />
      </details>
      <details class="setting-fold" v-if="visible && editingRoomId" ref="aiSection">
        <summary>{{ $t('aiVisibility.roomTitle') }}</summary>
        <AIVisibilitySettings :key="editingRoomId"
          :room-id="editingRoomId" :room-title="roomTitle" :tags="roomTags" :enabled="displaySupplement" v-model="aiPreference" />
      </details>
      <button v-if="activityController?.center()?.enabled" type="button" class="activity-link"
        @click="visible = false; activityController.center().showSettings()">
        {{ $t('activity.settings') }} <UiIcon name="chevron_right" :size="18" />
      </button>
      <details class="setting-fold" v-else-if="visible && editingRoomId" ref="noticeSection">
        <summary>{{ $t('updateNotice.title') }}</summary>
        <UpdateNoticeSettings v-model="updatePreference" :room-title="roomTitle" />
      </details>
      <div class="speech-speed-group">
        <label for="speech_speed">{{ $t('読み上げ速度') }}</label>
        <input
          type="range"
          id="speech_speed"
          name="speech_name"
          ref="speechSpeedRef"
          min="0"
          max="3"
          step="0.1"
          v-model.number="speechSpeed"
          aria-valuemin="0"
          aria-valuemax="3"
          :aria-valuenow="speechSpeed"
          :aria-valuetext="speechSpeed"
        />
        <span class="speech-speed-value">{{ speechSpeed }}</span>
      </div>
      <details class="setting-fold" ref="animationSection">
        <summary>{{ $t('流す') }}</summary>
        <label class="setting-choice" for="enable_text_animation">
          <input type="checkbox" id="enable_text_animation" v-model="enableTextAnimation" />
          <span>{{ $t('「流す」のアニメーションを行う') }}</span>
        </label>
        <div class="animation-speed-group">
          <label for="animation_speed">{{ $t('流すスピード') }}</label>
          <select id="animation_speed" name="animation_speed" class="input-select" v-model="animationSpeed">
            <option value="slow">{{ $t('遅い') }}</option>
            <option value="normal">{{ $t('普通') }}</option>
            <option value="fast">{{ $t('速い') }}</option>
            <option value="very_fast">{{ $t('とても速い') }}</option>
          </select>
        </div>
      </details>
    </div>
  </BaseEditDialog>

  <ConfirmDialog
    :dialog-visible="discardConfirmVisible"
    :title="$t('確認')"
    :message="$t('変更内容を破棄しますか？')"
    :confirm-label="$t('破棄する')"
    :cancel-label="$t('編集に戻る')"
    confirm-tone="danger"
    text-actions
    :close-on-escape="true"
    :close-on-backdrop="true"
    @confirm="confirmDiscard"
    @cancel="cancelDiscard"
    @closed="closedDiscardConfirm"
  />
</template>

<script>
import DisplayOptions from '../DisplayOptions.vue';
import { preferences, defaults, savePreferences } from '../displayPreferences';
import { showSnackbar } from '@/utils/snackbar';
import UpdateNoticeSettings from '@/components/timeline/UpdateNoticeSettings.vue';
import { normalizeUpdatePreference } from '@/features/timeline/updateNotices';
import AIVisibilitySettings from '@/components/timeline/inputs/AIVisibilitySettings.vue';
import { normalizeAIVisibility } from '@/features/timeline/aiVisibility';
import { canManageFloor } from '@/utils/floorPermissions';
import UiIcon from '@/components/ui/UiIcon.vue';
import BaseEditDialog from '@/components/common/BaseEditDialog.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';

export default {
  inject: { activityController: { default: null } },
  emits: ['close', 'success'],
  name: 'TimelineSettingDialog',
  components: {
    UiIcon,
    DisplayOptions,
    AIVisibilitySettings,
    UpdateNoticeSettings,
    BaseEditDialog,
    ConfirmDialog,
  },
  props: {
    dialogVisible: Boolean,
    roomId: String,
    roomTitle: String,
    roomTags: { type: Array, default: () => [] },
  },
  computed: {
    canManageFloor() {
      return canManageFloor(this.$store.getters.userRole, this.$store.getters.roomRole);
    },
  },
  data() {
    return {
      visible: this.dialogVisible,
      toolDraft: { ...defaults },
      sending: false,
      initialSnapshot: null,
      discardConfirmVisible: false,
      closeAfterDiscard: false,

      editingRoomId: null,
      aiPreference: normalizeAIVisibility(),
      updatePreference: normalizeUpdatePreference(),
      speechSpeed: null,
      displayName: null,
      displayDate: null,
      displayTag: null,
      displaySupplement: null,
      displayAlternativeText: true,
      displayActionButton: null,
      enableTextAnimation: null,
      animationSpeed: 'normal',
      displayUserKickButton: true,
    };
  },
  watch: {
    roomId() {
      if (this.visible && this.editingRoomId && this.editingRoomId !== this.roomId) {
        this.initialSnapshot = null;
        this.visible = false;
      }
    },
    dialogVisible() {
      this.visible = this.dialogVisible;
    },
  },
  methods: {
    openedDialog() {
      this.editingRoomId = this.roomId;
      this.toolDraft = { ...preferences(this.$store.getters.userId) };
      for (const name of ['toolsSection', 'inputSection', 'aiSection', 'noticeSection', 'animationSection']) {
        if (this.$refs[name]) this.$refs[name].open = false;
      }
      this.updatePreference = normalizeUpdatePreference(this.$store.getters.roomUpdatePreference?.(this.roomId));
      this.aiPreference = normalizeAIVisibility(this.$store.getters.roomAIVisibility?.(this.roomId));
      this.speechSpeed = this.$store.getters.speechSpeed;
      this.displayName = this.$store.getters.displayName;
      this.displayDate = this.$store.getters.displayDate;
      this.displayTag = this.$store.getters.displayTag;
      this.displaySupplement = this.$store.getters.displaySupplement;
      this.displayAlternativeText = this.$store.getters.displayAlternativeText !== false;
      this.displayActionButton = this.$store.getters.displayActionButton;
      this.enableTextAnimation = this.$store.getters.enableTextAnimation;
      this.animationSpeed = this.$store.getters.animationSpeed;
      this.displayUserKickButton = this.$store.getters.displayUserKickButton;
      this.initialSnapshot = this.getEditSnapshot();
    },

    onPressCancelButton() {
      if (this.sending) return;
      if (this.hasUnsavedChanges()) {
        this.discardConfirmVisible = true;
        return;
      }
      this.visible = false;
    },

    getEditSnapshot() {
      return JSON.stringify({
        toolDraft: this.toolDraft,
        aiPreference: this.aiPreference,
        updatePreference: this.updatePreference,
        speechSpeed: this.speechSpeed,
        displayName: this.displayName,
        displayDate: this.displayDate,
        displayTag: this.displayTag,
        displaySupplement: this.displaySupplement,
        displayAlternativeText: this.displayAlternativeText,
        displayActionButton: this.displayActionButton,
        enableTextAnimation: this.enableTextAnimation,
        animationSpeed: this.animationSpeed,
        displayUserKickButton: this.displayUserKickButton,
      });
    },

    hasUnsavedChanges() {
      return this.initialSnapshot !== null && this.initialSnapshot !== this.getEditSnapshot();
    },

    confirmDiscard() {
      this.closeAfterDiscard = true;
      this.discardConfirmVisible = false;
    },

    cancelDiscard() {
      this.discardConfirmVisible = false;
    },

    closedDiscardConfirm() {
      if (!this.closeAfterDiscard) return;
      this.closeAfterDiscard = false;
      this.visible = false;
    },

    getCommittedSettingSnapshot() {
      return {
        speechSpeed: this.$store.getters.speechSpeed,
        displayName: this.$store.getters.displayName,
        displayDate: this.$store.getters.displayDate,
        displayTag: this.$store.getters.displayTag,
        displaySupplement: this.$store.getters.displaySupplement,
        displayAlternativeText: this.$store.getters.displayAlternativeText !== false,
        displayActionButton: this.$store.getters.displayActionButton,
        enableTextAnimation: this.$store.getters.enableTextAnimation,
        animationSpeed: this.$store.getters.animationSpeed,
        displayUserKickButton: this.$store.getters.displayUserKickButton,
      };
    },

    async onPressDoneButton() {
      if (this.sending || (this.editingRoomId || null) !== (this.roomId || null)) return;
      this.sending = true;
      try {
        await this.$store.dispatch('doUpdateTimeLineSetting', {
          speechSpeed: this.speechSpeed,
          displayName: this.displayName,
          displayDate: this.displayDate,
          displayTag: this.displayTag,
          displaySupplement: this.displaySupplement,
        displayAlternativeText: this.displayAlternativeText,
          displayActionButton: this.displayActionButton,
          enableTextAnimation: this.enableTextAnimation,
          animationSpeed: this.animationSpeed,
          displayUserKickButton: this.displayUserKickButton,
        });
        if ((this.editingRoomId || null) !== (this.roomId || null)) return;
        if (this.editingRoomId) this.$store.commit('setRoomUpdatePreference', {roomId:this.editingRoomId,preference:this.updatePreference});
        if (this.editingRoomId) this.$store.commit('setRoomAIVisibility', { roomId: this.editingRoomId, preference: this.aiPreference });
        if (!savePreferences(this.$store.getters.userId, this.toolDraft)) {
          showSnackbar(this.$store, this.$t('displayTools.temporary'), 'alert');
        }
        this.$emit('success', this.getCommittedSettingSnapshot());
        this.visible = false;
      } finally {
        this.sending = false;
      }
    },

    clearValue() {
      this.initialSnapshot = null;
      this.discardConfirmVisible = false;
      this.closeAfterDiscard = false;
      this.speechSpeed = null;
      this.displayName = null;
      this.displayDate = null;
      this.displayTag = null;
      this.displaySupplement = null;
      this.displayAlternativeText = true;
      this.displayActionButton = null;
      this.enableTextAnimation = null;
      this.animationSpeed = 'normal';
      this.displayUserKickButton = true;
    },

    closedDialog(payload) {
      this.clearValue();
      this.$emit('close', payload);
    },
  },
};
</script>

<style scoped>
@media screen and (max-width: 896px) {
  :global(.timeline-setting-dialog) {
    --ui-dialog-width: 600px;
  }
}
:global(.timeline-setting-dialog .ui-dialog__actions) {
  border-top: 1px solid #ddd;
}
:global(.timeline-setting-dialog .ui-dialog__content) { padding: 14px; }
.timeline-options { font-size: 14px; line-height: 1.4; overflow-wrap: anywhere; }
.timeline-options h3 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin: 0 0 10px; font-size: 16px; }
.timeline-options small { font-weight: 400; color: #526174; }
.setting-grid { margin-bottom: 12px; }
.manage { grid-column: 1 / -1; }
.speech-speed-group { border-top: 1px solid #d7dce4; }
.activity-link { padding: 13px 4px; cursor: pointer; font-weight: 500; }
.activity-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  background: transparent;
  border: 0;
  border-top: 1px solid #d7dce4;
  font: inherit;
  color: #303a9d;
}
.speech-speed-group, .animation-speed-group { display: flex; align-items: center; gap: 10px; padding: 8px 4px; }
.speech-speed-group label, .animation-speed-group label { padding: 0; font-size: inherit; max-width: 50%; }
.speech-speed-group input { flex: 1; min-width: 0; margin: 0; height: 32px; accent-color: #454ad6; }
.speech-speed-value { flex: 0 0 3ch; font-variant-numeric: tabular-nums; }
.animation-speed-group select { width: 10em; max-width: 55%; min-width: 0; margin: 0; }
</style>
<style scoped src="@/styles/setting-choices.css"></style>
