const { selectEdition, floorOf } = require('../../../middlewares/floorEditions');

const pin = 'abcdef0123456789abcdef01';
const other = 'abcdef0123456789abcdef02';
const config = { latest: 'l2', stable: 's1', pins: { [pin]: 's1' } };

describe('production floor editions', () => {
  test.each(['', '/room/r', '/room/r/post/p', '/room/r/join', '/room/r/invite/i', '/invite/i'])(
    'selects a floor from the path even with misleading query parameters %s', (suffix) => {
      const floor = floorOf({ path: '/floor/' + pin + suffix, query: { floor_id: other } });
      expect(selectEdition(config, floor, 'stable')).toBe('s1');
    }
  );

  test('uses the floor login target, handling case differences', () => {
    expect(selectEdition(config, floorOf({ path: '/login', query: { floor_id: pin.toUpperCase() } }), 'stable')).toBe('s1');
    expect(floorOf({ path: '/login', query: { floor_id: [pin, other] } })).toBeNull();
    expect(floorOf({ path: '/', query: { floor_id: pin } })).toBeNull();
  });

  test('keeps a pin across independent updates and rollback', () => {
    for (const latest of ['l1', 'l2', 'l3', 'l1']) {
      const next = { ...config, latest };
      expect(selectEdition(next, other)).toBe(latest);
      expect(selectEdition(next, null)).toBe(latest);
      expect(selectEdition(next, pin, 'stable')).toBe('s1');
    }
  });

  test.each([{}, { pins: [] }, { pins: null }, { pins: { [pin]: '../x' } }, { pins: { bad: 's2' } },
    { latest: '1/other' }, { latest: 'a'.repeat(100) }])('rejects a broken map %p', (patch) => {
    expect(() => selectEdition(Object.keys(patch).length ? { ...config, ...patch } : {}, pin)).toThrow();
  });
});
