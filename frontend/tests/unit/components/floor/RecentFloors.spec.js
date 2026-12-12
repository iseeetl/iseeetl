import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import RecentFloors from '@/components/floor/RecentFloors.vue';
import { clearRecentFloors, forgetFloor, recentFloorIds, rememberFloor } from '@/features/floor/recentFloors';
import floorApi from '@/api/floor';
import kickedUserApi from '@/api/kickedUser';

const ids = ['a', 'b', 'c', 'd'].map(c => c.repeat(24));
const visit = (id, userId = 'viewer') => rememberFloor(userId, { userIsLogin: true, userId }, id);
const render = () => mount(RecentFloors, {
  props: { userId: 'viewer', titleFor: floor => floor.title },
  global: { stubs: { RouterLink: RouterLinkStub }, mocks: { $t: key => key } },
});

afterEach(() => {
  vi.restoreAllMocks();
  clearRecentFloors('viewer');
  clearRecentFloors('other');
});

it('keeps three distinct IDs per account, newest first', () => {
  ids.forEach(id => visit(id));
  visit(ids[1]);
  visit(ids[0], 'other');
  expect(recentFloorIds('viewer')).toEqual([ids[1], ids[3], ids[2]]);
  forgetFloor('viewer', ids[3]);
  expect(recentFloorIds('viewer')).toEqual([ids[1], ids[2]]);
  expect(recentFloorIds('other')).toEqual([ids[0]]);
});

it('does not record guests, stale sessions or arbitrary routes', () => {
  rememberFloor('viewer', { userIsLogin: false, userId: 'viewer' }, ids[0]);
  rememberFloor('viewer', { userIsLogin: true, userId: 'other' }, ids[1]);
  visit('not-an-id');
  expect(recentFloorIds('viewer')).toEqual([]);
  expect(recentFloorIds('other')).toEqual([]);
});

it('survives broken storage and disabled writes', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockReturnValue('invalid');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('disabled'); });
  visit(ids[0]);
  expect(recentFloorIds('viewer')).toEqual([]);
});

it('only links to active floors and clears this account without changing membership', async () => {
  ids.slice(0, 3).forEach(id => visit(id));
  visit(ids[0], 'other');
  vi.spyOn(kickedUserApi, 'check').mockImplementation(async ({ floor_id }) => ({ data: floor_id === ids[1] }));
  const details = vi.spyOn(floorApi, 'detail').mockImplementation(async ({ _id }) => {
    if (_id === ids[2]) throw new Error('removed');
    return { data: { _id, title: 'Current title', floor_display_hidden: true } };
  });
  const wrapper = render();
  await flushPromises();
  expect(details).toHaveBeenCalledTimes(2);
  expect(wrapper.findAll('li')).toHaveLength(1);
  expect(wrapper.text()).toContain('Current title');
  expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'Room', params: { floor_id: ids[0] } });
  await wrapper.get('button').trigger('click');
  expect(wrapper.find('section').exists()).toBe(false);
  expect(recentFloorIds('viewer')).toEqual([]);
  expect(recentFloorIds('other')).toEqual([ids[0]]);
  wrapper.unmount();
});
