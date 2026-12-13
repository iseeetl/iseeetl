const { readFile } = require('node:fs/promises');
const { activate } = require('../middlewares/editionRelease');

async function main() {
  const [file, expected, flag, ...rest] = process.argv.slice(2);
  if (!file || !expected || rest.length || (flag && flag !== '--change-stable')) {
    throw new Error('Usage: node scripts/activate-editions.js MAP CURRENT_SHA256|initial [--change-stable]');
  }
  const next = JSON.parse(await readFile(file));
  const hash = await activate(process.env.ISEEETL_UI_ROOT, next, expected, flag === '--change-stable');
  process.stdout.write(hash + '\n');
}

main().catch(error => {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
});
