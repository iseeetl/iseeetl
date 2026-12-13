<template>
  <div class="view">
    <div class="view-header">
      <h1 class="view-title">{{ $t('ルームメンバー招待') }}</h1>
    </div>
    <div class="view-content invite" :aria-busy="busy">
      <p v-if="busy" role="status">{{ $t('読み込み中です') }}</p>
      <router-link v-else-if="login" :to="login" class="join">{{ $t('ログイン') }}</router-link>
      <p v-else-if="error" role="alert">{{ error }}</p>
      <template v-else-if="info">
        <h2><bdi>{{ info.title }}</bdi></h2>
        <template v-if="info.status === 'ready'">
          <p>{{ info.approval ? $t('privateRooms.gated') : $t('privateRooms.direct') }}</p>
          <button type="button" class="join" @click="submit('joinLink')">
            {{ info.approval ? $t('privateRooms.request') : $t('privateRooms.accept') }}
          </button>
        </template>
        <div v-else-if="info.status === 'waiting'">
          <p role="status">{{ $t('privateRooms.waiting') }}</p>
          <button type="button" class="join" @click="submit('inspectLink')">{{ $t('更新') }}</button>
        </div>
        <router-link v-else :to="destination" class="join">{{ $t('ルームへ移動する') }}</router-link>
      </template>
      <router-link v-if="!busy && !login" :to="{ name:'Floor' }" class="text-link">{{ $t('フロア一覧へ移動する') }}</router-link>
    </div>
  </div>
</template>
<script>
import roomApi from '@/api/room';
import { edition } from '@/features/floorEditions';

export default {
  name: 'PrivateRoomInvite',
  data: () => ({ info: null, busy: false, error: '', login: null, sequence: 0 }),
  computed: {
    destination() { return { name: 'TimeLine', params: this.$route.params }; },
  },
  watch: {
    '$route.fullPath': {
      immediate: true,
      handler() {
        if (this.$route.name === 'PrivateRoomInvite') this.submit('inspectLink');
      },
    },
  },
  beforeUnmount() { this.sequence++; },
  methods: {
    async submit(action) {
      const key = ++this.sequence;
      const { floor_id, room_id } = this.$route.params;
      const token = this.$route.hash.slice(1);
      this.error = '';
      this.info = this.login = null;
      this.busy = false;
      if (![floor_id, room_id].every(id => /^[a-f0-9]{24}$/i.test(id)) || !/^[a-f0-9]{48}$/.test(token)) {
        this.error = this.$t('privateRooms.unavailable');
        return;
      }
      const login = { name: 'Login', hash: '#room-invite-' + [floor_id, room_id, token].join('-') };
      // A reload on the login page must select this floor too. Keep the token
      // in the fragment only, never in the query sent to the server.
      if (edition) login.query = { floor_id, room_id };
      if (!this.$store.getters.userIsLogin) {
        this.login = login;
        return;
      }
      this.busy = true;
      try {
        const { data } = await roomApi.privateAction({ floor_id, room_id, token, action });
        if (key !== this.sequence) return;
        this.info = data;
        if (action === 'joinLink' && data.status === 'joined') await this.$router.replace(this.destination);
      } catch (err) {
        if (key !== this.sequence) return;
        if (err.response?.status === 401) this.login = login;
        else this.error = this.$t(err.response?.status === 404 ? 'privateRooms.unavailable' : 'privateRooms.retry');
      } finally { if (key === this.sequence) this.busy = false; }
    },
  },
};
</script>
<style scoped>
.invite {text-align:center;overflow-wrap:anywhere;padding-block:28px}
.invite .join {display:inline-block;color:white;background:#3637cf;font:inherit;padding:12px 20px;border:0;border-radius:6px;cursor:pointer}
.invite .text-link {display:block;margin-top:24px}
</style>
