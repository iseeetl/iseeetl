<template>
  <div class="links">
    <button type="button" :aria-expanded="open" @click="toggle">
      {{ t('links') }}<span v-if="count"> · {{ t('requests') }} {{ count }}</span>
    </button>
    <section v-if="open" :aria-label="t('links')" :aria-busy="busy">
      <template v-if="!room.private_paused">
        <label class="check">
          <input type="checkbox" v-model="approval" :disabled="busy" />
          {{ t('approval') }}
        </label>
        <div class="row">
          <label>{{ $t('有効期限') }}
            <select v-model="period" :disabled="busy">
              <option value="8h">{{ $t('8時間') }}</option>
              <option value="3d">{{ $t('3日') }}</option>
              <option value="1m">{{ $t('1ヶ月') }}</option>
            </select>
          </label>
          <button type="button" class="primary" :disabled="busy" @click="run('issueLink',{period,approval})">
            {{ $t('招待URLを作成') }}
          </button>
        </div>
        <small v-if="approval && links.some(link => !link.approval)">{{ t('mixedHint') }}</small>
        <small v-else>{{ approval ? t('approvalHint') : t('directHint') }}</small>
      </template>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="message" role="status">{{ message }}</p>
      <div v-if="requests.length || links.some(link => link.approval)" class="group">
        <div class="row">
          <strong>{{ t('requests') }} ({{ requests.length }})</strong>
          <button type="button" :disabled="busy" @click="run('links')">{{ $t('更新') }}</button>
        </div>
        <div class="row" v-for="u in requests" :key="u._id">
          <bdi>{{ u.username }}</bdi>
          <template v-if="confirm?.id === u._id">
            <button type="button" @click="confirm=null">{{ t('cancel') }}</button>
            <button type="button" :disabled="busy" @click="run('reject',{user_id:u._id})">{{ t('reject') }}</button>
          </template>
          <template v-else>
            <button type="button" class="primary" :disabled="busy || room.private_paused" @click="run('approve',{user_id:u._id})">{{ t('approve') }}</button>
            <button type="button" :disabled="busy || room.private_paused" @click="ask(u._id)">{{ t('reject') }}</button>
          </template>
        </div>
      </div>
      <div v-for="item in links" :key="item.token" class="group">
        <strong>{{ item.approval ? t('gated') : t('direct') }}</strong>
        <small>{{ $t('有効期限') }} {{ new Date(item.expires).toLocaleString($i18n.locale) }}</small>
        <input type="text" :aria-label="t('links')" dir="ltr" readonly :value="url(item.token)" @focus="$event.target.select()" />
        <div class="row">
          <button type="button" :disabled="busy" @click="copy(item.token)">{{ $t('コピー') }}</button>
          <button type="button" :disabled="busy" @click="ask(item.token)">{{ t('revokeLink') }}</button>
        </div>
        <div v-if="confirm?.id === item.token" class="row">
          <small>{{ t('revokeHint') }}</small>
          <button type="button" @click="confirm=null">{{ t('cancel') }}</button>
          <button type="button" :disabled="busy" @click="run('revokeLink',{token:item.token})">{{ t('ok') }}</button>
        </div>
      </div>
    </section>
  </div>
</template>
<script>
import roomApi from '@/api/room';
import { copyText } from '@/utils/clipboard';

export default {
  props: { room: { type: Object, required: true } },
  emits: ['refresh'],
  data: () => ({
    open: false, busy: false, approval: false, period: '8h', error: '', message: '',
    links: [], requests: [], confirm: null,
  }),
  computed: {
    count() { return this.open ? this.requests.length : this.room.request_count; },
  },
  methods: {
    t(key) { const path = 'privateRooms.' + key; return this.$t(path); },
    url(token) {
      const path = this.$router.resolve({ name: 'PrivateRoomInvite',
        params: { floor_id: this.$route.params.floor_id, room_id: this.room._id }, hash: '#' + token }).href;
      return new URL(path, window.location.origin).href;
    },
    async copy(token) {
      this.error = '';
      try {
        await copyText(this.url(token));
        this.message = this.$t('クリップボードへコピーしました');
      } catch { this.error = this.t('copyHint'); }
    },
    ask(id) { this.confirm = { id }; },
    toggle() {
      this.open = !this.open;
      this.confirm = null;
      if (this.open) {
        this.approval = false;
        this.period = '8h';
        this.run('links');
      }
    },
    async run(action, params = {}) {
      if (this.busy) return;
      this.busy = true;
      this.error = this.message = '';
      this.confirm = null;
      const call = (op, data) => roomApi.privateAction({ room_id: this.room._id, action: op, ...data });
      try {
        if (action !== 'links') await call(action, params);
        const { data } = await call('links');
        this.links = data.links;
        this.requests = data.requests;
        if (action === 'issueLink') this.message = this.$t('roomMemberDialogs.inviteCreated');
        if (['approve','reject','revokeLink'].includes(action)) this.$emit('refresh');
      } catch {
        this.links = this.requests = [];
        this.error = this.t('failed');
      } finally { this.busy = false; }
    },
  },
};
</script>
<style scoped>
.links {display:contents}
section {flex:1 1 100%;min-width:0;border:1px solid #8888;border-radius:8px;padding:10px;text-align:start;overflow-wrap:anywhere}
.row,.check {display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-block:6px}
.check {flex-wrap:nowrap}
.check input {width:18px;height:18px;flex:none}
.row bdi,.row label {margin-inline-end:auto}
.group {border-block-start:1px solid #8886;padding-top:10px;margin-top:10px}
small {display:block}
select,button,input[type=text] {font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:5px;min-height:36px;padding:4px 8px}
select {background:Canvas;color:CanvasText}
input[type=text] {width:100%;min-width:0;box-sizing:border-box;margin-top:4px}
button {cursor:pointer;font-size:.9rem}
.primary {background:#3637cf;color:white;border-color:#3637cf}
button:disabled {opacity:.55;cursor:default}
p {margin-block:5px}
</style>
