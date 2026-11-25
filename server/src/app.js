import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { apiRouter } from './routes/index.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { publicBaseUrl } from './services/publicMedia.service.js';

// The app build the server itself serves on its public address (ngrok / a
// real domain), so links sent to clients — e.g. AI sales-call links — open on
// their phones. Built by `npm run build:public` in client/ (same-origin API).
const PUBLIC_APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist-public');

// Created once and passed in (not built inside createApp()) — index.js
// needs this exact same instance to wire server.on('upgrade', ...) on
// both HTTP servers it creates. A WebSocket upgrade request bypasses
// Express's normal middleware pipeline entirely (it's a raw
// httpServer-level 'upgrade' event, never reaches app.use() at all), a
// real bug caught live: n8n's editor loaded, logged in, and stayed
// logged in correctly, but its live-execution-push WebSocket connected
// and disconnected in a tight loop for as long as it was watched,
// because nothing ever routed the upgrade request anywhere.
export function createApp(n8nProxyMiddleware) {
  const app = express();

  // Host-based, not path-based (see n8nProxy.js for the full history of
  // why). Every request whose Host header is automation.localhost, on
  // any path, is n8n's — full passthrough, checked before the normal
  // app so nothing else (helmet's CSP/X-Frame-Options, express.json's
  // body consumption, the /api router) ever touches it. No auth check
  // here — n8n's own real login is the gate (see n8nProxy.js).
  app.use(cookieParser());
  app.use((req, res, next) => {
    if (req.hostname === 'automation.localhost') {
      return n8nProxyMiddleware(req, res, next);
    }
    next();
  });

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          // blob: — the call screen loads its microphone AudioWorklet from a blob URL.
          scriptSrc: ["'self'", 'blob:'],
          styleSrc: ["'self'", 'https:', "'unsafe-inline'"],
          fontSrc: ["'self'", 'https:', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          mediaSrc: ["'self'", 'blob:', 'data:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          workerSrc: ["'self'", 'blob:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'self'"],
        },
      },
    })
  );

  const allowedOrigins = [env.clientUrl];
  // The app served on the public address calls the API from that origin.
  const publicOrigin = publicBaseUrl();
  if (publicOrigin) allowedOrigins.push(publicOrigin);
  // Extra hosted front ends (e.g. the Cloudflare Pages site), comma-separated.
  for (const o of (process.env.CORS_ORIGINS || '').split(',')) {
    if (o.trim()) allowedOrigins.push(o.trim().replace(/\/$/, ''));
  }
  if (env.nodeEnv === 'development') {
    allowedOrigins.push('http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175');
  }

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Not allowed by CORS'));
        }
      },
      credentials: true,
      // In-page media (call recordings, reels) is sent as plain binary so
      // download managers like IDM don't hijack it; the real type rides here.
      exposedHeaders: ['X-Media-Type'],
    })
  );
  // `verify` stashes the exact raw bytes onto req.rawBody alongside the
  // normal parsed req.body — needed by the Meta webhook route to compute
  // an HMAC signature over what Meta actually sent (the parsed/
  // re-serialized JSON isn't guaranteed byte-identical). Harmless no-op
  // for every other route, which never reads req.rawBody.
  app.use(express.json({ limit: '5mb', verify: (req, res, buf) => { req.rawBody = buf; } }));
  app.use(morgan(env.nodeEnv === 'development' ? 'dev' : 'combined'));

  app.use('/api', apiRouter);

  // Public app (see PUBLIC_APP_DIR): static files, then any other page path → index.html.
  if (existsSync(path.join(PUBLIC_APP_DIR, 'index.html'))) {
    app.use(express.static(PUBLIC_APP_DIR, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/|socket\.io\/).*/, (req, res) => res.sendFile(path.join(PUBLIC_APP_DIR, 'index.html')));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
