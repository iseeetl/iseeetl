// Spawned with an isolated environment and a disposable loopback database.
const path = require('node:path');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');

async function serve() {
  assert(process.send && /^mongodb:\/\/127\.0\.0\.1:\d+\/editions$/.test(process.env.DB_CONNECT));
  const load = createRequire(path.resolve(process.cwd(), 'package.json'));
  const config = load('./bootstrap/runtimeConfig').loadRuntimeConfig();
  assert(!Object.values(config.capabilities).some(Boolean));
  await load('mongoose').connect(process.env.DB_CONNECT);
  const { server, io } = load('./bootstrap/createServer').createServer({ config });
  server.listen(Number(process.env.PORT), '127.0.0.1', () => process.send('listening'));
  process.once('message', async () => {
    io.close();
    server.closeAllConnections();
    await load('mongoose').disconnect();
    process.exit(0);
  });
}

serve().catch(error => {
  console.error(error.message);
  process.exit(1);
});
