<template>
  <div class="composer-pickers">
    <div v-if="!guest" class="picker-tools">
      <button v-if="reactions.length" type="button" :disabled="disabled" data-picker="emoji"
        :aria-controls="prefix + 'emoji'" :aria-expanded="emojiOpen" @click.stop="toggleEmoji">
        <UiIcon name="insert_emoticon" :size="19" />{{ $t('絵文字') }}
      </button>
      <button v-for="(group, index) in groups" :key="group.id" type="button" :disabled="disabled"
        data-picker="phrases" :data-group="group.id" :aria-controls="prefix + 'group-' + group.id"
        :aria-expanded="isOpen(group.id)" :aria-label="groupLabel(group, index)" @click.stop="toggleGroup(group.id)">
        <UiIcon name="text_snippet" :size="19" /><span class="group-name" dir="auto">{{ group.title || $t('displayTools.quick') }}</span>
      </button>
    </div>
    <div v-if="guest || reactions.length" v-show="guest || emojiOpen" :id="prefix + 'emoji'" class="choices" role="group" :aria-label="$t('絵文字')">
      <button v-for="reaction in reactions" :key="reaction.type" type="button" class="emoji-choice"
        :aria-label="$t('絵文字') + ': ' + (reaction.label || $t(reaction.type))" :disabled="disabled"
        @click.stop="$emit('reaction', reaction.emoji)">{{ reaction.emoji }}</button>
      <button v-if="guest" type="button" :disabled="disabled" @click.stop="$emit('clear')">{{ $t('クリア') }}</button>
    </div>
    <template v-if="!guest">
      <div v-for="(group, index) in groups" v-show="isOpen(group.id)" :key="group.id"
        :id="prefix + 'group-' + group.id" role="group" :aria-label="groupLabel(group, index)" class="choices">
        <span v-if="multipleOpen" class="choice-name" dir="auto">{{ groupLabel(group, index) }}</span>
        <button v-for="item in group.items" :key="item.raw._id" type="button" class="template-button"
          :disabled="disabled" @click.stop="$emit('phrase', item.raw)">{{ item.label }}</button>
      </div>
    </template>
  </div>
</template>
<script>
import { useId } from 'vue';
import UiIcon from '@/components/ui/UiIcon.vue';
export default {
  components: { UiIcon },
  props: { reactions: { type: Array, default: () => [] }, groups: Array, guest: Boolean, disabled: Boolean, initial: Object },
  emits: ['phrase', 'reaction', 'clear'],
  setup() { return { prefix: 'compose-' + useId() + '-' }; },
  data() {
    return { emojiOpen: this.initial.emoji, expanded: Object.create(null) };
  },
  computed: {
    multipleOpen() { return this.groups.filter(group => this.isOpen(group.id)).length > 1; },
  },
  methods: {
    groupLabel(group, index) {
      const name = group.title || this.$t('displayTools.quick');
      return this.groups.some(other => other.id !== group.id && other.title === group.title)
        ? `${name} ${index + 1}` : name;
    },
    isOpen(id) {
      return this.expanded[id] ?? this.initial.phrases;
    },
    toggleEmoji() {
      this.emojiOpen = !this.emojiOpen;
      if (this.emojiOpen && !(this.initial.emoji && this.initial.phrases)) {
        this.expanded = Object.fromEntries(this.groups.map(group => [group.id, false]));
      }
    },
    toggleGroup(id) {
      const next = !this.isOpen(id);
      if (next && !(this.initial.emoji && this.initial.phrases)) this.emojiOpen = false;
      if (next && !this.initial.phrases) this.expanded = Object.create(null);
      this.expanded[id] = next;
    },
  },
};
</script>
<style scoped>
.composer-pickers { margin-block-end:8px; }
.picker-tools, .choices { display:flex; gap:6px; flex-wrap:wrap; align-items:center; }
.choices:not(:empty) { margin-top: 5px; }
.choice-name { background: #fff; color: #304865; padding: 3px 5px; border-radius: 4px; font-size: 13px; overflow-wrap: anywhere; }
.group-name { min-width: 0; overflow-wrap: anywhere; }
.picker-tools button { max-width: 100%; }
.picker-tools .ui-icon { flex: none; }
button { display:inline-flex; gap:4px; align-items:center; justify-content:center; min-width:0; overflow-wrap:anywhere; font:inherit; font-size:14px; min-height:36px; padding:4px 9px; border-radius:5px; border:1px solid #a0b1bc; background:#f3f7fa; color:#203d53; cursor:pointer; }
button[aria-expanded=true] { background:#254866; color:white; border-color:#254866; }
.emoji-choice { font-size:20px; }
button:disabled { opacity:.55; cursor:default; }
@media (pointer:coarse) { button { min-height:44px; min-width:44px; } }
</style>
