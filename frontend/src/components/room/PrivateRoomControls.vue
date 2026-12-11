<template>
  <div class="private-controls">
    <button v-if="room.manager_offer || room.invited" type="button" class="primary" :disabled="busy || room.private_paused"
      @click="run('accept')">{{ t(room.manager_offer ? 'acceptManager' : 'accept') }}</button>
    <PrivateRoomLinks v-if="room.private_manager && !room.private_pending" :room="room" @refresh="refresh" />
    <button v-if="room.private_access" type="button" :aria-expanded="open" @click="toggle">
      {{ t('members') }}
    </button>
    <button v-if="floorAdmin || (room.private_manager && !(room.private_paused && room.private_floor_pause))" type="button" :disabled="busy"
      @click="run(room.private_paused ? 'resume' : 'pause')">{{ t(room.private_paused ? 'resume' : 'pause') }}</button>
    <p v-if="error" role="alert">{{ error }}</p>
    <section v-if="open && room.private_access" :aria-label="t('members')">
      <ul>
        <li v-for="u in users" :key="u._id">
          <bdi>{{ u.username }}</bdi>
          <small v-if="u.manager || u.invited">{{ t(u.manager ? 'manager' : 'invited') }}</small>
          <template v-if="room.private_manager && !u.self">
            <button v-if="!u.manager && !u.invited" type="button" :disabled="busy" @click="confirmAction('promote',u)">{{ t('promote') }}</button>
            <button type="button" :disabled="busy || last(u)" @click="confirmAction('remove',u)">{{ t(u.invited ? 'cancelInvite' : 'remove') }}</button>
          </template>
          <template v-if="u.self">
            <button type="button" :disabled="busy || last(u)" @click="confirmAction('leave',u)">{{ t('leave') }}</button>
            <small v-if="last(u)">{{ t('handover') }}</small>
          </template>
        </li>
      </ul>
      <div v-if="confirm" class="line" role="group">
        <span>{{ confirm.user.username }} · {{ t(confirm.op) }}?</span>
        <button type="button" @click="confirm=null">{{ t('cancel') }}</button>
        <button type="button" :disabled="busy" @click="run(confirm.op,{user_id:confirm.user._id})">{{ t('ok') }}</button>
      </div>
      <details v-if="room.private_manager && !room.private_pending && !room.private_paused">
        <summary>{{ t('byEmail') }}</summary>
        <form @submit.prevent="run('invite',{mail})">
          <label :for="'to-'+room._id">{{ t('recipient') }}</label>
          <div class="line">
            <input :id="'to-'+room._id" v-model.trim="mail" required type="email" autocomplete="off" maxlength="254" />
            <button type="submit" :disabled="busy || !mail" class="primary">{{ t('invite') }}</button>
          </div>
          <small>{{ t('inviteHint') }}</small>
        </form>
      </details>
    </section>
  </div>
</template>
<script>
import roomApi from '@/api/room';
import PrivateRoomLinks from './PrivateRoomLinks.vue';
export default {
  components: { PrivateRoomLinks },
  props: { room: { type: Object, required: true }, floorAdmin: Boolean },
  emits: ['refresh'],
  data: () => ({ open: false, users: [], mail: '', busy: false, error: '', confirm: null }),
  methods: {
    t(key) { const path = 'privateRooms.' + key; return this.$t(path); },
    last(u) { return u.manager && this.users.filter(v => v.manager).length === 1; },
    confirmAction(op, user) { this.confirm = { op, user }; },
    refresh() {
      this.$emit('refresh');
      if (this.open) this.run('list');
    },
    toggle() {
      this.open = !this.open;
      this.confirm = null;
      if (this.open) this.run('list');
    },
    async run(action, params = {}) {
      if (this.busy) return;
      this.busy = true;
      this.error = '';
      const call = op => roomApi.privateAction({ room_id: this.room._id, action: op, ...(op === action ? params : {}) });
      try {
        if (action !== 'list') {
          await call(action);
          this.confirm = null;
          this.mail = '';
          if (['leave','pause','resume','accept'].includes(action)) this.open = false;
          this.$emit('refresh');
        }
        if (this.open) this.users = (await call('list')).data;
      } catch {
        this.error = this.t(action === 'invite' ? 'inviteError' : 'failed');
        if (action === 'list') this.users = [];
      } finally { this.busy = false; }
    },
  },
};
</script>
<style scoped>
.private-controls,.line,li {display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.private-controls {flex:1 1 100%;min-width:0;justify-content:flex-end}
section,p {flex:1 1 100%;min-width:0;text-align:start;overflow-wrap:anywhere}
section {padding:10px;border:1px solid currentColor;border-radius:6px}
details {border-top:1px solid #8886;margin-top:6px}
summary {padding:9px 0;cursor:pointer}
ul {list-style:none;padding:0;margin:6px 0 0}
li {padding:6px 0;border-block-start:1px solid #8886}
li bdi {margin-inline-end:auto}
input,button {font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:5px;min-height:36px;padding:4px 9px}
input {flex:1 1 10em;min-width:0}
button {cursor:pointer;font-size:.9rem}
.primary {background:#3637cf;color:white;border-color:#3637cf}
button:disabled {opacity:.55;cursor:default}
.line {margin-block:6px}
</style>
