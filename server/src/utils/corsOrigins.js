import { env } from '../config/env.js';
import { publicBaseUrl } from '../services/publicMedia.service.js';

/**
 * Shared by app.js (HTTP CORS) and sockets/index.js (Socket.io CORS) so the
 * two allow-lists can never drift apart.
 */
export function buildAllowedOrigins() {
  const allowedOrigins = [env.clientUrl];
  const publicOrigin = publicBaseUrl();
  if (publicOrigin) allowedOrigins.push(publicOrigin);
  for (const o of (process.env.CORS_ORIGINS || '').split(',')) {
    if (o.trim()) allowedOrigins.push(o.trim().replace(/\/$/, ''));
  }
  if (env.nodeEnv === 'development') {
    allowedOrigins.push('http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175');
  }
  return allowedOrigins;
}

/**
 * Cloudflare Pages gives every deployment its own `<hash>.<project>.pages.dev`
 * preview URL, not just the production `<project>.pages.dev` alias listed in
 * CORS_ORIGINS — without this, the site was blocked by its own API the moment
 * it was opened from a preview deployment link instead of the production one.
 */
export function isOriginAllowed(origin, allowedOrigins) {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  if (origin === publicBaseUrl()) return true; // the Cloudflare tunnel address, which can change while running
  let originHost;
  try {
    originHost = new URL(origin).hostname;
  } catch {
    return false;
  }
  return allowedOrigins.some((allowed) => {
    if (!allowed.endsWith('.pages.dev')) return false;
    try {
      return originHost.endsWith(`.${new URL(allowed).hostname}`);
    } catch {
      return false;
    }
  });
}
