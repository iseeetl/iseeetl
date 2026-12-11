<template>
  <span class="locked-icon" :class="{ light }" aria-hidden="true">
    <UiIcon :name="name" :size="size" />
    <svg class="lock-badge" viewBox="0 0 14 16" width="12" height="14" focusable="false">
      <path d="M4 7V5a3 3 0 0 1 6 0v2" stroke="currentColor" stroke-width="2" fill="none" />
      <rect x="1.5" y="6" width="11" height="9" rx="1.7" fill="currentColor" />
      <path d="M7 9v3" stroke="#18202b" stroke-width="1.6" stroke-linecap="round" />
    </svg>
  </span>
</template>
<script>
import UiIcon from '@/components/ui/UiIcon.vue';
export default {
  components: { UiIcon },
  props: { name: { type: String, required: true }, size: { type: Number, default: 20 }, light: Boolean },
};
</script>
<style scoped>
.locked-icon { position: relative; display: inline-flex; flex: none; }
.locked-icon .ui-icon { opacity: .68; }
.lock-badge {
  position: absolute;
  inset-inline-end: -4px;
  bottom: -4px;
  border-radius: 4px;
  background: #18202b;
  color: #e2e9ff;
  pointer-events: none;
}
.locked-icon.light .lock-badge {
  background: #fff;
  color: #354764;
  inset-inline-end: -3px;
  bottom: 0;
}
.locked-icon.light .lock-badge path:last-child { stroke: #fff; }
</style>
