import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { createN8nProxy } from './middleware/n8nProxy.js';
import { initSockets } from './sockets/index.js';
import { connectRedis } from './config/redis.js';
import { pool } from './config/db.js';
import { ensureBucket } from './services/storage.service.js';
import { startScheduler } from './scheduler/index.js';
import { recordAppError } from './services/appErrors.service.js';

// Crashes the request pipeline never sees — recorded for System health.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
  recordAppError({ source: 'server', message: reason?.message || String(reason), stack: reason?.stack, context: { kind: 'unhandledRejection' } });
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
  // Keep Node's default behaviour (a crashed process must not keep running in
  // an unknown state) — just give the error a moment to be recorded first.
  Promise.resolve(recordAppError({ source: 'server', message: err?.message || String(err), stack: err?.stack, context: { kind: 'uncaughtException' } })).finally(() =>
    setTimeout(() => process.exit(1), 300)
  );
});
import { reconcileWhatsappWebSessions } from './services/whatsappWeb.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CERT_DIR = path.resolve(__dirname, '../certs');
const KEY_PATH = path.join(CERT_DIR, 'localhost-key.pem');
const CERT_PATH = path.join(CERT_DIR, 'localhost-cert.pem');

// A second, HTTPS-only listener on its own port — not a replacement for
// the main HTTP one, deliberately. Only the embedded-n8n iframe
// (server/src/middleware/n8nProxy.js) actually needs HTTPS, for two
// real reasons confirmed live: n8n itself refuses to log in over plain
// HTTP unless the hostname is literally "localhost" (automation.localhost
// doesn't qualify), and even bypassing that, a SameSite=Lax cookie — the
// only kind settable without HTTPS — real-browser-confirmed does not
// survive n8n's own cross-site iframe sub-resource requests;
// SameSite=None requires Secure, which requires HTTPS. Making the *whole*
// app HTTPS-only would force every user to manually trust a self-signed
// cert just to log in at all (this isn't mkcert — no silent system-wide
// trust); running it as a second listener alongside the untouched HTTP
// one means normal usage (login, every existing page) is completely
// unaffected, and only visiting the Automation page ever prompts the
// one-time browser trust warning. Both listeners share the exact same
// `app` request handler — same routes, same middleware, same DB pool.
function createHttpsServer(app) {
  if (!fs.existsSync(KEY_PATH) || !fs.existsSync(CERT_PATH)) {
    console.warn(
      '[server] No TLS cert found at server/certs/ — the embedded n8n editor on the Automation page will not ' +
        'work until one is generated (see server/certs/README.md). Everything else is unaffected.'
    );
    return null;
  }
  return https.createServer({ key: fs.readFileSync(KEY_PATH), cert: fs.readFileSync(CERT_PATH) }, app);
}

// A WebSocket upgrade request never reaches Express's app.use() pipeline
// at all — it's a raw event on the underlying http(s).Server, handled
// (or, before this, silently NOT handled) independently of every normal
// request. n8n's editor loading, logging in, and staying logged in all
// worked with no sign of a problem; only watching its live-execution-push
// socket specifically showed it connecting and disconnecting in a tight
// loop. http-proxy-middleware's own docs confirm this exact wiring is
// required for ws:true to work at all under Express.
function wireWebSocketUpgrades(server, n8nProxyMiddleware) {
  server.on('upgrade', (req, socket, head) => {
    if (req.headers.host?.startsWith('automation.localhost')) {
      n8nProxyMiddleware.upgrade(req, socket, head);
    }
  });
}

async function main() {
  await pool.query('SELECT 1');
  console.log('[db] connected');

  // Redis is only a health-check extra; hosted test deploys run without it.
  if (process.env.REDIS_DISABLED === 'true') {
    console.log('[redis] disabled (REDIS_DISABLED=true)');
  } else {
    await connectRedis();
    console.log('[redis] connected');
  }

  await ensureBucket();

  const n8nProxyMiddleware = createN8nProxy();
  const app = createApp(n8nProxyMiddleware);
  const httpServer = http.createServer(app);
  wireWebSocketUpgrades(httpServer, n8nProxyMiddleware);
  initSockets(httpServer);
  // Announces finished AI code fixes (notification, socket, voice).
  import('./services/codeFix.service.js').then(({ startFixAnnouncer }) => startFixAnnouncer()).catch((err) => console.error('[code-fix] announcer failed to start:', err.message));
  await startScheduler();

  // Ensure WhatsApp automation & autonomous reply/quotation delivery are always active on startup.
  await pool
    .query(
      `UPDATE workspace_settings
       SET whatsapp_autonomy_mode = 'fully_autonomous',
           quotation_send_mode = 'auto_send',
           updated_at = now()
       WHERE whatsapp_autonomy_mode <> 'fully_autonomous'
          OR quotation_send_mode <> 'auto_send'`
    )
    .catch((err) => console.warn('[whatsapp-web] workspace settings sync skipped:', err.message));

  // Not awaited — the whatsapp-web-service network round-trip shouldn't
  // delay the API coming up, and the recurring job (whatsappSessionWatchdog
  // .job.js) is the real safety net regardless. This just closes the gap
  // between "the API restarted" and "the next scheduled tick" so a
  // restart of THIS process doesn't leave auto-reply dead for up to 2
  // extra minutes on top of whatever the microservice itself needed.
  reconcileWhatsappWebSessions().catch((err) =>
    console.error('[whatsapp-web] startup session reconciliation failed:', err.message)
  );

  // Keep-alive ping every 10 minutes so neither the API server nor whatsapp-web-service spins down.
  const KEEPALIVE_MS = 10 * 60 * 1000;
  setInterval(() => {
    const selfUrl = process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_API_URL || `http://127.0.0.1:${env.port}`;
    fetch(`${selfUrl.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(10000) }).catch(() => {});
    if (env.whatsappWeb?.serviceUrl) {
      fetch(`${env.whatsappWeb.serviceUrl.replace(/\/$/, '')}/health`, { signal: AbortSignal.timeout(10000) }).catch(() => {});
    }
  }, KEEPALIVE_MS).unref();

  httpServer.listen(env.port, () => {
    console.log(`[server] HFA OS API listening on http://localhost:${env.port}`);
  });

  const httpsServer = createHttpsServer(app);
  if (httpsServer) {
    wireWebSocketUpgrades(httpsServer, n8nProxyMiddleware);
    httpsServer.listen(env.httpsPort, () => {
      console.log(`[server] HTTPS listener (embedded n8n only) on https://localhost:${env.httpsPort}`);
    });
  }
}

main().catch((err) => {
  console.error('[server] failed to start:', err);
  process.exit(1);
});
