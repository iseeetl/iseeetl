const path = require('node:path');
const fs = require('node:fs/promises');
const { verifyRelease, validBuild } = require('../middlewares/editionRelease');

// A legacy server only knows DIST_PATH. Preserve lazy imports in already open tabs.
async function exportAssets(root, output, ids) {
  if (!path.isAbsolute(root) || !path.isAbsolute(output) || !ids.length || !ids.every(validBuild)) {
    throw new Error('Supply absolute paths and reviewed edition IDs');
  }
  await fs.mkdir(output);
  for (const id of ids) {
    const source = path.join(root, 'releases', id);
    await verifyRelease(source, id);
    const dest = path.join(output, id);
    await fs.mkdir(dest);
    for (const name of ['assets', 'content', 'web-app-manifest.js']) {
      await fs.cp(path.join(source, name), path.join(dest, name), { recursive: true });
    }
  }
}

if (require.main === module) {
  const [output, ...ids] = process.argv.slice(2);
  exportAssets(process.env.ISEEETL_UI_ROOT, output, ids).catch(error => {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  });
}

module.exports = { exportAssets };
