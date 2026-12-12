<template>
  <section v-if="floors.length" class="recent-floors" aria-labelledby="recent-floors-title">
    <div class="recent-header">
      <h2 id="recent-floors-title">{{ $t('recentFloors.title') }}</h2>
      <button type="button" class="text-link" @click="clear">{{ $t('recentFloors.clear') }}</button>
    </div>
    <ul>
      <li v-for="floor in floors" :key="floor._id">
        <router-link class="text-link" :to="{ name: 'Room', params: { floor_id: floor._id } }">
          <bdi>{{ titleFor(floor) || floor.title }}</bdi>
        </router-link>
      </li>
    </ul>
  </section>
</template>

<script>
import floorApi from '@/api/floor';
import kickedUserApi from '@/api/kickedUser';
import { clearRecentFloors, recentFloorIds } from '@/features/floor/recentFloors';

async function resolveFloor(id) {
  try {
    const { data: kicked } = await kickedUserApi.check({ floor_id: id });
    if (kicked) return null;
    const { data } = await floorApi.detail({ _id: id });
    return data?._id === id && data.title ? data : null;
  } catch {
    // A missing floor or a failed lookup must not block the normal list.
    return null;
  }
}

export default {
  name: 'RecentFloors',
  props: {
    userId: { type: String, required: true },
    titleFor: { type: Function, required: true },
  },
  data: () => ({ floors: [], generation: 0 }),
  created() {
    this.refresh();
  },
  beforeUnmount() {
    this.generation++;
  },
  methods: {
    async refresh() {
      const generation = ++this.generation;
      const floors = await Promise.all(recentFloorIds(this.userId).map(resolveFloor));
      if (generation === this.generation) this.floors = floors.filter(Boolean);
    },
    clear() {
      this.generation++;
      clearRecentFloors(this.userId);
      this.floors = [];
      this.$nextTick(() => document.getElementById('floor_list_title')?.focus());
    },
  },
};
</script>

<style scoped>
.recent-floors {
  margin-block: 0.75rem 1rem;
}
.recent-header, ul {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 1rem;
}
.recent-header {
  justify-content: space-between;
}
h2 {
  margin: 0;
  font-size: 1rem;
}
ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
li {
  min-width: 0;
  overflow-wrap: anywhere;
}
.text-link {
  display: inline-block;
  padding-block: 0.5rem;
  text-decoration: underline;
}
</style>
