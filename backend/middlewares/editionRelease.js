const path = require('node:path');
const fs = require('node:fs/promises');
const { createHash, randomUUID } = require('node:crypto');

const validBuild = (id) => typeof id === 'string' && /^[sl][1-9][0-9]{0,7}$/.test(id);
const idPattern = /^[0-9a-f]{24}$/i;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const check = (valid, message) => { if (!valid) throw new Error(message); };

function validateMap(map) {
  check(map && validBuild(map.latest) && map.latest.startsWith('l') &&
    validBuild(map.stable) && map.stable.startsWith('s') &&
    Object.keys(map).every(k => ['latest', 'stable', 'pins'].includes(k)) &&
    map.pins && typeof map.pins === 'object' && !Array.isArray(map.pins) &&
    Object.entries(map.pins).every(([id, build]) => idPattern.test(id) && id === id.toLowerCase() &&
      validBuild(build) && build.startsWith('s')), 'Invalid edition map');
}

function validateManifest(m, id) {
  check(m.schemaVersion === 1 && m.mode === 'production' && m.kind === 'release' &&
    m.edition === id && /^v\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(m.releaseTag) &&
    /^[0-9a-f]{40}$/.test(m.releaseCommit) && m.releaseId === [m.releaseTag, m.releaseCommit, id].join('@') &&
    m.sha256 && m.sha256['index.html'] && m.sha256['web-app-manifest.js'], 'Invalid release metadata');
}

function mainScript(html, id) {
  const main = /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(html)?.[1];
  const prefix = '/__ui/' + id + '/assets/';
  check(main?.startsWith(prefix) && /^[a-zA-Z0-9_.-]+\.js$/.test(main.slice(prefix.length)), 'Invalid entry script');
  return 'assets/' + main.slice(prefix.length);
}

async function verifyRelease(dir, id) {
  check(validBuild(id) && (await fs.lstat(dir)).isDirectory(), 'Invalid release directory');
  const manifestFile = 'vue3-build-manifest.json';
  const names = [];
  async function walk(folder) {
    for (const item of await fs.readdir(path.join(dir, folder), { withFileTypes: true })) {
      const file = path.posix.join(folder, item.name);
      if (item.isDirectory()) await walk(file);
      else {
        check(item.isFile(), 'Only regular files are allowed');
        if (file !== manifestFile) names.push(file);
      }
    }
  }
  await walk('');
  const meta = JSON.parse(await fs.readFile(path.join(dir, manifestFile)));
  validateManifest(meta, id);
  check(names.length === Object.keys(meta.sha256).length, 'Unexpected files or missing files');
  for (const name of names) {
    check(digest(await fs.readFile(path.join(dir, name))) === meta.sha256[name], 'Release checksum mismatch');
  }
  const html = await fs.readFile(path.join(dir, 'index.html'), 'utf8');
  check(meta.sha256[mainScript(html, id)], 'Missing entry script');
  const prefix = '/__ui/' + id + '/';
  for (const [, url] of html.matchAll(/(?:src|href)="(\/__ui\/[^"]+)"/g)) {
    check(url.startsWith(prefix) && meta.sha256[url.slice(prefix.length)], 'Invalid asset reference');
  }
}

// The operator stages each new directory exactly once. Activation never rewrites a build.
async function activate(root, next, expected, allowStable = false) {
  validateMap(next);
  check(path.isAbsolute(root), 'Use an absolute edition root');
  const lock = path.join(root, '.activate');
  const file = path.join(root, 'channel-map.json');
  const temp = path.join(root, '.map-' + randomUUID());
  await fs.mkdir(lock);
  try {
    const current = await fs.readFile(file).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    check((current ? digest(current) : 'initial') === expected, 'Map changed since review');
    if (current && !allowStable) {
      const previous = JSON.parse(current);
      validateMap(previous);
      check(previous.stable === next.stable && require('node:util').isDeepStrictEqual(previous.pins, next.pins),
        'Stable assignments require explicit approval');
    }
    const ids = new Set([next.latest, next.stable, ...Object.values(next.pins)]);
    for (const id of ids) await verifyRelease(path.join(root, 'releases', id), id);
    const data = JSON.stringify(next) + '\n';
    await fs.writeFile(temp, data, { flag: 'wx', mode: 0o600 });
    await fs.rename(temp, file);
    return digest(data);
  } finally {
    await fs.rm(temp, { force: true });
    await fs.rmdir(lock);
  }
}

module.exports = { validBuild, idPattern, digest, validateMap, validateManifest, mainScript, verifyRelease, activate };
