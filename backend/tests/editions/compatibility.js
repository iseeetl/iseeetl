const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fork, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const { chromium } = require('playwright-core');
const { activate } = require('../../middlewares/editionRelease');
const { createUserToken } = require('../integration/_helpers/auth');

const current = path.resolve(__dirname, '../..');
const git = (...args) => execFileSync('git', args, { cwd: current, encoding: 'utf8' }).trim();

async function prepare(root, baseline) {
  assert(/^[a-f0-9]{40}$/.test(baseline), 'Supply a trusted full baseline commit');
  const old = path.join(root, 'backend');
  const archive = path.join(root, 'base.tar');
  git('-C', '..', 'archive', '--format=tar', '-o', archive, baseline, '--', 'backend', 'frontend', 'LICENSES');
  execFileSync('tar', ['-xf', archive, '-C', root]);
  const lock = async dir => JSON.parse(await fs.readFile(path.join(dir, 'package-lock.json'))).packages;
  const deps = await lock(current);
  for (const [name, info] of Object.entries(await lock(old))) {
    if (name && !info.dev) assert.equal(deps[name]?.version, info.version, 'Runtime dependency changed: ' + name);
  }
  await fs.symlink(path.join(current, 'node_modules'), path.join(old, 'node_modules'), 'dir');
  const oldUI = path.join(root, 'frontend');
  assert.deepEqual(await lock(oldUI), await lock(path.resolve(current, '../frontend')), 'Frontend dependencies changed');
  await fs.symlink(path.resolve(current, '../frontend/node_modules'), path.join(oldUI, 'node_modules'), 'dir');
  const { buildFrontend } = await import(pathToFileURL(path.join(oldUI, 'scripts/vue3-build.mjs')));
  await buildFrontend({
    mode: 'production', releaseId: 'baseline-' + baseline, outDir: path.join(root, 'common'),
    loadEnvironment: () => ({ VITE_APP_NAME: 'Timeline', VITE_APP_URL: '' }),
  });
  return old;
}

async function build(root, previousStable) {
  const { buildFrontend } = await import(pathToFileURL(path.resolve(current, '../frontend/scripts/vue3-build.mjs')));
  const commit = git('rev-parse', 'HEAD');
  // Synthetic test artifacts are never installed outside this temporary directory.
  const directory = path.join(root, 'ui', 'releases');
  const stable = previousStable
    ? JSON.parse(await fs.readFile(path.join(previousStable, 'vue3-build-manifest.json'))).edition : 's1';
  assert(typeof stable === 'string' && /^s[1-9][0-9]{0,7}$/.test(stable));
  await fs.mkdir(directory, { recursive: true });
  for (const edition of [stable, 'l1', 'l2']) {
    const outDir = path.join(directory, edition);
    if (edition === stable && previousStable) {
      await fs.cp(previousStable, outDir, { recursive: true });
      continue;
    }
    await buildFrontend({
      mode: 'production', kind: 'release', releaseTag: 'v0.0.0-test', releaseCommit: commit,
      releaseId: ['v0.0.0-test', commit, edition].join('@'), edition, outDir,
      loadEnvironment: () => ({ VITE_APP_NAME: 'Timeline', VITE_APP_URL: '' }),
    });
  }
  return stable;
}

async function run(root, mongo) {
  const old = await prepare(root, process.argv[2]);
  const stableId = await build(root, process.argv[3]);
  const dualBaseline = require('node:fs').existsSync(path.join(old, 'middlewares/editionRelease.js'));
  const ui = path.join(root, 'ui');
  const media = path.join(root, 'media');
  const profile = path.join(root, 'profile');
  await fs.mkdir(media);
  await fs.mkdir(profile);
  const reserve = require('node:net').createServer();
  reserve.listen(0, '127.0.0.1');
  await once(reserve, 'listening');
  const port = reserve.address().port;
  await new Promise(resolve => reserve.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const random = () => randomBytes(32).toString('hex');
  const env = {
    ...Object.fromEntries(require('../../config/featureFlags').EXTERNAL_FLAG_NAMES.map(key => [key, 'false'])),
    NODE_ENV: 'production', PORT: String(port), VUE_APP_APPURL: origin, CORS_ALLOWED_ORIGINS: origin,
    JWT_SECRET: random(), GUEST_JWT_SECRET: random(), GUEST_REFRESH_SECRET: random(),
    MEDIA_PATH: media, PROFILE_PATH: profile, DIST_PATH: path.join(root, 'common'),
    DB_CONNECT: mongo.getUri('editions'), PATH: process.env.PATH,
  };
  let child;
  let browser;
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode) return;
    const ended = once(child, 'exit');
    const timer = setTimeout(() => child.kill('SIGKILL'), 10000);
    try {
      child.send('stop');
      assert.equal((await ended)[0], 0);
    } finally { clearTimeout(timer); }
  }
  async function start(dir) {
    await stop();
    child = fork(path.join(__dirname, 'server.js'), [], {
      cwd: dir, env: (dir === current || dualBaseline) ? { ...env, ISEEETL_UI_ROOT: ui } : env,
    });
    const signal = AbortSignal.timeout(30000);
    const ready = await Promise.race([once(child, 'message', { signal }), once(child, 'exit', { signal })]);
    assert.equal(ready[0], 'listening');
  }
  try {
    await mongoose.connect(env.DB_CONNECT);
    const User = require('../../models/User');
    const Floor = require('../../models/Floor');
    const Room = require('../../models/Room');
    const owner = await User.create({ username: 'Owner', role: 'Editor', lang: 'ja' });
    const other = await User.create({ username: 'Other', role: 'Editor', lang: 'ja' });
    const floor = await Floor.create({ title: 'Exchange', user: owner.id, lang: 'ja', floor_display_hidden: true });
    const general = await Floor.create({ title: 'General', user: owner.id, lang: 'ja' });
    const createRoom = (f, privateRoom = false) => Room.create({
      title: privateRoom ? 'Private' : 'Talk', user: owner.id, floor: f.id, lang: 'ja',
      private_room: privateRoom, member_only: privateRoom,
    });
    const room = await createRoom(floor);
    const restricted = await createRoom(floor, true);
    await createRoom(general);
    const shared = { floor_id: floor.id, room_id: room.id };
    const payload = { ...shared, floor_title: floor.title, room_title: room.title, guest_name: 'Visitor',
      lang: 'ja', target_langs: [], room_tags: [], animation: null, keyup: '' };
    const post = async (route, data, headers = {}, expected = 200) => {
      const response = await fetch(origin + '/api/' + route, {
        method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(data),
      });
      const result = await response.json();
      assert.equal(response.status, expected, route + ' ' + response.status + ' ' + result.error?.code);
      return result;
    };
    const save = (user, patch, status) => post('floor/update', {
      _id: floor.id, title: floor.title, description: 'Example', lang: 'ja', image_name: null,
      floor_display_hidden: true, target_langs: [], ...patch,
    }, { Authorization: 'Bearer ' + createUserToken(user, env.JWT_SECRET) }, status);

    browser = await chromium.launch({ channel: 'chrome' });
    const map = { latest: 'l1', stable: stableId, pins: { [floor.id]: stableId } };
    let hash = await activate(ui, map, 'initial');
    await start(old);
    if (dualBaseline) await save(owner, { ui_channel: 'stable' });
    const legacyPage = await open(floor, dualBaseline ? stableId : '', 'ja-JP');
    const visitor = await post('guest/bootstrap', { guest_name: 'Visitor', lang: 'ja' });
    const auth = { 'x-guest-token': visitor.guest_token };
    const first = await post('chat/guest/post', { ...payload, content: 'Before' }, auth);
    assert(first._id);
    console.log('PASS baseline post');
    await start(current);
    await save(other, { ui_channel: 'stable' }, 403);
    await save(owner, { ui_channel: 'stable' });
    await save(owner, {});
    assert.equal((await Floor.findById(floor.id)).ui_channel, 'stable');
    assert.equal((await post('chat/guest/detail', { post_id: first._id }, auth))._id, first._id);
    const denied = await post('chat/guest', { ...shared, room_id: restricted.id, from: null, to: null }, auth, 403);
    assert.equal(denied.error.code, 'FORBIDDEN');
    console.log('PASS upgrade, existing session, old floor form, permissions');

    async function open(f, edition, locale) {
      const page = await browser.newPage({ locale, viewport: { width: 390, height: 844 } });
      await page.route('**/*', route => new URL(route.request().url()).origin === origin
        ? route.continue() : route.abort());
      page.setDefaultTimeout(12000);
      const response = await page.goto(origin + '/floor/' + f.id);
      assert.equal(response.headers()['x-ui-edition'] || '', edition);
      await page.locator('main a[href*="/room/"]').first().waitFor();
      assert.equal(await page.locator('#room-name-filter').count(), edition.startsWith('l') ? 1 : 0);
      return page;
    }
    const stable = await open(floor, stableId, 'id-ID');
    const latest = await open(general, 'l1', 'ja-JP');
    await latest.locator('#room-name-filter').fill('Talk');
    const newer = { ...map, latest: 'l2' };
    hash = await activate(ui, newer, hash);
    const newPage = await open(general, 'l2', 'ja-JP');
    const stableAfter = await open(floor, stableId, 'id-ID');
    assert.equal(await latest.locator('#room-name-filter').inputValue(), 'Talk');
    const fromTab = async (page, route, body) => page.evaluate(async ({ url, data, headers }) => {
      const res = await fetch(url, {
        method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Guest API status ' + res.status);
      return res.json();
    }, { url: '/api/chat/guest' + route, data: body, headers: auth });
    const second = await fromTab(stable, '/post', { ...payload, content: 'After' });
    assert(second._id);
    const reply = await fromTab(newPage, '/reply', { ...payload, post_id: second._id, content: 'Reply' });
    assert.equal(reply.replies.length, 1);
    const verify = async page => {
      const list = await fromTab(page, '', { ...shared, from: null, to: null });
      assert.deepEqual(list.map(item => item._id).sort(), [first._id, second._id].sort());
      const detail = await fromTab(page, '/detail', { post_id: second._id });
      assert.equal(detail.content, 'After');
      assert.deepEqual(detail.replies.map(item => item.content), ['Reply']);
    };
    for (const page of [legacyPage, stable, latest, newPage, stableAfter]) await verify(page);
    console.log('PASS two editions, old tabs, new post and reply');
    await activate(ui, map, hash);
    await open(general, 'l1', 'ja-JP');
    if (!dualBaseline) {
      await require('../../scripts/export-edition-assets').exportAssets(ui,
        path.join(root, 'common', '__ui'), [stableId, 'l1', 'l2']);
    }
    await start(old);
    for (const id of [stableId, 'l1', 'l2']) {
      const script = await fetch(origin + '/__ui/' + id + '/web-app-manifest.js');
      assert.equal(script.status, 200);
      assert.match(script.headers.get('content-type'), /javascript/);
    }
    await open(floor, dualBaseline ? stableId : '', 'id-ID');
    for (const page of [legacyPage, stable, latest, newPage]) await verify(page);
    await save(owner, {});
    assert.equal((await Floor.findById(floor.id)).ui_channel, 'stable');
    await stable.locator('main a[href*="/room/"]').first().click();
    await stable.getByText('After', { exact: true }).first().waitFor();
    const third = await fromTab(stable, '/post', { ...payload, content: 'Rollback' });
    assert(third._id);
    await start(current);
    await open(floor, stableId, 'id-ID');
    assert.equal((await post('chat/guest/detail', { post_id: third._id }, auth)).content, 'Rollback');
    assert.equal((await Floor.findById(floor.id)).floor_display_hidden, true);
    for (const [route, expected] of [
      ['/floor/' + floor.id + '/room/' + room.id + '?activity=example', stableId],
      ['/login?floor_id=' + floor.id, stableId], ['/floor/' + general.id, 'l1'],
    ]) {
      const response = await fetch(origin + route, { headers: { Accept: 'text/html' } });
      assert.equal(response.headers.get('x-ui-edition'), expected);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
    assert.equal((await fetch(origin + '/__ui/l2/web-app-manifest.js')).status, 200);
    assert.equal((await fetch(origin + '/__ui/l2/vue3-build-manifest.json')).status, 404);
    env.ACTIVITY_NOTIFICATIONS_ENABLED = 'true';
    await start(current);
    await require('./continuity').checkContinuity(browser, origin, owner, process.argv[3] ? 'latest' : 'stable');
    await fs.writeFile(path.join(ui, 'channel-map.json'), '{}');
    const unavailable = await fetch(origin + '/floor/' + floor.id);
    assert.equal(unavailable.status, 503);
    console.log('PASS rollback, retained data, renewed upgrade');
  } finally {
    try {
      if (browser) {
        try {
          await Promise.all(browser.contexts().map(context => context.close()));
        } finally { await browser.close(); }
      }
    } finally {
      try { await stop(); } finally { await mongoose.disconnect(); }
    }
  }
}

async function main() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'edition-test-'));
  let mongo;
  try {
    mongo = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1', args: ['--nounixsocket'] } });
    await run(root, mongo);
  } finally {
    await mongo?.stop();
    await fs.rm(root, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
