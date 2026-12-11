<template>
  <div class="view">
    <div class="view-header">
      <BackButton></BackButton>
      <h1 class="view-title">
        {{ $t('設定') }}
      </h1>
    </div>

    <div class="view-content font-settings">
      <div class="input-field">
        <label for="timeline_font_family" class="input-label">{{ $t('タイムライン フォント') }}</label>
        <div>
          <select id="timeline_font_family" class="input-select" v-model="timelineFontFamily">
            <option :value="null">{{ $t('デフォルト') }}</option>
            <option value="メイリオ, Meiryo">{{ $t('メイリオ') }}</option>
            <option value="ＭＳ Ｐゴシック, MS PGothic">{{ $t('ＭＳ Ｐゴシック') }}</option>
            <option value="ヒラギノ角ゴPro W3, Hiragino Kaku Gothic Pro">{{ $t('ヒラギノ角ゴPro W3') }}</option>
            <option value="Helvetica">Helvetica</option>
          </select>
        </div>
      </div>

      <div class="input-field">
        <label for="timeline_font_size" class="input-label">{{ $t('タイムライン フォントサイズ') }}</label>
        <div>
          <select id="timeline_font_size" class="input-select" v-model="timelineFontSize">
            <option :value="null">{{ $t('デフォルト') }}</option>
            <option value="16px">{{ $t('16px') }}</option>
            <option value="18px">{{ $t('18px') }}</option>
            <option value="20px">{{ $t('20px') }}</option>
          </select>
        </div>
      </div>

    </div>

    <div class="right-button-wrapper">
      <UiButton
        class="right-button"
        data-testid="settings-submit"
        appearance="filled"
        tone="primary"
        @click.stop="saveTimelineSettings"
      >
        {{ $t('決定') }}
      </UiButton>
    </div>
  </div>
</template>

<script>
import BackButton from '@/components/common/BackButton.vue';
import UiButton from '@/components/ui/UiButton.vue';
import { readTimelineSettings } from '@/features/timeline/settings';

export default {
  name: 'Setting',
  components: {
    BackButton,
    UiButton,
  },
  data() {
    return {
      timelineFontFamily: null,
      timelineFontSize: null,
    };
  },
  created() {
    this.loadTimelineSettings();
  },
  methods: {
    loadTimelineSettings() {
      const localStorage = typeof window !== 'undefined' ? window.localStorage : null;
      if (!localStorage) return;
      const settings = readTimelineSettings({ localStorageRef: localStorage });
      if (typeof settings.timelineFontFamily === 'string' && settings.timelineFontFamily !== '') {
        this.timelineFontFamily = settings.timelineFontFamily;
      }
      if (typeof settings.timelineFontSize === 'string' && settings.timelineFontSize !== '') {
        this.timelineFontSize = settings.timelineFontSize;
      }
    },
    saveTimelineSettings() {
      const localStorage = typeof window !== 'undefined' ? window.localStorage : null;
      if (!localStorage) return;
      localStorage.setItem(
        'iseeetl_setting',
        JSON.stringify({
          timelineFontFamily: this.timelineFontFamily,
          timelineFontSize: this.timelineFontSize,
        })
      );
      this.$router.push({ name: 'Floor' });
    },
  },
};
</script>

<style scoped>
.font-settings, .right-button-wrapper { max-width: 480px; margin-inline: auto; }
.font-settings .input-field {
  display: grid;
  grid-template-columns: minmax(0, 1.18fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  padding: 12px 0;
  margin: 0;
  border-bottom: 1px solid #d7dce4;
}
.font-settings .input-label { font-size: 14px; padding: 0; overflow-wrap: anywhere; text-wrap: balance; }
.font-settings .input-select {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 40px;
  border-radius: 7px;
  border: 1px solid #7277de;
  background: #eef0ff;
  color: #242d89;
  font-size: 16px;
  padding: 4px 6px;
}
.right-button-wrapper { margin-top: 12px; }
</style>
