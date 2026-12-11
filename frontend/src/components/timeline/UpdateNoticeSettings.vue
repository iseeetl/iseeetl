<template>
  <section class="update-settings" :aria-labelledby="headingId">
    <h3 class="screen-reader-only" :id="headingId">{{ $t('updateNotice.title') }}</h3>
    <p>{{ roomTitle }} · {{ $t('updateNotice.thisRoom') }}</p>
    <div class="setting-grid"><label class="setting-choice master"><input type="checkbox" :checked="modelValue.enabled" @change="change('enabled', $event.target.checked)" />{{ $t('updateNotice.enabled') }}</label></div>
    <fieldset :disabled="!modelValue.enabled">
      <label :for="scopeId">{{ $t('updateNotice.scope') }}</label>
      <select :id="scopeId" :value="modelValue.scope" @change="change('scope', $event.target.value)">
        <option value="related">{{ $t('updateNotice.related') }}</option><option value="all">{{ $t('updateNotice.all') }}</option>
      </select>
      <p v-if="modelValue.scope === 'related'">{{ $t('updateNotice.relatedHelp') }}</p>
      <div class="setting-grid">
        <label class="setting-choice" v-for="key in ['alternative','supplement','reaction']" :key="key"><input type="checkbox" :checked="modelValue[key]" @change="change(key, $event.target.checked)" />{{ $t(`updateNotice.${key}`) }}</label>
      </div>
    </fieldset>
    <p>{{ $t('updateNotice.help') }}</p>
  </section>
</template>
<script>
import { useId } from 'vue';
export default {props:{modelValue:{type:Object,required:true},roomTitle:String},emits:['update:modelValue'],
 setup(){const uid=useId();return{headingId:`updates-${uid}`,scopeId:`updates-scope-${uid}`};},
 methods:{change(key,value){this.$emit('update:modelValue',{...this.modelValue,[key]:value});}}};
</script>
<style scoped src="@/styles/setting-choices.css"></style>
<style scoped>
.update-settings p { font-size: 13px; color: #47566b; margin: 4px 0 10px; }
.update-settings fieldset { border: 0; padding: 0; margin: 8px 0; min-width: 0; }
.update-settings .master { grid-column: 1 / -1; }
.update-settings select { font: inherit; padding: 6px; max-width: 100%; margin: 4px 0; }
</style>
