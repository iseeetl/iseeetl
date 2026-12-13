const express = require('express');
const path = require('node:path');
const { readFile, access } = require('node:fs/promises');

const { validBuild, idPattern, validateMap, validateManifest, digest, mainScript } = require('./editionRelease');

function selectEdition(config, floor, channel = 'latest') {
  validateMap(config);
  if (channel === 'stable') return config.pins[floor?.toLowerCase()] || config.stable;
  if (channel !== 'latest') throw new Error('Invalid floor channel');
  return config.latest;
}

function floorOf(req) {
  const match = /^\/floor\/([^/]+)/i.exec(req.path);
  if (match) {
    const id = decodeURIComponent(match[1]);
    return idPattern.test(id) ? id : null;
  }
  const id = req.query?.floor_id;
  return /^\/login\/?$/i.test(req.path) && typeof id === 'string' && idPattern.test(id) ? id : null;
}

// Mounted before the SPA fallback. The map is
// outside every public directory. A single atomic rename publishes a change.
function createFloorEditions({ releases, mapFile, readChannel = require('../services/floor/floorEdition').readFloorChannel }) {
  const router = express.Router();
  const entry = async (floor) => {
    const config = JSON.parse(await readFile(mapFile, 'utf8'));
    const channel = floor && floor !== 'home'
      ? await readChannel(floor.toLowerCase()) : 'latest';
    const build = selectEdition(config, floor, channel);
    const root = path.join(releases, build);
    const [html, manifest] = await Promise.all([
      readFile(path.join(root, 'index.html'), 'utf8'),
      readFile(path.join(root, 'vue3-build-manifest.json'), 'utf8'),
    ]);
    const meta = JSON.parse(manifest);
    validateManifest(meta, build);
    const main = mainScript(html, build);
    if (digest(html) !== meta.sha256['index.html'] || !meta.sha256[main]) throw new Error('Edition mismatch');
    await access(path.join(root, main));
    return { build, html };
  };
  const unavailable = (res) => res.status(503).set('Retry-After', '60')
    .type('text/plain').send('画面を読み込めません。しばらくしてから再試行してください。 / Silakan coba lagi nanti. / Please retry later.');

  router.get('/__ui/resolve/:floor', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const floor = req.params.floor;
    if (floor !== 'home' && !idPattern.test(floor)) return res.sendStatus(400);
    try {
      const { build } = await entry(floor);
      return res.json({ build });
    } catch { return unavailable(res); }
  });

  // Never serve a release's HTML under its asset URL. Old, immutable assets
  // remain available to already open tabs when the current pointer changes.
  router.use('/__ui/:build', (req, res, next) => {
    let relative;
    try { relative = decodeURIComponent(req.path); } catch { return res.sendStatus(400); }
    if (relative.includes('\\') || relative.split('/').some(part => part.startsWith('.')) ||
        !validBuild(req.params.build) ||
        !/^\/(?:assets\/|web-app-manifest\.js$|content\/)/.test(req.path)) return res.sendStatus(404);
    return express.static(path.join(releases, req.params.build), {
      immutable: true, maxAge: '1y', index: false, redirect: false,
    })(req, res, (error) => error ? next(error) : res.sendStatus(404));
  });

  router.use('/__ui', (_req, res) => res.sendStatus(404));
  router.get('/vue3-build-manifest.json', (_req, res) => res.sendStatus(404));

  router.get('*', async (req, res, next) => {
    if (/^\/(?:api|media|profile|socket\.io|__ui|assets|content)(?:\/|$)/i.test(req.path)) return next();
    if (req.path !== '/index.html' && !/^\/floor\//i.test(req.path) && /\.[^/]+$/.test(req.path)) return next();
    if (req.path !== '/index.html' && !req.accepts('html')) return res.sendStatus(406);
    res.set('Cache-Control', 'no-store');
    try {
      const { build, html } = await entry(floorOf(req));
      return res.set('X-UI-Edition', build).type('html').send(html);
    } catch { return unavailable(res); }
  });
  return router;
}

module.exports = { createFloorEditions, selectEdition, floorOf };
