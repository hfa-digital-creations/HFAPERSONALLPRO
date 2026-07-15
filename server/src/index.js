import http from 'node:http';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { initSockets } from './sockets/index.js';
import { connectRedis } from './config/redis.js';
import { pool } from './config/db.js';
import { startWhisperServer, stopWhisperServer } from './services/voice.service.js';
import { ensureBucket } from './services/storage.service.js';

async function main() {
  await pool.query('SELECT 1');
  console.log('[db] connected');

  await connectRedis();
  console.log('[redis] connected');

  await ensureBucket();

  await startWhisperServer();

  const app = createApp();
  const httpServer = http.createServer(app);
  initSockets(httpServer);

  httpServer.listen(env.port, () => {
    console.log(`[server] HFA OS API listening on http://localhost:${env.port}`);
  });

  // Under `node --watch`, restarts reuse the already-running whisper-server
  // (see pingWhisperServer check) rather than killing it here — only tear it
  // down on a real process exit.
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      stopWhisperServer();
      process.exit(0);
    });
  }
}

main().catch((err) => {
  console.error('[server] failed to start:', err);
  process.exit(1);
});
