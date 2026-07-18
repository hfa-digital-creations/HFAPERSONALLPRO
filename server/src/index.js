import http from 'node:http';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { initSockets } from './sockets/index.js';
import { connectRedis } from './config/redis.js';
import { pool } from './config/db.js';
import { ensureBucket } from './services/storage.service.js';
import { startScheduler } from './scheduler/index.js';

async function main() {
  await pool.query('SELECT 1');
  console.log('[db] connected');

  await connectRedis();
  console.log('[redis] connected');

  await ensureBucket();

  const app = createApp();
  const httpServer = http.createServer(app);
  initSockets(httpServer);
  await startScheduler();

  httpServer.listen(env.port, () => {
    console.log(`[server] HFA OS API listening on http://localhost:${env.port}`);
  });
}

main().catch((err) => {
  console.error('[server] failed to start:', err);
  process.exit(1);
});
