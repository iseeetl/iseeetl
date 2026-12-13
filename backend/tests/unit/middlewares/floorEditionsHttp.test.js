jest.mock('node:fs/promises', () => ({ readFile: jest.fn(), access: jest.fn() }));

const fs = require('node:fs/promises');
const express = require('express');
const request = require('supertest');
const { createFloorEditions } = require('../../../middlewares/floorEditions');

const id = 'abcdef0123456789abcdef01';
const config = { latest: 'l3', stable: 's1', pins: { [id]: 's1' } };
const path = '/floor/' + id + '/room/abcdef0123456789abcdef02';
const makeApp = () => {
  const app = express();
  app.use(createFloorEditions({ releases: '/builds', mapFile: '/private/pointers.json', readChannel: async () => 'stable' }));
  app.use((_req, res) => res.status(200).send('fallback'));
  return app;
};

beforeEach(() => {
  fs.access.mockResolvedValue(undefined);
  fs.readFile.mockImplementation(async (file) => {
    if (file === '/private/pointers.json') return JSON.stringify(config);
    const edition = file.split('/')[2];
    const html = '<script type="module" src="/__ui/' + edition + '/assets/index.js"></script>';
    const releaseCommit = 'a'.repeat(40);
    return file.endsWith('.json') ? JSON.stringify({
      schemaVersion: 1, mode: 'production', kind: 'release', releaseTag: 'v1.0.0', releaseCommit,
      edition, releaseId: 'v1.0.0@' + releaseCommit + '@' + edition,
      sha256: { 'index.html': require('../../../middlewares/editionRelease').digest(html),
        'web-app-manifest.js': 'ok', 'assets/index.js': 'ok' },
    }) : html;
  });
});

test('uses the same edition for a deep link, a login target, and SPA resolution', async () => {
  const app = makeApp();
  for (const url of [path + '?activity=other', '/login?floor_id=' + id, path + '/join']) {
    const response = await request(app).get(url).set('Accept', 'text/html');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-ui-edition']).toBe('s1');
    expect(response.text).toContain('/__ui/s1/assets/');
  }
  expect((await request(app).get('/__ui/resolve/' + id)).body).toEqual({ build: 's1' });
  expect((await request(app).get('/__ui/resolve/home')).body).toEqual({ build: 'l3' });
});

test('does not serve another edition if the pinned entry script is missing', async () => {
  fs.access.mockRejectedValueOnce(new Error('missing file'));
  const response = await request(makeApp()).get(path).set('Accept', 'text/html');
  expect(response.status).toBe(503);
  expect(response.text).not.toContain('fallback');
  expect(response.headers['cache-control']).toBe('no-store');
});

test('rejects malformed metadata and a broken assignment rather than falling back', async () => {
  const app = makeApp();
  fs.readFile.mockResolvedValueOnce('{');
  expect((await request(app).get('/__ui/resolve/' + id)).status).toBe(503);
  fs.readFile.mockResolvedValueOnce(JSON.stringify(config))
    .mockResolvedValueOnce('<script type="module" src="/__ui/l3/assets/index.js"></script>')
    .mockResolvedValueOnce(JSON.stringify({ releaseId: 'edition-s1' }));
  expect((await request(app).get(path).set('Accept', 'text/html')).status).toBe(503);
  expect((await request(app).get('/__ui/resolve/bad-id')).status).toBe(400);
  expect((await request(app).get('/__ui/s1/index.html')).status).toBe(404);
});

test('leaves APIs and common files to the host application', async () => {
  const app = makeApp();
  for (const url of ['/api/users', '/media/test', '/profile/test', '/shortcut-manifest.json', '/socket.io/']) {
    expect((await request(app).get(url)).text).toBe('fallback');
  }
  expect(fs.readFile).not.toHaveBeenCalled();
});

test('resolves the saved floor channel on each navigation without affecting the home page', async () => {
  const readChannel = jest.fn().mockResolvedValueOnce('stable').mockResolvedValueOnce('latest');
  const app = express();
  app.use(createFloorEditions({ releases: '/builds', mapFile: '/private/pointers.json', readChannel }));
  const map = JSON.stringify({ latest: 'l4', stable: 's3', pins: { [id]: 's2' } });
  for (const [url, build] of [[path, 's2'], ['/login?floor_id=' + id, 'l4'], ['/', 'l4']]) {
    fs.readFile.mockResolvedValueOnce(map);
    const response = await request(app).get(url).set('Accept', 'text/html');
    expect(response.headers['x-ui-edition']).toBe(build);
  }
  expect(readChannel).toHaveBeenCalledTimes(2);
  readChannel.mockRejectedValueOnce(new Error('unavailable'));
  fs.readFile.mockResolvedValueOnce(map);
  expect((await request(app).get('/__ui/resolve/' + id)).status).toBe(503);
});
