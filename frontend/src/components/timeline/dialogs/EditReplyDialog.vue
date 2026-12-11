<template>
  <div>
    <TimelineEditorDialog
      class="transparent-dialog"
      :visible="visible"
      title-id="edit_reply_dialog_title"
      :title-text="$t('返信')"
      :cancel-label="$t('キャンセル')"
      initial-focus="#reply_content"
      data-testid="dialog-edit-reply"
      :blocked="recording || sending || transcribing || mediaBusy"
      :sending="sending"
      :progress-amount="progressAmount"
      @cancel="onPressCancelButton"
      @opened="openedDialog"
      @closed="closedDialog"
    >
      <template #mobile-actions>
        <UiButton
          appearance="filled"
          tone="primary"
          icon-only
          :aria-label="$t('流す')"
          :disabled="submissionDisabled"
          data-testid="dialog-edit-reply-flow-submit"
          @click.stop="submitReply(true, 'top')"
        >
          <UiIcon name="arrow_back" />
        </UiButton>

        <UiButton
          v-if="!isGuestReactionOnly"
          appearance="filled"
          tone="primary"
          icon-only
          :aria-label="$t('返信')"
          :disabled="submissionDisabled"
          data-testid="dialog-edit-reply-submit"
          @click.stop="submitReply(false, 'top')"
        >
          <UiIcon class="reply-submit-icon" name="reply" />
        </UiButton>
      </template>

      <div class="post" v-if="post">
        <div class="user-icon">
          <UiAvatar v-if="isUserIconPresent(post)">
            <img :src="getUserDisplayImagePath(post.user)" alt="" />
          </UiAvatar>
          <UiAvatar v-else>
            <UiIcon name="person" :size="24" />
          </UiAvatar>
        </div>
        <div class="container">
          <div class="name" v-if="$store.getters.displayName">
            {{ $t('{name}の投稿', { name: getUsernameOrGuestname(post) }) }}
          </div>
          <div class="created" v-if="$store.getters.displayDate">
            {{ getLocalDateTime(post.created_at) }}
          </div>
          <div class="text"><TimelineText :content="post.content" /></div>
          <div class="translate" v-if="needsTranslation(post)">
            {{ getContent(post) }}
          </div>
          <div class="tags" v-if="$store.getters.displayTag">
            <template v-for="(tagId, index) in post.room_tags" :key="index">
              <span v-if="isTagInRoomTags(tagId)"> #{{ getTagNameById(tagId) }} </span>
            </template>
          </div>
          <div class="image" v-if="post.image_name">
            <TimelineImage
              :alt="post.image_caption ? post.image_caption : $t('投稿された画像')"

              :src="constructImagePath(post)"
              :preview-src="constructImagePreviewPath(post)"
            />
          </div>
          <div class="audio" v-if="post.audio_name">
            <template v-if="post.audio_description">
              <figure>
                <audio
                  :src="'/media/' + post.floor + '/' + post.room + '/' + post.audio_name"
                  :aria-label="post.audio_title || null"
                  controls
                ></audio>
                <figcaption dir="auto">{{ post.audio_description }}</figcaption>
              </figure>
            </template>
            <template v-else>
              <audio
                :src="'/media/' + post.floor + '/' + post.room + '/' + post.audio_name"
                :aria-label="post.audio_title || null"
                controls
              ></audio>
            </template>
          </div>
          <div class="video" v-if="post.video_name !== null" :class="videoThumbClass(post)">
            <img
              aria-hidden="true"
              :src="'/media/' + post.floor + '/' + post.room + '/' + post.video_thumbnail_name"
              alt=""
              loading="lazy"
              @load="onVideoThumbLoad($event, post)"
            />
            <UiIcon class="play-icon" name="play_arrow" :size="48" />
          </div>
        </div>
      </div>
      <div class="edit-input-field">
        <UiField
          class="timeline-comment-field"
          :class="{ 'guest-reaction-only-field': isGuestReactionOnly }"
          control-id="reply_content"
          :label="$t('コメント')"
          counter
          :invalid="v$.content.$dirty && v$.content.$invalid"
          :error="v$.content.$dirty && v$.content.maxLength.$invalid ? $t('コメントは400文字までです') : ''"
        >
          <template #default="{ controlAttrs }">
            <textarea
              dir="auto"
              v-bind="controlAttrs"
              ref="replyContentRef"
              maxlength="400"
              rows="4"
              v-model.trim="content"
              :disabled="sending || isGuestReactionOnly || recording || transcribing"
              aria-required="false"
              :aria-label="isGuestReactionOnly ? $t('コメント') : undefined"
              :class="{ 'guest-reaction-textarea': isGuestReactionOnly }"
              @click="updateContentSelection"
              @mouseup="updateContentSelection"
              @keyup="inputFieldKeyUp"
              @blur="onContentBlur"
            ></textarea>
            <WaveformRecord
              ref="recorder"
              v-show="waveformVisible"
              class="wave-overlay"
              @blobReady="handleBlob"
              @deviceReady="handleDeviceReady"
              @deviceError="handleDeviceError"
            />
            <MobileComposerTools v-if="showMediaInput" class="composer-comment-tools"
              :sending="sending || mediaBusy" :recording="recording" :transcribing="transcribing" :locked="isGuest"
              @choose="chooseComposerMedia" @record="toggleRecording" />
          </template>
        </UiField>
        <SourceLanguageField v-if="!isGuestReactionOnly" v-model="sourceLanguage" control-id="reply_source_language" :disabled="sending || recording || transcribing" />
        <div v-if="showMediaInput" class="composer-attachment-preview">
          <media-input
              ref="composerMedia"
              @source-busy-change="mediaSourceBusy = $event"
              hideChoices
              class="composer-body-media"
              id-prefix="timeline-reply-media"
              :locked="isGuest"
              @guest-attempt="onGuestMediaAttempt"
              :image-data="imageData"
              :image-preparing="imagePreparing"
              :image-caption="imageCaption"
              :video-description="videoDescription"
              :video-description-error="v$.videoDescription.maxLength.$invalid"
              @video-description-change="(val) => (videoDescription = val)"
              :image-caption-error="v$.imageCaption.maxLength.$invalid"
              :video-data="videoData"
              :video-name="videoName"
              :video-size="videoSize"
              :video-duration="videoDuration"
              :max-video-size="maxVideoSize"
              :max-video-duration="maxVideoDuration"
              :video-subtitle-data="videoSubtitleData"
              :video-subtitle-original-name="videoSubtitleOriginalName"
              :video-subtitle-error="videoSubtitleFileSizeError"
              :audio-data="audioData"
              :audio-name="audioName"
              :audio-title="audioTitle"
              :audio-title-error="v$.audioTitle.maxLength.$invalid"
              :audio-description="audioDescription"
              :audio-description-error="v$.audioDescription.maxLength.$invalid"
              :audio-size="audioSize"
              :audio-duration="audioDuration"
              :max-audio-size="maxAudioSize"
              :max-audio-duration="maxAudioDuration"
              :current-locale="$i18n.locale"
              :allowed-image-types="allowedImageTypes"
              :allowed-video-types="allowedVideoTypes"
              :allowed-audio-types="allowedAudioTypes"
              :sending="sending"
              :recording="recording"
              @image-change="handleImageChange"
              @video-change="handleVideoChange"
              @audio-change="handleAudioChange"
              @remove-media="handleRemoveMedia"
              @video-subtitle-change="handleVideoSubtitleChange"
              @image-caption-change="(val) => (imageCaption = val)"
              @audio-title-change="(val) => (audioTitle = val)"
              @audio-description-change="(val) => (audioDescription = val)"
              @video-duration-change="videoDuration = $event"
              @audio-duration-change="audioDuration = $event"
            />
        </div>
      </div>
      <div class="edit-input-field">
        <fieldset :class="['acc-fieldset', { 'is-collapsed': !isAccordionOpen('reaction') }]">
          <legend class="acc-legend">
            <UiButton
              class="acc-legend-toggle"
              density="dense"
              icon-only
              :aria-label="$t('絵文字') + ' ' + (isAccordionOpen('reaction') ? $t('閉じる') : $t('開く'))"
              :aria-expanded="isAccordionOpen('reaction') ? 'true' : 'false'"
              :aria-controls="accIds.reaction"
              :disabled="sending || recording"
              :title="isAccordionOpen('reaction') ? $t('閉じる') : $t('開く')"
              @click.stop="toggleAccordion('reaction')"
            >
              <UiIcon :name="isAccordionOpen('reaction') ? 'expand_less' : 'expand_more'" />
            </UiButton>
            <button
              type="button"
              class="acc-legend-title acc-legend-title-button"
              :aria-expanded="isAccordionOpen('reaction') ? 'true' : 'false'"
              :aria-controls="accIds.reaction"
              :disabled="sending || recording"
              data-testid="dialog-edit-reply-reaction-title-toggle"
              @click="toggleAccordion('reaction')"
            >
              {{ $t('絵文字') }}
            </button>
          </legend>

          <div class="acc-panel" :id="accIds.reaction" v-show="isAccordionOpen('reaction')">
            <div class="reaction-group">
              <UiButton
                v-for="reaction in reactionTypes"
                :key="reaction.type"
                density="dense"
                icon-only
                :aria-label="$t('絵文字') + ': ' + (reaction.label || $t(reaction.type))"
                :disabled="sending || recording"
                @click="insertReaction(reaction.emoji)"
              >
                {{ reaction.emoji }}
              </UiButton>
              <!-- 「ゲストはリアクションのみ」の場合も、選択内容をクリアできるようにする。 -->
              <UiButton
                v-if="isGuestReactionOnly"
                class="reaction-clear-button"
                appearance="filled"
                tone="neutral"
                density="dense"
                :disabled="sending || recording"
                @click="clearContent"
              >
                {{ $t('クリア') }}
              </UiButton>
            </div>
          </div>
        </fieldset>
      </div>
      <div class="edit-input-field" v-if="!isGuestReactionOnly && hasQuickTextGroups">
        <div class="quicktext-accordion">
          <fieldset
            v-for="(g, quickTextIndex) in sortedQuickTextGroups"
            :key="'qt_group_' + g._id"
            :class="['acc-fieldset', { 'is-collapsed': !isQuickTextOpen(g._id) }]"
          >
            <legend class="acc-legend">
              <UiButton
                class="acc-legend-toggle"
                density="dense"
                icon-only
                :aria-label="quickTextToggleLabel(g, quickTextIndex)"
                :aria-expanded="isQuickTextOpen(g._id) ? 'true' : 'false'"
                :aria-controls="qtPanelId(g._id)"
                :disabled="sending || recording"
                :title="isQuickTextOpen(g._id) ? $t('閉じる') : $t('開く')"
                @click.stop="toggleQuickText(g._id)"
              >
                <UiIcon :name="isQuickTextOpen(g._id) ? 'expand_less' : 'expand_more'" />
              </UiButton>
              <button
                type="button"
                class="acc-legend-title acc-legend-title-button"
                :aria-expanded="isQuickTextOpen(g._id) ? 'true' : 'false'"
                :aria-controls="qtPanelId(g._id)"
                :disabled="sending || recording"
                :data-testid="'dialog-edit-reply-quicktext-title-toggle-' + g._id"
                @click="toggleQuickText(g._id)"
              >
                {{ groupTitle(g) }}
              </button>
            </legend>

            <div class="acc-panel" :id="qtPanelId(g._id)" v-show="isQuickTextOpen(g._id)">
              <div class="template-button-area">
                <button
                  v-for="it in itemsFor(g._id)"
                  :key="'qt_item_' + it._id"
                  class="template-button"
                  @click="selectQuickTextItem(it)"
                  :disabled="sending || recording"
                >
                  {{ itemLabel(it) }}
                </button>
              </div>
            </div>
          </fieldset>
        </div>
      </div>
      <div class="edit-input-field" v-if="!isGuestReactionOnly">
        <fieldset :class="['acc-fieldset', { 'is-collapsed': !isAccordionOpen('tags') }]">
          <legend class="acc-legend">
            <UiButton
              class="acc-legend-toggle"
              density="dense"
              icon-only
              :aria-label="$t('タグ') + ' ' + (isAccordionOpen('tags') ? $t('閉じる') : $t('開く'))"
              :aria-expanded="isAccordionOpen('tags') ? 'true' : 'false'"
              :aria-controls="accIds.tags"
              :disabled="sending || recording"
              :title="isAccordionOpen('tags') ? $t('閉じる') : $t('開く')"
              @click.stop="toggleAccordion('tags')"
            >
              <UiIcon :name="isAccordionOpen('tags') ? 'expand_less' : 'expand_more'" />
            </UiButton>
            <button
              type="button"
              class="acc-legend-title acc-legend-title-button"
              :aria-expanded="isAccordionOpen('tags') ? 'true' : 'false'"
              :aria-controls="accIds.tags"
              :disabled="sending || recording"
              data-testid="dialog-edit-reply-tags-title-toggle"
              @click="toggleAccordion('tags')"
            >
              {{ $t('タグ') }}
            </button>
          </legend>
          <div class="acc-panel" :id="accIds.tags" v-show="isAccordionOpen('tags')">
            <tag-selector
              v-model="roomTagsSelected"
              :showSource="true" :source="tagSource" :columnTags="columnTagIds"
              @source-change="tagSource = $event"
              :tags="selectableRoomTags"
              :locale="$i18n.locale"
              :originalTags="post ? post.room_tags : []"
              :previousTags="$store.getters.tagList"
              :copiedTags="$store.getters.tagClipboardList"
              :sending="sending"
              :recording="recording"
            />
          </div>
        </fieldset>
      </div>


      <div class="edit-input-field" v-if="$store.getters.userIsLogin">
        <div class="checkbox-group">
          <input
            type="checkbox"
            id="input_notify_all"
            class="checkbox-input"
            v-model="notifyAll"
            :disabled="sending || recording"
          />
          <label for="input_notify_all" class="checkbox-label">
            {{ $t('全員へ通知する') }}
          </label>
        </div>
      </div>

      <template #input-actions>
        <MobileComposerTools v-if="showMediaInput"
          :sending="sending || mediaBusy" :recording="recording" :transcribing="transcribing" :locked="isGuest"
          @choose="chooseComposerMedia" @record="toggleRecording" />
      </template>

      <template #actions="{ position }">
        <UiButton
          class="composer-continuous"
          appearance="filled"
          tone="primary"
          :disabled="submissionDisabled"
          data-testid="dialog-edit-reply-flow-submit"
          @click.stop="submitReply(true, position)"
        >
          <UiIcon name="arrow_back" />
          {{ $t('流す') }}
        </UiButton>
        <UiButton
          v-if="!isGuestReactionOnly"

          appearance="filled"
          tone="primary"
          data-testid="dialog-edit-reply-submit"
          :disabled="submissionDisabled"
          @click.stop="submitReply(false, position)"
        >
          <UiIcon class="reply-submit-icon" name="reply" />
          {{ $t('返信') }}
        </UiButton>
      </template>
    </TimelineEditorDialog>

    <ConfirmDialog
      :dialogVisible="confirmVisible"
      :sending="sending"
      :title="$t('破棄')"
      :message="$t('編集中のコンテンツは失われます')"
      :confirm-label="$t('破棄')"
      :cancel-label="$t('キャンセル')"
      actions-adjacent
      @confirm="onPressDoneConfirmButton"
      @cancel="onPressCancelConfirmButton"
      @close="closedConfirm"
    />

    <LoginRequiredDialog
      :dialogVisible="loginConfirmVisible"
      :show-cancel="false"
      :title="$t('ログインが必要です')"
      :confirmLabel="$t('閉じる')"
      @closed="onLoginConfirmClosed"
      @confirm="onLoginConfirmOk"
    >
    </LoginRequiredDialog>
    <CameraCaptureDialog :open="cameraVisible" :initial-mode="cameraMode" @close="cameraVisible = false" @capture="onCameraCapture" />
  </div>
</template>

<script>
import SourceLanguageField from '@/components/timeline/SourceLanguageField.vue';
import TimelineImage from '@/components/timeline/TimelineImage.vue';
import { SUPPLEMENT_CONTENT_LIMIT } from '@/features/timeline/supplementLength';
import { editorSubmissionMixin } from '@/features/analytics/editorSubmission.js';
import { useId } from 'vue';
import chatApi from '@/api/chat';
import { buildPostCreate, buildPostPatch } from '@/api/postPayload';
import uploadApi from '@/api/upload';
import { appendApiErrorMessage } from '@/api/apiClient';
import { discardUnattachedTimelineMedia } from '@/features/timeline/mediaCleanup';
import { insertTextAtSelection } from '@/features/timeline/textInsertion';
import { prepareImageAttachment } from '@/features/timeline/imageAttachment';
import { useOptionsVuelidate } from '@/utils/validation';
import { maxLength } from '@vuelidate/validators';
import TranslationUtil from '@/utils/translationUtil';
import {
  startRecording as startRecordingUtil,
  stopRecording as stopRecordingUtil,
  handleDeviceReady as handleDeviceReadyUtil,
  handleDeviceError as handleDeviceErrorUtil,
  handleRecordingBlob,
  transcribeAudio as transcribeAudioUtil,
} from '@/utils/recording';
import {
  ALLOWED_IMAGE_TYPES,
  ALLOWED_VIDEO_TYPES,
  VIDEO_FILE_ACCEPT,
  MAX_VIDEO_SIZE_IN_BYTES,
  MAX_VIDEO_DURATION_IN_SECONDS,
  ALLOWED_AUDIO_TYPES,
  MAX_AUDIO_SIZE_IN_BYTES,
  MAX_AUDIO_DURATION_IN_SECONDS,
  isAllowedVideoFile,
  isAllowedAudioFile,
} from '@/constants/mediaConstants';
import TimelineUtil from '@/features/timeline/timelineUtil';
import DateUtil from '@/utils/dateUtil';
import { REACTION_TYPES } from '@/constants/reactionTypes';

import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import MediaInput from '@/components/timeline/inputs/MediaInput.vue';
import TimelineText from '@/components/timeline/TimelineText.vue';

import TagSelector from '@/components/timeline/inputs/TagSelector.vue';
import WaveformRecord from '@/components/timeline/inputs/WaveformRecord.vue';
import LoginRequiredDialog from '@/components/timeline/dialogs/LoginRequiredDialog.vue';
import TimelineEditorDialog from '@/components/timeline/dialogs/TimelineEditorDialog.vue';
import { showSnackbar } from '@/utils/snackbar';
import { handleAuthError as handleAuthErrorUtil } from '@/utils/authError';
import userDisplayMethods from '@/features/profile/userDisplayMethods';
import UiAvatar from '@/components/ui/UiAvatar.vue';
import CameraCaptureDialog from '@/components/timeline/inputs/CameraCaptureDialog.vue';
import MobileComposerTools from '@/components/timeline/inputs/MobileComposerTools.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiField from '@/components/ui/UiField.vue';
import UiIcon from '@/components/ui/UiIcon.vue';

export default {
  mixins: [editorSubmissionMixin],
  emits: ['close', 'content-saved', 'quick-text-inserted'],
  name: 'EditReplyDialog',
  setup() {
    const accordionId = useId();
    return {
      v$: useOptionsVuelidate(),
      accIds: {
        reaction: `edit-reply-${accordionId}-reaction`,
        tags: `edit-reply-${accordionId}-tags`,
        media: `edit-reply-${accordionId}-media`,
      },
    };
  },
  components: {
    SourceLanguageField,
    TimelineImage,
    MobileComposerTools,
    CameraCaptureDialog,
    ConfirmDialog,
    MediaInput,
    TagSelector,
    TimelineText,
    LoginRequiredDialog,
    TimelineEditorDialog,
    UiAvatar,
    UiButton,
    UiField,
    UiIcon,
    WaveformRecord,
  },
  props: {
    dialogVisible: Boolean,
    roomTags: Array,
    columnTagIds: { type: Array, default: () => [] },
    postValue: Object,
    replyValue: Object,
    targetLangs: Array,
    isGuestReactionOnly: Boolean,
    roomQuickTextGroups: { type: Array, default: () => [] },
    roomQuickTextItemsByGroup: { type: Object, default: () => ({}) },
  },
  validations: {
    content: {
      maxLength: maxLength(400),
    },
    videoDescription: { maxLength: maxLength(SUPPLEMENT_CONTENT_LIMIT) },
    imageCaption: {
      maxLength: maxLength(SUPPLEMENT_CONTENT_LIMIT),
    },
    audioTitle: {
      maxLength: maxLength(200),
    },
    audioDescription: {
      maxLength: maxLength(SUPPLEMENT_CONTENT_LIMIT),
    },
  },
  watch: {
    dialogVisible() {
      this.visible = this.dialogVisible;
    },
  },
  computed: {
    mediaBusy() { return this.mediaSourceBusy || this.imagePreparing; },
    submissionDisabled() {
      const hasContent = !!(String(this.content || '').trim() || this.imageFile || this.imageName || this.videoFile || this.videoName || this.audioFile || this.audioName);
      const invalidMedia = (this.videoFile && (this.videoSize > this.maxVideoSize || this.videoDuration > this.maxVideoDuration)) || (this.audioFile && (this.audioSize > this.maxAudioSize || this.audioDuration > this.maxAudioDuration));
      return !!(this.sending || this.mediaBusy || this.recording || this.transcribing || !hasContent || this.v$?.$invalid || invalidMedia);
    },
    allowedImageTypes() {
      return ALLOWED_IMAGE_TYPES.join(',');
    },
    allowedVideoTypes() {
      return VIDEO_FILE_ACCEPT;
    },
    allowedAudioTypes() {
      return ALLOWED_AUDIO_TYPES.join(',');
    },
    maxAudioSize() {
      return MAX_AUDIO_SIZE_IN_BYTES;
    },
    maxAudioDuration() {
      return MAX_AUDIO_DURATION_IN_SECONDS;
    },
    maxVideoSize() {
      return MAX_VIDEO_SIZE_IN_BYTES;
    },
    maxVideoDuration() {
      return MAX_VIDEO_DURATION_IN_SECONDS;
    },
    reactionTypes() {
      return this.$store.getters.roomEmojiChoices || REACTION_TYPES;
    },
    showMediaInput() {
      return true;
    },
    isGuest() {
      return !this.$store.getters.userIsLogin;
    },
    selectableRoomTags() {
      return Array.isArray(this.roomTags) ? this.roomTags : [];
    },
    submittableRoomTagIds() {
      return Array.isArray(this.roomTagsSelected) ? this.roomTagsSelected : [];
    },

    lang() {
      return (this.$i18n && this.$i18n.locale) || 'ja';
    },
    sortedQuickTextGroups() {
      const arr = Array.isArray(this.roomQuickTextGroups) ? this.roomQuickTextGroups.filter(g => !g.is_emoji) : [];
      return arr.sort((a, b) => (a.order || 0) - (b.order || 0));
    },
    hasQuickTextGroups() {
      return this.sortedQuickTextGroups.length > 0;
    },
  },
  data() {
    return {
      thumbOrientation: {}, // 投稿IDごとのサムネイルの向き（portraitは縦長、landscapeは横長）

      post: null,
      postId: null,
      replyId: null,
      content: null,
      sourceLanguage: null,
      contentSelectionStart: null,
      contentSelectionEnd: null,
      roomTagsSelected: [],
      tagSource: null,
      animation: null,
      keyup: [],
      mutationBaseline: null,

      imageName: null,
      imageData: null,
      imageFile: null,
      imageThumbnailName: null,
      videoName: null,
      videoData: null,
      videoFile: null,
      videoSize: null,
      videoDuration: null,
      videoThumbnailName: null,
      audioName: null,
      audioData: null,
      audioFile: null,
      audioSize: null,
      audioDuration: null,

      imageCaption: null,
      videoDescription: null,
      videoSubtitleOriginalName: null,
      videoSubtitleName: null,
      videoSubtitleFile: null,
      videoSubtitleData: null,
      videoSubtitleFileSizeError: false,
      audioTitle: null,
      audioDescription: null,

      recording: false,
      transcribing: false,
      micReady: false,
      waveformVisible: false,
      recordingTimeoutId: null,

      notifyAll: false,

      visible: this.dialogVisible,
      confirmVisible: false,

      loginConfirmVisible: false,

      accordion: { reaction: true, tags: true, media: true },
      quickTextExpanded: Object.create(null), // グループIDごとの開閉状態（trueで開く）

      cameraVisible: false,
      cameraMode: 'photo',
      sending: false,
      mediaSourceBusy: false,
      imagePreparing: false,
      imageGeneration: 0,
      progressAmount: 0,
    };
  },
  methods: {
    onCameraCapture({ file, kind }) {
      this.cameraVisible = false;
      if (kind === 'image') this.handleImageChange(file);
      else this.handleVideoChange(file);
    },
    chooseComposerMedia(kind) {
      if (this.sending || this.mediaBusy || this.recording || this.transcribing) return;
      if (kind === 'file') this.$refs.composerMedia?.openAttachment();
    },
    ...userDisplayMethods,
    onVideoThumbLoad(e, item) {
      const img = e.target;
      const isPortrait = img.naturalHeight > img.naturalWidth;
      this.thumbOrientation[item._id] = isPortrait ? 'portrait' : 'landscape';
    },
    videoThumbClass(item) {
      const o = this.thumbOrientation[item._id];
      return {
        'is-portrait': o === 'portrait',
        'is-landscape': o === 'landscape' || !o, // サムネイルの向きを取得するまでは横長として表示する。
      };
    },

    openAndFocus() {
      this.visible = true;
    },
    openedDialog() {
      this.sourceLanguage = this.replyValue?.lang || this.$i18n.locale;
      this.mutationBaseline = this.replyValue ? JSON.parse(JSON.stringify(this.replyValue)) : null;
      document.addEventListener('keydown', this.handleEditorShortcut);

      this.post = this.postValue;
      this.postId = this.postValue._id;

      if (this.replyValue !== null) {
        this.replyId = this.replyValue._id;
        this.content = this.replyValue.content;
        this.roomTagsSelected = [...(this.replyValue.room_tags || [])];
        // Saved reply tags are not the parent post or a previous-post preset.
        this.tagSource = null;
        this.animation = this.replyValue.animation;
        this.imageName = this.replyValue.image_name;
        this.imageThumbnailName = this.replyValue.image_thumbnail_name;
        this.videoName = this.replyValue.video_name;
        this.videoThumbnailName = this.replyValue.video_thumbnail_name;
        this.audioName = this.replyValue.audio_name;

        this.imageCaption = this.replyValue.image_caption;
        this.videoDescription = this.replyValue.video_description ?? null;
        this.videoSubtitleOriginalName = this.replyValue.video_subtitle_originalname;
        this.videoSubtitleName = this.replyValue.video_subtitle_name;
        this.audioTitle = this.replyValue.audio_title;
        this.audioDescription = this.replyValue.audio_description;

        if (this.imageName) {
          this.imageData =
            '/media/' + this.$store.getters.floorId + '/' + this.$store.getters.roomId + '/' + this.imageName;
        }
        if (this.videoName) {
          this.videoData =
            '/media/' + this.$store.getters.floorId + '/' + this.$store.getters.roomId + '/' + this.videoName;
        }
        if (this.audioName) {
          this.audioData =
            '/media/' + this.$store.getters.floorId + '/' + this.$store.getters.roomId + '/' + this.audioName;
        }
        if (this.videoSubtitleName) {
          this.videoSubtitleData =
            '/media/' + this.$store.getters.floorId + '/' + this.$store.getters.roomId + '/' + this.videoSubtitleName;
        }
      } else {
        // 新規返信では、以前の投稿や返信のタグを自動で引き継がない。
        this.roomTagsSelected = [];
        this.tagSource = 'clear';
      }

      // 初期フォーカスは共通ダイアログに任せ、入力状態の設定ではフォーカスを動かさない。
    },

    handleEditorShortcut(keyboardEvent) {
      if (this.cameraVisible || this.sending || this.mediaBusy || this.recording || this.transcribing) return;
      if (
        (keyboardEvent.ctrlKey || keyboardEvent.metaKey) &&
        (keyboardEvent.key === 'Enter' || keyboardEvent.keyCode === 13)
      ) {
        keyboardEvent.preventDefault();
        this.submitReply(this.isGuestReactionOnly);
      }
    },

    // 録音と文字起こし
    async toggleRecording() {
      if (this.mediaBusy || this.sending) return;
      if (this.isGuest) {
        this.onGuestMediaAttempt();
        return;
      }
      if (this.recording) {
        await this.stopRecording();
      } else {
        await this.startRecording();
      }
    },

    async startRecording() {
      return startRecordingUtil(this, {
        onStartError: () => this.setSnackbar(this.$t('録音を開始できませんでした'), 'alert'),
        onStopError: () => this.setSnackbar(this.$t('録音停止に失敗しました'), 'alert'),
      });
    },

    async stopRecording() {
      return stopRecordingUtil(this, {
        onStopError: () => this.setSnackbar(this.$t('録音停止に失敗しました'), 'alert'),
      });
    },

    async handleDeviceReady() {
      handleDeviceReadyUtil(this);
    },

    async handleDeviceError() {
      handleDeviceErrorUtil(this, {
        onError: () => this.setSnackbar(this.$t('マイクへのアクセスが拒否されました'), 'alert'),
      });
    },

    async handleBlob({ blob, duration }) {
      if (blob) this.removeMedia();
      handleRecordingBlob(this, {
        blob,
        duration,
      });
    },

    async transcribeAudio(file) {
      return transcribeAudioUtil(this, {
        file,
        transcribeApi: chatApi.transcribeAudio,
        onText: (text) => {
          this.content = this.content ? this.content + '\n' + text : text;
        },
        onError: () => this.setSnackbar(this.$t('音声のテキスト化に失敗しました'), 'alert'),
      });
    },

    getContentTextarea() {
      return this.$refs.replyContentRef || null;
    },

    updateContentSelection(event) {
      const target = event && event.target ? event.target : null;
      if (target && typeof target.selectionStart === 'number' && typeof target.selectionEnd === 'number') {
        this.contentSelectionStart = target.selectionStart;
        this.contentSelectionEnd = target.selectionEnd;
        return;
      }

      const textarea = this.getContentTextarea();
      if (!textarea || typeof textarea.selectionStart !== 'number' || typeof textarea.selectionEnd !== 'number') return;
      this.contentSelectionStart = textarea.selectionStart;
      this.contentSelectionEnd = textarea.selectionEnd;
    },

    getContentSelection(textarea) {
      if (typeof this.contentSelectionStart === 'number' && typeof this.contentSelectionEnd === 'number') {
        return { start: this.contentSelectionStart, end: this.contentSelectionEnd };
      }
      if (!textarea || typeof textarea.selectionStart !== 'number' || typeof textarea.selectionEnd !== 'number') {
        return null;
      }
      return { start: textarea.selectionStart, end: textarea.selectionEnd };
    },

    insertContentAtSelection(text) {
      const textarea = this.getContentTextarea();
      const selection = this.getContentSelection(textarea);
      const insertion = insertTextAtSelection({
        value: this.content,
        insertText: text,
        selection,
      });
      this.content = insertion.value;
      if (!insertion.usedSelection) return;

      const nextSelection = insertion.selection;
      this.contentSelectionStart = nextSelection.start;
      this.contentSelectionEnd = nextSelection.end;
      this.$nextTick(() => {
        const latestTextarea = this.getContentTextarea();
        if (!latestTextarea) return;
        if (typeof latestTextarea.focus === 'function') latestTextarea.focus();
        if (typeof latestTextarea.setSelectionRange === 'function') {
          latestTextarea.setSelectionRange(nextSelection.start, nextSelection.end);
        }
      });
    },

    insertReaction(emoji) {
      this.insertContentAtSelection(emoji);
    },

    clearContent() {
      this.content = '';
    },

    isUserIconPresent(post) {
      return this.hasUserDisplayImage(post?.user);
    },

    getUsernameOrGuestname(post) {
      return this.resolveActorDisplayName(post);
    },

    getLocalDateTime(date) {
      return DateUtil.getLocalDate(date, this.$i18n.locale, 'dateTime');
    },

    constructImagePath(data) {
      // サムネイルがない画像では元画像を表示する。
      return TimelineUtil.constructImagePath(data.floor, data.room, data);
    },
    constructImagePreviewPath(data) {
      // サムネイルがない画像では元画像を表示する。
      return TimelineUtil.constructImagePreviewPath(data.floor, data.room, data);
    },

    needsTranslation(data) {
      return TranslationUtil.needsTranslation(data, this.$i18n.locale);
    },

    getContent(data) {
      return TranslationUtil.getContent(data, this.$i18n.locale);
    },

    isTagInRoomTags(tagId) {
      return TimelineUtil.isTagInRoomTags(this.roomTags, tagId);
    },

    getTagNameById(tagId) {
      const tag = this.roomTags.find((tag) => tag._id === tagId);
      return TranslationUtil.getTagName(tag, this.$i18n.locale);
    },

    async handleImageChange(file, { preserveCaption = false } = {}) {
      if (!file) return;
      const generation = ++this.imageGeneration;
      this.imagePreparing = true;
      try {
        const image = await prepareImageAttachment(file);
        if (generation !== this.imageGeneration) return;
        const caption = this.imageCaption;
        const url = window.URL.createObjectURL(image);
        this.removeMedia();
        this.imageFile = image;
        this.imageData = url;
        if (preserveCaption) this.imageCaption = caption;
      } catch (_error) {
        if (generation === this.imageGeneration) this.setSnackbar(this.$t('ファイルのアップロードに失敗しました'), 'alert');
      } finally {
        if (generation === this.imageGeneration) this.imagePreparing = false;
      }
    },

    handleVideoChange(file) {
      if (!file) return;
      if (!isAllowedVideoFile(file)) {
        this.setSnackbar(`${this.$t('対象ファイルではありません')} ${ALLOWED_VIDEO_TYPES.join(',')}`, 'alert');
        return;
      }
      this.removeMedia();
      this.videoData = window.URL.createObjectURL(file);
      this.videoFile = file;
      this.videoSize = file.size;
    },
    handleVideoSubtitleChange(file) {
      if (!file) {
        this.videoSubtitleFileSizeError = true;
        this.videoSubtitleFile = null;
        this.videoSubtitleOriginalName = null;
        this.videoSubtitleData = null;
        return;
      }
      this.videoSubtitleFileSizeError = false;
      this.videoSubtitleFile = file;
      this.videoSubtitleData = URL.createObjectURL(file);
      const originalName = file.name;
      this.videoSubtitleOriginalName = originalName.length > 20 ? originalName.substr(0, 20) : originalName;
    },
    handleAudioChange(file) {
      if (!file) return;
      if (!isAllowedAudioFile(file)) {
        this.setSnackbar(`${this.$t('対象ファイルではありません')} ${ALLOWED_AUDIO_TYPES.join(',')}`, 'alert');
        return;
      }
      this.removeMedia();
      this.audioData = window.URL.createObjectURL(file);
      this.audioFile = file;
      this.audioSize = file.size;
    },
    handleRemoveMedia(type) {
      if (type === 'image') {
        if (typeof this.imageData === 'string' && this.imageData.startsWith('blob:')) {
          window.URL.revokeObjectURL(this.imageData);
        }
        this.imageData = null;
        this.imageFile = null;
        this.imageName = null;
        this.imageThumbnailName = null;
        this.imageCaption = null;
      this.videoDescription = null;
      } else if (type === 'video') {
        if (typeof this.videoData === 'string' && this.videoData.startsWith('blob:')) {
          window.URL.revokeObjectURL(this.videoData);
        }
        this.videoData = null;
        this.videoFile = null;
        this.videoName = null;
        this.videoThumbnailName = null;
        this.videoSize = null;
        this.videoDuration = null;
        this.videoSubtitleOriginalName = null;
        this.videoSubtitleName = null;
        this.videoSubtitleFile = null;
        this.videoSubtitleData = null;
      } else if (type === 'audio') {
        if (typeof this.audioData === 'string' && this.audioData.startsWith('blob:')) {
          window.URL.revokeObjectURL(this.audioData);
        }
        this.audioData = null;
        this.audioFile = null;
        this.audioName = null;
        this.audioSize = null;
        this.audioDuration = null;
        this.audioTitle = null;
        this.audioDescription = null;
      }
    },

    isAccordionOpen(key) {
      return !!this.accordion[key];
    },
    toggleAccordion(key) {
      this.accordion[key] = !this.isAccordionOpen(key);
    },
    groupTitle(g) {
      if (!g) return '';
      if (g.lang === this.lang) return g.title || '';
      const tr = Array.isArray(g.translations) ? g.translations.find((t) => t.lang === this.lang) : null;
      return (tr && tr.content) || g.title || '';
    },
    quickTextToggleLabel(g, index) {
      const action = this.isQuickTextOpen(g._id) ? this.$t('閉じる') : this.$t('開く');
      return `${this.groupTitle(g)} ${index + 1} ${action}`;
    },
    itemsFor(groupId) {
      const list = this.roomQuickTextItemsByGroup && this.roomQuickTextItemsByGroup[groupId];
      return Array.isArray(list) ? [...list].sort((a, b) => (a.order || 0) - (b.order || 0)) : [];
    },
    itemLabel(it) {
      if (!it) return '';
      if (it.lang === this.lang) return it.label || '';
      const tr = Array.isArray(it.translations) ? it.translations.find((t) => t.lang === this.lang) : null;
      return (tr && tr.content) || it.label || '';
    },
    qtPanelId(groupId) {
      return 'acc-qt-panel-reply-' + String(groupId);
    },
    isQuickTextOpen(groupId) {
      const v = this.quickTextExpanded[groupId];
      return typeof v === 'boolean' ? v : true; // 開閉状態が未設定のグループは、開いた状態にする。
    },
    toggleQuickText(groupId) {
      this.quickTextExpanded[groupId] = !this.isQuickTextOpen(groupId);
    },
    selectQuickTextItem(item) {
      const label = this.itemLabel(item);
      if (!label) return;
      this.insertContentAtSelection(label);
      this.$emit('quick-text-inserted', {
        contentType: 'reply',
        quickTextId: item._id,
        quickTextLabel: item.label,
      });
    },
    inputFieldKeyUp(event) {
      this.keyup.push(event.key);
      this.updateContentSelection(event);
    },

    onContentBlur(event) {
      this.updateContentSelection(event);
      this.v$.content.$touch();
    },

    onPressCancelButton() {
      if (this.sending || this.mediaBusy || this.recording || this.transcribing) return;
      this.visible = false;
    },

    makeScaledProgress(start, end) {
      return (e) => {
        if (!e || !e.total) return;
        const pct = Math.floor((e.loaded * 100) / e.total);
        const scaled = Math.floor(start + (end - start) * (pct / 100));
        this.progressAmount = Math.max(0, Math.min(100, scaled));
      };
    },

    async submitReply(isFlow = false, position = 'shortcut') {
      if (this.mediaBusy || this.recording || this.transcribing || this.sending) return;

      this.sending = true;
      const attempt = this.editorSubmissionTracker.begin({ position, mode: isFlow ? 'flow' : 'single', content: 'reply', action: this.replyId === null ? 'create' : 'update' });
      let outcome = 'validation_error';

      this.progressAmount = 0;

      let success = false;
      let successPayload = null;
      let didUpload = false;

      try {
        this.v$.$touch();
        if (this.v$.$invalid) return;
        const hasSomething =
          (this.content && this.content.length > 0) ||
          !!this.imageFile ||
          !!this.imageName ||
          !!this.videoFile ||
          !!this.videoName ||
          !!this.audioFile ||
          !!this.audioName;
        if (!hasSomething) {
          this.setSnackbar(this.$t('返信する内容がありません'), 'alert');
          return;
        }
        if (!this.validateMedia()) return;
        outcome = 'request_error';
        const actionType = this.replyId === null ? 'create' : 'update';
        const mediaType = this.imageFile ? 'image' : this.videoFile ? 'video' : this.audioFile ? 'audio' : null;
        const previousTagIds = Array.isArray(this.replyValue?.room_tags) ? [...this.replyValue.room_tags] : [];
        this.animation = isFlow ? 'move-and-erase' : null;

        const p = (s, e) => this.makeScaledProgress(s, e);

        let response;
        if (this.$store.getters.userId) {
          if (this.imageFile) {
            await this.imageUpload(p(0, 80));
            didUpload = true;
          } else if (this.videoFile || this.videoSubtitleFile) {
            await this.videoUpload(p(0, 80));
            didUpload = true;
          } else if (this.audioFile) {
            await this.audioUpload(p(0, 80));
            didUpload = true;
          }
          response = await this.editReply(p(didUpload ? 80 : 0, 100));
        } else {
          response = await this.editGuestReply(p(0, 100));
        }
        successPayload = {
          contentType: 'reply',
          actionType,
          presentationAnimation: response?.data?.animation,
          mediaType,
          previousTagIds,
          nextTagIds: Array.isArray(response?.data?.room_tags) ? [...response.data.room_tags] : [],
        };
        success = true;
        outcome = 'success';
      } catch (e) {
        const status = e?.response?.status;
        if (didUpload && status >= 400 && status < 500) {
          await discardUnattachedTimelineMedia({
            roomId: this.$store.getters.roomId,
            media: this,
          });
        }
        const isAxiosError = !!(e && (e.isAxiosError || e.response || e.request));
        // 利用者へ通知済みの通信エラーは、クリックイベントへ再送出しない。
        if (!isAxiosError) {
          throw e;
        }
      } finally {
        this.editorSubmissionTracker.finish(attempt, outcome);
        this.sending = false;
        this.progressAmount = 0;
      }
      if (success) {
        this.$emit('content-saved', successPayload);
        this.clearValue();
        this.visible = false;
      }
    },

    editReply(onProgress) {
      if (this.content !== null && this.content.length === 0) {
        this.content = null;
      }

      let data = {
        room_id: this.$store.getters.roomId,
        post_id: this.postId,
        content: this.content,
        lang: this.sourceLanguage || this.$i18n.locale,
        room_tags: this.submittableRoomTagIds,
        animation: this.animation,
        image_name: this.imageName,
        image_thumbnail_name: this.imageThumbnailName,
        video_name: this.videoName,
        video_thumbnail_name: this.videoThumbnailName,
        audio_name: this.audioName,

        image_caption: this.imageCaption,
        video_description: this.videoDescription,
        video_subtitle_originalname: this.videoSubtitleOriginalName,
        video_subtitle_name: this.videoSubtitleName,
        audio_title: this.audioTitle,
        audio_description: this.audioDescription,

        notify_all: this.notifyAll,
      };

      const scope = { room_id: data.room_id, post_id: data.post_id };
      const payload = this.replyId === null ? buildPostCreate(data) : buildPostPatch(data, this.mutationBaseline || this.replyValue || {});
      if (this.notifyAll) payload.notify_all = true;
      const request =
        this.replyId === null
          ? chatApi.createReply({ ...scope, ...payload }, { onUploadProgress: onProgress })
          : chatApi.updateReply({ ...scope, _id: this.replyId, ...payload }, { onUploadProgress: onProgress });

      return request
        .then((res) => {
          return res;
        })
        .catch((e) => this.handleHttpError(e, '返信に失敗しました'));
    },

    editGuestReply(onProgress) {
      let data = {
        floor_id: this.$store.getters.floorId,
        floor_title: this.$store.getters.floorTitle,
        room_id: this.$store.getters.roomId,
        room_title: this.$store.getters.roomTitle,
        post_id: this.postId,
        guest_name: this.$store.getters.guestName,
        content: this.content,
        lang: this.sourceLanguage || this.$i18n.locale,
        room_tags: this.submittableRoomTagIds,
        animation: this.animation,
        keyup: this.keyup.join(','),
        target_langs: this.targetLangs,
      };

      return chatApi
        .createGuestReply(data, { withCredentials: true, onUploadProgress: onProgress })
        .then((res) => {
          return res;
        })
        .catch((e) => {
          return this.handleHttpError(e, '返信に失敗しました');
        });
    },

    validateMedia() {
      if (this.videoFile) {
        if (this.videoSize > MAX_VIDEO_SIZE_IN_BYTES) {
          this.setSnackbar(this.$t('メディアのファイルサイズが上限を超えています。'), 'alert');
          return false;
        }
        if (this.videoDuration > MAX_VIDEO_DURATION_IN_SECONDS) {
          this.setSnackbar(this.$t('メディアの再生時間が上限を超えています。'), 'alert');
          return false;
        }
      }
      if (this.audioFile) {
        if (this.audioSize > MAX_AUDIO_SIZE_IN_BYTES) {
          this.setSnackbar(this.$t('メディアのファイルサイズが上限を超えています。'), 'alert');
          return false;
        }
        if (this.audioDuration > MAX_AUDIO_DURATION_IN_SECONDS) {
          this.setSnackbar(this.$t('メディアの再生時間が上限を超えています。'), 'alert');
          return false;
        }
      }
      return true;
    },

    imageUpload(onProgress) {
      let formData = new FormData();
      formData.append('room_id', this.$store.getters.roomId);
      formData.append('image_file', this.imageFile, this.imageFile.type === 'image/png' ? 'image.png' : 'image.jpg');
      return uploadApi
        .uploadTimelineImage(formData, { onUploadProgress: onProgress })
        .then((res) => {
          if (typeof this.imageData === 'string' && this.imageData.startsWith('blob:')) {
            window.URL.revokeObjectURL(this.imageData);
          }
          this.imageData = null;
          this.imageFile = null;
          this.imageName = res.data.image_name;
          this.imageThumbnailName = res.data.image_thumbnail_name;
        })
        .catch((e) => this.handleHttpError(e, 'ファイルのアップロードに失敗しました'));
    },
    videoUpload(onProgress) {
      const formData = new FormData();
      formData.append('room_id', this.$store.getters.roomId);

      if (this.videoSubtitleFile) {
        formData.append('video_subtitle_file', this.videoSubtitleFile);
      }
      if (this.videoFile) {
        formData.append('video_file', this.videoFile);
      }
      return uploadApi
        .uploadTimelineVideo(formData, { onUploadProgress: onProgress })
        .then((res) => {
          if (typeof this.videoData === 'string' && this.videoData.startsWith('blob:')) {
            window.URL.revokeObjectURL(this.videoData);
          }
          this.videoData = null;

          if (typeof this.videoSubtitleData === 'string' && this.videoSubtitleData.startsWith('blob:')) {
            window.URL.revokeObjectURL(this.videoSubtitleData);
          }
          this.videoSubtitleData = null;

          if (this.videoFile) {
            this.videoName = res.data.video_name;
            this.videoThumbnailName = res.data.video_thumbnail_name;
          }
          if (this.videoSubtitleFile) {
            this.videoSubtitleName = res.data.video_subtitle_name;
          }

          // 再送時の重複アップロードを防ぐため、アップロード済みのファイルを解除する。
          this.videoFile = null;
          this.videoSize = null;
          this.videoDuration = null;
          this.videoSubtitleFile = null;
        })
        .catch((e) => this.handleHttpError(e, 'ファイルのアップロードに失敗しました'));
    },
    audioUpload(onProgress) {
      let formData = new FormData();
      formData.append('room_id', this.$store.getters.roomId);
      formData.append('audio_file', this.audioFile);
      return uploadApi
        .uploadTimelineAudio(formData, { onUploadProgress: onProgress })
        .then((res) => {
          if (typeof this.audioData === 'string' && this.audioData.startsWith('blob:')) {
            window.URL.revokeObjectURL(this.audioData);
          }
          this.audioData = null;
          this.audioFile = null;
          this.audioName = res.data.audio_name;
        })
        .catch((e) => this.handleHttpError(e, 'ファイルのアップロードに失敗しました'));
    },

    clearValue() {
      this.$refs?.composerMedia?.resetAttachment?.();
      this.mediaSourceBusy = false;
      this.imageGeneration++;
      this.imagePreparing = false;
      this.mutationBaseline = null;
      this.v$.$reset();

      this.postId = null;
      this.replyId = null;
      this.content = null;
      this.roomTagsSelected = [];
      this.animation = null;
      this.keyup = [];
      this.notifyAll = false;

      this.removeMedia();

      this.imageCaption = null;
      this.videoDescription = null;
      this.videoSubtitleOriginalName = null;
      this.videoSubtitleName = null;
      this.videoSubtitleFile = null;
      this.videoSubtitleData = null;
      this.audioTitle = null;
      this.audioDescription = null;
    },

    removeMedia() {
      if (typeof this.imageData === 'string' && this.imageData.startsWith('blob:')) {
        window.URL.revokeObjectURL(this.imageData);
      }
      this.imageData = null;
      this.imageFile = null;
      this.imageName = null;
      this.imageThumbnailName = null;
      this.imageCaption = null;
      this.videoDescription = null;

      if (typeof this.videoData === 'string' && this.videoData.startsWith('blob:')) {
        window.URL.revokeObjectURL(this.videoData);
      }
      this.videoData = null;
      this.videoFile = null;
      this.videoName = null;
      this.videoThumbnailName = null;
      this.videoSize = null;
      this.videoDuration = null;

      if (typeof this.videoSubtitleData === 'string' && this.videoSubtitleData.startsWith('blob:')) {
        window.URL.revokeObjectURL(this.videoSubtitleData);
      }
      this.videoSubtitleData = null;
      this.videoSubtitleOriginalName = null;
      this.videoSubtitleName = null;
      this.videoSubtitleFile = null;

      if (typeof this.audioData === 'string' && this.audioData.startsWith('blob:')) {
        window.URL.revokeObjectURL(this.audioData);
      }
      this.audioData = null;
      this.audioFile = null;
      this.audioName = null;
      this.audioSize = null;
      this.audioDuration = null;
      this.audioTitle = null;
      this.audioDescription = null;
    },

    closedDialog(payload) {
      // 送信・録音・文字起こし中は入力を初期化せず、キーリスナーの解除と非表示への切り替えだけを行う。
      if (this.sending || this.mediaBusy || this.recording || this.transcribing) {
        document.removeEventListener('keydown', this.handleEditorShortcut);
        this.visible = false;
        return;
      }

      const hasMedia =
        !!this.imageFile ||
        !!this.imageName ||
        !!this.videoFile ||
        !!this.videoName ||
        !!this.audioFile ||
        !!this.audioName ||
        !!this.videoSubtitleFile ||
        !!this.videoSubtitleName;

      if (this.replyId !== null) {
        document.removeEventListener('keydown', this.handleEditorShortcut);
        this.clearValue();
        this.$emit('close', payload);
        return;
      }

      // 入力や添付がある新規返信では、状態を初期化する前に破棄を確認する。
      const isEmpty = (!this.content || this.content.length === 0) && !hasMedia;
      if (!isEmpty) {
        document.removeEventListener('keydown', this.handleEditorShortcut);
        this.showConfirm();
        return;
      }

      document.removeEventListener('keydown', this.handleEditorShortcut);
      this.clearValue();
      this.$emit('close', payload);
    },

    showConfirm() {
      this.visible = false;
      this.confirmVisible = true;
    },
    onPressCancelConfirmButton() {
      this.visible = true;
      this.confirmVisible = false;
    },
    onPressDoneConfirmButton() {
      document.removeEventListener('keydown', this.handleEditorShortcut);
      this.confirmVisible = false;
    },
    closedConfirm() {
      if (!this.visible) {
        this.clearValue();
        this.$emit('close');
      }
    },

    onGuestMediaAttempt() {
      // 確認ダイアログの操作と競合しないよう、親のキーリスナーを一時解除する。
      document.removeEventListener('keydown', this.handleEditorShortcut);

      this.loginConfirmVisible = true;
    },
    onLoginConfirmClosed(payload = {}) {
      // 確認ダイアログを閉じたら、親のフォーカスとキーリスナーを復元する。
      if (this.visible) {
        document.addEventListener('keydown', this.handleEditorShortcut);
        if (payload.focusRestored === false) {
          this.$nextTick(() => {
            if (this.$refs.replyContentRef && typeof this.$refs.replyContentRef.focus === 'function') {
              this.$refs.replyContentRef.focus();
            }
          });
        }
      }
    },
    onLoginConfirmOk() {
      this.loginConfirmVisible = false;
    },

    handleHttpError(e, defaultMsgKey = '返信に失敗しました') {
      const message = appendApiErrorMessage(this.$t(defaultMsgKey), e, { translate: this.$t });
      this.setSnackbar(message, 'alert');
      if (e?.response?.status === 401) {
        document.removeEventListener('keydown', this.handleEditorShortcut);
      }
      handleAuthErrorUtil(e, { store: this.$store, router: this.$router });
      throw e;
    },

    setSnackbar(message, role = 'status') {
      showSnackbar(this.$store, message, role);
    },
  },
  beforeUnmount() {
    this.imageGeneration++;
    document.removeEventListener('keydown', this.handleEditorShortcut);
  },
};
</script>

<style scoped>
.composer-comment-tools { position: absolute; bottom: 4px; inset-inline-end: 4px; z-index: 3; }
.timeline-comment-field :deep(textarea) { padding-bottom: 52px; }
.composer-attachment-preview { margin-top: 4px; }

.reply-submit-icon {
  transform: scaleX(-1);
}

/* ゲストへの案内を表示できるよう、無効な見た目でもクリックを受け付ける。 */
.record-button.guest-locked {
  opacity: 0.5;
  cursor: not-allowed;
  background: #f5f5f5;
  border-color: #ddd;
  filter: grayscale(100%);
}

.reaction-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}
.reaction-clear-button {
  margin-inline-start: auto !important;
}
.guest-reaction-textarea {
  background-color: #999 !important;
  border: 1px solid #ddd !important;
}
.guest-reaction-only-field :deep(.ui-field__label){
  display: none;
}
.media-button {
  margin: 0px;
  padding: 0px;
  background-color: transparent;
  background-repeat: no-repeat;
  border: none;
}
.display-none-input {
  display: none;
}
.post {
  display: flex;
  padding: 16px 8px 0px 8px;
  width: 100%;
  background-color: rgb(33, 33, 33);
  border-radius: 3px;
  margin-bottom: 8px;
}
.user-icon {
  padding-inline-end: 8px;
}
.container {
  flex-grow: 1;
  color: white;
}
.name-created {
  display: flex;
}
.name {
  font-weight: bolder;
}
.created {
  margin-inline-start: auto;
  color: yellow;
}
.translate {
  color: lightskyblue;
}
.image {
  position: relative !important;
  max-width: 400px;
}
.image::before {
  content: '';
  display: block;
  padding-top: 50%;
}
.image > button {
  background: none;
  border: none;
  padding: 0;
  margin: 0;
  position: absolute;
  top: 0;
  inset-inline-start: 0;
  width: 100%;
  height: 100%;
  cursor: pointer;
  display: flex;
  justify-content: center;
  align-items: center;
  background-color: transparent;
}
.image img {
  display: block;
  position: absolute;
  top: 0;
  inset-inline-start: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
audio {
  width: 100%;
  max-width: 400px;
}

.video {
  display: block;
  margin: 8px 0;
  width: 100%;
  max-width: 400px;
  box-sizing: border-box;
  position: relative;
}
.video.is-portrait {
  aspect-ratio: 4 / 5;
}
.video img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 8px;
}
.video.is-portrait img {
  height: 100%;
  object-fit: cover;
}
.play-icon {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  font-size: 48px;
  color: white;
  background-color: rgba(0, 0, 0, 0.5);
  border-radius: 50%;
  padding: 4px;
  z-index: 1;
  pointer-events: none;
}

.text {
  text-align: start;
  white-space: pre-wrap;
  word-break: break-all;
}
.supplementaries {
  margin-bottom: 4px;
}
.tags {
  margin-bottom: 4px;
  color: rgb(195, 209, 255);
}
.template-button-area {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.template-button {
  word-wrap: break-word;
  max-width: 240px;
  background: #eee;
  border: 1px solid #666;
  border-radius: 4px;
  padding: 4px;
  cursor: pointer;
}
.template-button:hover,
.template-button:focus {
  background-color: #f2f2f2;
}

.acc-fieldset {
  /* 長い翻訳でもタグ操作列を枠内でスクロールできるようにする。 */
  min-inline-size: 0;
  border: 1px solid #ddd;
  border-radius: 4px;
  padding: 8px 8px 12px;
  margin-bottom: 8px;
}
.acc-legend {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  margin-bottom: 0;
}
.acc-legend-title {
  font-weight: 600;
}
.acc-legend-title-button {
  border: 0;
  background: transparent;
  padding: 0;
  margin: 0;
  color: inherit;
  cursor: pointer;
  text-align: start;
}
.acc-legend-title-button:disabled {
  cursor: default;
}
.acc-legend-toggle {
  margin-inline-start: 0;
}
.acc-fieldset.is-collapsed {
  padding-block: 6px 0;
  padding-inline: 6px 8px;
  margin-bottom: 6px;
}
.acc-fieldset.is-collapsed .acc-legend {
  margin-bottom: 0;
}
</style>
