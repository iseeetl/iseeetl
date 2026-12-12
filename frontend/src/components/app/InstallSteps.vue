<template>
  <div class="install-guide" :data-testid="'install-steps-' + platform">
    <p v-if="platform === 'ios'" class="ios-required">{{ $t('deviceSetup.iosRequired') }}</p>
    <ol role="list">
      <li v-for="(step, index) in steps" :key="step.picture">
        <span class="step-index" aria-hidden="true">{{ index + 1 }}</span>
        <div class="caption">
          <strong>{{ $t(step.label) }}</strong>
          <span v-if="step.note">{{ $t(step.note) }}</span>
        </div>

        <!-- A crop of the relevant toolbar or menu. Keep the instructions in
             real text so they wrap, can be enlarged and work with VoiceOver. -->
        <svg viewBox="0 0 132 80" aria-hidden="true" focusable="false" fill="none"
          stroke-linecap="round" stroke-linejoin="round" stroke-width="2" stroke="#47566b">
          <rect x="1" y="1" width="130" height="76" rx="12" fill="#e9eff7" stroke="none" />
          <g v-if="step.picture === 'share'">
            <rect x="7" y="12" width="118" height="44" rx="16" class="sheet" />
            <path d="M24 27l-7 7 7 7m15-14 7 7-7 7" />
            <g stroke="#105ec7" stroke-width="2.5">
              <path d="M63 31h-4v14h19V31h-4m-5.5 5V21m-6 6 6-6 6 6" />
            </g>
            <path d="M97 34h.1m7.5 0h.1m7.5 0h.1" stroke-width="4" />
          </g>
          <g v-else-if="step.picture === 'menu'">
            <rect x="7" y="9" width="118" height="50" rx="9" class="sheet" />
            <rect x="13" y="18" width="65" height="26" rx="13" stroke="none" fill="#e9eff7" />
            <path d="M23 29v-2a4 4 0 0 1 8 0v2m-9 0h10v9H22zM40 31h27" />
            <circle cx="87" cy="31" r="6" stroke="none" fill="#8496b5" />
            <path d="M109 23v.1m0 7.9v.1m0 7.9v.1" stroke-width="4.2" stroke="#152b49" />
          </g>
          <g v-else-if="step.picture === 'confirm'">
            <rect x="8" y="7" width="116" height="60" rx="9" class="sheet" />
            <path d="M16 23h18m-17 27h44" stroke="#9baabc" stroke-width="4" />
            <rect x="83" y="14" width="34" height="18" rx="9" fill="#2363c6" stroke="none" />
            <path d="m95 23 3 3 7-7" stroke="white" />
            <rect x="78" y="43" width="30" height="16" rx="8" stroke="none" fill="#14804a" />
            <circle cx="100" cy="51" r="6" fill="#fff" stroke="none" />
          </g>
          <g v-else-if="step.picture === 'launch'">
            <rect x="10" y="10" width="28" height="28" rx="7" fill="#a6bddb" stroke="none" />
            <rect x="94" y="10" width="28" height="28" rx="7" fill="#b8d6d7" stroke="none" />
            <image href="/assets/image/icon-192x192.png" x="50" y="8" width="32" height="32" />
            <path d="M15 47h18m24 0h18m24 0h18" stroke="#a5b3c8" stroke-width="3" />
          </g>
          <g v-else-if="step.picture === 'install'">
            <rect x="8" y="8" width="116" height="57" rx="8" class="sheet" />
            <image href="/assets/image/icon-192x192.png" x="16" y="15" width="23" height="23" />
            <path d="M48 21h54m-54 10h30m-28 18h16" stroke="#9baabc" stroke-width="4" />
            <rect x="78" y="40" width="37" height="18" rx="9" fill="#2363c6" stroke="none" />
            <path d="m92 49 3 3 7-7" stroke="white" />
          </g>
          <g v-else>
            <rect x="8" y="7" width="116" height="62" rx="10" class="sheet" />
            <path d="M19 16h59m-59 44h82" stroke="#c2cedc" stroke-width="4" />
            <rect x="12" y="24" width="108" height="28" rx="6" fill="#fff3db" stroke="none" />
            <g v-if="step.picture === 'add'">
              <rect x="90" y="29" width="18" height="18" rx="3" />
              <path d="M94 38h10m-5-5v10m-77-5h50" />
            </g>
            <g v-else-if="step.picture === 'phone'">
              <path d="M20 28h13v20H20zm5 16h3M40 37h-9m4-4-4 4 4 4m15-3h54" />
            </g>
            <g v-else-if="step.picture === 'cast'">
              <path d="M21 36v-5h18v14h-6m-12-6a6 6 0 0 1 6 6m-6 0h.2M50 38h30m22-5 5 5-5 5" />
            </g>
            <g v-else>
              <path d="M19 31h6m9 0h6v13H19V31m10-4v12m-4-4 4 4 4-4m-9 13h11M50 38h54" />
            </g>
          </g>
          <g :transform="'translate(' + step.target + ')'">
            <circle :r="step.radius || 15" stroke="#fff" stroke-width="5" />
            <circle :r="step.radius || 15" stroke="#c13218" stroke-width="3" />
            <path v-if="platform === 'desktop'" d="M0 4 4 27l5-7 6 9 5-3-6-9 9-1z"
              fill="#fff" stroke="#172941" />
            <path v-else d="M1 16V7a3 3 0 1 1 6 0v7c2-2 5-1 6 1 2-1 4 0 5 2 3-1 5 1 5 4v4l-3 7H6l-9-11c-2-3 0-6 3-4l1 1z"
              stroke="#172941" stroke-width="1.8" fill="#fff" />
          </g>
        </svg>
      </li>
    </ol>
    <details v-if="platform === 'ios'">
      <summary>{{ $t('deviceSetup.iosMore') }}</summary>
      <p>{{ $t('deviceSetup.iosEdit') }}</p>
    </details>
    <p v-if="platform === 'desktop'" class="shortcut">{{ $t('deviceSetup.chromeShortcut') }}</p>
  </div>
</template>

<script>
const chromeMenu = { picture: 'menu', label: 'deviceSetup.chromeMenu', target: '109 31' };
const guides = {
  ios: [
    { picture: 'share', label: 'deviceSetup.share', note: 'deviceSetup.shareTip', target: '68 33', radius: 18 },
    { picture: 'add', label: 'deviceSetup.add', target: '99 38' },
    { picture: 'confirm', label: 'deviceSetup.confirmAdd', note: 'deviceSetup.iosAdd', target: '100 23', radius: 19 },
    { picture: 'launch', label: 'deviceSetup.launch', note: 'deviceSetup.iosNote', target: '66 24', radius: 21 },
  ],
  android: [
    chromeMenu,
    { picture: 'phone', label: 'deviceSetup.add', note: 'deviceSetup.androidAlt', target: '30 38' },
    { picture: 'install', label: 'deviceSetup.install', target: '96 46', radius: 18 },
  ],
  desktop: [
    chromeMenu,
    { picture: 'cast', label: 'deviceSetup.castMenu', target: '104 38' },
    { picture: 'computer', label: 'deviceSetup.pageApp', target: '29 38' },
  ],
};

export default {
  name: 'InstallSteps',
  props: { platform: { type: String, required: true, validator: (value) => Object.hasOwn(guides, value) } },
  computed: {
    steps() { return guides[this.platform]; },
  },
};
</script>

<style scoped>
.ios-required { margin: 0 0 0.25rem; line-height: 1.45; }
ol { padding: 0; margin: 0; list-style: none; }
li {
  display: grid;
  grid-template-columns: 1.45rem minmax(0, 1fr) min(38%, 132px);
  align-items: center;
  gap: 0.6rem;
  padding-block: 0.6rem;
}
li + li { border-block-start: 1px solid #d9e0ea; }
.step-index {
  align-self: center;
  text-align: center;
  background: #293f78;
  color: #fff;
  font-weight: 600;
  border-radius: 50%;
  line-height: 1.45rem;
  font-size: 0.875rem;
}
.caption { line-height: 1.45; }
.caption strong { display: block; font-size: 1rem; }
.caption span, .shortcut, details { font-size: 0.88rem; color: #394e67; }
.caption span { display: block; margin-block-start: 0.18rem; }
svg { display: block; width: 100%; }
.sheet { fill: white; stroke: #c1cddd; stroke-width: 1; }
summary { cursor: pointer; padding-block: 0.6rem; font-weight: 500; }
details p, .shortcut { margin: 0; }
@media (max-height: 850px) and (max-width: 520px), (max-height: 680px) {
  li { padding-block: 0.35rem; }
  .caption { line-height: 1.35; }
}
@media (max-width: 359px) {
  li { grid-template-columns: 1.3rem minmax(0, 1fr) 34%; gap: 0.4rem; }
  .step-index { line-height: 1.3rem; font-size: 0.8rem; }
}
</style>
