import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { syncPagesOrigin } from './pagesOrigin.service.js';

/**
 * Short-lived, signed public links to a stored file — Instagram's
 * publishing API fetches the image/video from a public URL, so posts made
 * by the AI content agent are served through these. The base is
 * PUBLIC_BASE_URL (the hosted Cloudflare Pages site), else the Cloudflare tunnel.
 */
const sign = (data) => crypto.createHmac('sha256', env.jwt.accessSecret).update(data).digest('base64url');

// The app's public address is Cloudflare: PUBLIC_BASE_URL (a fixed domain
// on a named Cloudflare Tunnel), or else the running cloudflared quick
// tunnel's *.trycloudflare.com address, read from its local metrics
// endpoint (start it with `--metrics 127.0.0.1:20241`). The quick-tunnel
// address changes when cloudflared restarts, so it is re-read every 20s —
// new call links, media links and CORS always use the current one.
// ngrok is no longer used for any of these.
const QUICK_TUNNEL_METRICS = process.env.CLOUDFLARED_METRICS || '127.0.0.1:20241';
let quickTunnelUrl = null;

async function refreshQuickTunnel() {
  try {
    const res = await fetch(`http://${QUICK_TUNNEL_METRICS}/quicktunnel`, { signal: AbortSignal.timeout(3000) });
    const { hostname } = await res.json();
    const next = hostname ? `https://${hostname}` : null;
    if (next !== quickTunnelUrl) {
      console.log(`[public-url] Cloudflare tunnel address: ${next || '(none)'}`);
      if (next) syncPagesOrigin(next);
    }
    quickTunnelUrl = next;
  } catch {
    if (quickTunnelUrl) console.log('[public-url] Cloudflare tunnel is not running');
    quickTunnelUrl = null;
  }
}
// Always watched: even when PUBLIC_BASE_URL is the hosted Pages site, Pages
// reaches this server through the tunnel, so it needs the current address.
await refreshQuickTunnel();
setInterval(refreshQuickTunnel, 20_000).unref();

export function publicBaseUrl() {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, '');
  return quickTunnelUrl;
}

export function makePublicMediaUrl(objectKey, ttlSeconds = 2 * 3600) {
  const base = publicBaseUrl();
  if (!base) return null;
  const payload = Buffer.from(JSON.stringify({ k: objectKey, e: Math.floor(Date.now() / 1000) + ttlSeconds })).toString('base64url');
  return `${base}/api/public/media/${payload}.${sign(payload)}`;
}

/** Returns the object key if the token is valid and unexpired, else null. */
export function readPublicMediaToken(token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const { k, e } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return e > Date.now() / 1000 ? k : null;
  } catch {
    return null;
  }
}
