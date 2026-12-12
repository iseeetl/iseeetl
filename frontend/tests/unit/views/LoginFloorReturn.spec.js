import { expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import Login from '@/views/Login.vue';
import { withRoomContextQuery } from '@/utils/routeRoomContext';

function createLoginRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'Login', component: {} },
      { path: '/floor/:floor_id', name: 'Room', component: {} },
      { path: '/', name: 'Floor', component: {} },
    ],
  });
}

async function finishLogin(router, line) {
  const finished = new Promise(resolve => router.afterEach(to => resolve(to)));
  Login.methods.redirectAfterLogin.call({
    $route: router.currentRoute.value, $router: router, consumeLineInvite: () => null,
  }, line);
  return finished;
}

it.each([false, true])('returns to the originating floor after login (LINE=%s)', async line => {
  const router = createLoginRouter();
  const floor_id = 'a'.repeat(24);
  await router.push({ name: 'Room', params: { floor_id } });
  const original = router.currentRoute.value.fullPath;
  await router.push(withRoomContextQuery({ name: 'Login' }, router.currentRoute.value));
  expect(router.currentRoute.value.query).toEqual({ floor_id });
  expect((await finishLogin(router, line)).fullPath).toBe(original);
});

it.each(['../other', 'bad', 'a'.repeat(25)])('rejects invalid floor ID %s', async floor_id => {
  const router = createLoginRouter();
  await router.push({ name: 'Login', query: { floor_id } });
  expect((await finishLogin(router, false)).name).toBe('Floor');
});
