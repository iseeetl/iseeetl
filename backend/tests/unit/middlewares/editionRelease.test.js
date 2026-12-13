const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { activate, digest } = require('../../../middlewares/editionRelease');
const { selectEdition } = require('../../../middlewares/floorEditions');

const floor = 'abcdef0123456789abcdef01';
const initial = { latest: 'l1', stable: 's2', pins: { [floor]: 's1' } };
let root;
const file = (...parts) => path.join(root, 'releases', ...parts);
const readMap = () => fs.readFile(path.join(root, 'channel-map.json'), 'utf8').then(JSON.parse);

async function fixture(id) {
  const releaseCommit = 'b'.repeat(40);
  const contents = {
    'index.html': '<script type="module" src="/__ui/' + id + '/assets/main.js"></script>',
    'assets/main.js': 'import("./later.js")', 'assets/later.js': 'export default 1',
    'web-app-manifest.js': 'void 0',
  };
  await fs.mkdir(file(id, 'assets'), { recursive: true });
  const sha256 = {};
  for (const [name, data] of Object.entries(contents)) {
    await fs.writeFile(file(id, name), data);
    sha256[name] = digest(data);
  }
  await fs.writeFile(file(id, 'vue3-build-manifest.json'), JSON.stringify({
    schemaVersion: 1, kind: 'release', mode: 'production', releaseCommit, releaseTag: 'v1.0.0',
    releaseId: 'v1.0.0@' + releaseCommit + '@' + id, edition: id, sha256,
  }));
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'edition-unit-'));
  await Promise.all(['s1', 's2', 'l1', 'l2'].map(fixture));
});
afterEach(async () => fs.rm(root, { recursive: true, force: true }));

test('updates latest and restores it without moving pinned or other stable floors', async () => {
  const before = await activate(root, initial, 'initial');
  const next = { ...initial, latest: 'l2' };
  const after = await activate(root, next, before);
  const map = await readMap();
  expect(selectEdition(map, floor, 'stable')).toBe('s1');
  expect(selectEdition(map, floor, 'latest')).toBe('l2');
  expect(selectEdition(map, 'f'.repeat(24), 'stable')).toBe('s2');
  await expect(activate(root, initial, before)).rejects.toThrow('Map changed');
  expect(await readMap()).toEqual(next);
  expect(await activate(root, initial, after)).toBe(before);
});

test('requires explicit stable changes, including removal of an existing pin', async () => {
  const before = await activate(root, initial, 'initial');
  const next = { ...initial, pins: {} };
  await expect(activate(root, next, before)).rejects.toThrow('explicit approval');
  await expect(activate(root, { ...initial, stable: 's1' }, before)).rejects.toThrow('explicit approval');
  await activate(root, next, before, true);
  expect(await readMap()).toEqual(next);
});

test.each([
  ['missing lazy chunk', () => fs.unlink(file('l2', 'assets/later.js'))],
  ['corrupt pin', () => fs.appendFile(file('s1', 'index.html'), 'changed')],
  ['incorrect metadata', () => fs.copyFile(file('l1', 'vue3-build-manifest.json'), file('l2', 'vue3-build-manifest.json'))],
  ['unexpected file', () => fs.writeFile(file('l2', 'extra'), 'extra')],
  ['symbolic link', () => fs.symlink(file('s1', 'index.html'), file('l2', 'assets/link'))],
])('rejects %s before publishing the map', async (_name, damage) => {
  const before = await activate(root, initial, 'initial');
  await damage();
  await expect(activate(root, { ...initial, latest: 'l2' }, before)).rejects.toThrow();
  expect(await readMap()).toEqual(initial);
});

test('does not race an active publisher', async () => {
  await fs.mkdir(path.join(root, '.activate'));
  await expect(activate(root, initial, 'initial')).rejects.toMatchObject({ code: 'EEXIST' });
  await expect(readMap()).rejects.toMatchObject({ code: 'ENOENT' });
});
