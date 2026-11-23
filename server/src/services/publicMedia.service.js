import crypto from 'node:crypto';
import { env } from '../config/env.js';

/**
 * Short-lived, signed public links to a stored file — Instagram's
 * publishing API fetches the image/video from a public URL, so posts made
 * by the AI content agent are served through these. The base is
 * PUBLIC_BASE_URL, or the public (ngrok) origin of META_REDIRECT_URI.
 */
const sign = (data) => crypto.createHmac('sha256', env.jwt.accessSecret).update(data).digest('base64url');

export function publicBaseUrl() {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, '');
  try {
    const u = new URL(env.meta.redirectUri || '');
    if (u.protocol === 'https:' && !/localhost|127\.0\.0\.1/.test(u.hostname)) return u.origin;
  } catch {
    /* not set */
  }
  return null;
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
