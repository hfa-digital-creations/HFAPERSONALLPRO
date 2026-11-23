import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { decrypt } from './encryption.service.js';
import { makePublicMediaUrl } from './publicMedia.service.js';

/**
 * Publishes an image post or a Reel to the Instagram business account
 * linked to a connected Facebook page (Graph API: create a media container
 * from a public URL, wait until it's processed, then publish).
 */
const GRAPH = () => `https://graph.facebook.com/${env.meta.graphApiVersion}`;

async function graph(path, { method = 'GET', params = {}, token }) {
  const body = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])), access_token: token });
  const url = method === 'GET' ? `${GRAPH()}${path}?${body}` : `${GRAPH()}${path}`;
  const res = await fetch(url, { method, ...(method === 'GET' ? {} : { body }), signal: AbortSignal.timeout(60000) });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.error_user_msg || data.error?.message || `Instagram API ${res.status}`);
  return data;
}

/** The Instagram account to publish to (the page with a linked IG account) and its token. */
export async function instagramTarget() {
  const { rows } = await query(
    `SELECT p.page_id, p.name, p.instagram_business_account_id AS ig_id, t.encrypted_token
     FROM meta_pages p
     JOIN LATERAL (SELECT encrypted_token FROM meta_tokens WHERE token_type = 'page' AND page_id = p.page_id ORDER BY created_at DESC LIMIT 1) t ON true
     WHERE p.instagram_business_account_id IS NOT NULL ORDER BY p.connected_at DESC LIMIT 1`
  );
  const r = rows[0];
  return r ? { pageName: r.name, igId: r.ig_id, token: decrypt(r.encrypted_token) } : null;
}

/**
 * Creates (and optionally publishes) a post. With publish=false it only
 * creates the container — a safe way to verify Instagram can fetch the media.
 */
export async function publishToInstagram({ mediaKey, caption, isVideo = false, publish = true }) {
  const target = await instagramTarget();
  if (!target) throw new Error('No Facebook page with a linked Instagram business account is connected.');
  const url = makePublicMediaUrl(mediaKey);
  if (!url) throw new Error('Instagram needs a public link to the media — run the ngrok tunnel (npm run tunnel) or set PUBLIC_BASE_URL.');
  const container = await graph(`/${target.igId}/media`, {
    method: 'POST',
    token: target.token,
    params: isVideo ? { media_type: 'REELS', video_url: url, caption } : { image_url: url, caption },
  });
  // Wait until Instagram has fetched and processed the media.
  const deadline = Date.now() + (isVideo ? 5 * 60e3 : 90e3);
  for (;;) {
    const st = await graph(`/${container.id}`, { token: target.token, params: { fields: 'status_code,status' } });
    if (st.status_code === 'FINISHED') break;
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw new Error(`Instagram could not process the media: ${st.status || st.status_code}`);
    if (Date.now() > deadline) throw new Error('Instagram is still processing the media — will retry.');
    await new Promise((r) => setTimeout(r, 4000));
  }
  if (!publish) return { containerId: container.id, account: target.pageName, published: false };
  const done = await graph(`/${target.igId}/media_publish`, { method: 'POST', token: target.token, params: { creation_id: container.id } });
  const info = await graph(`/${done.id}`, { token: target.token, params: { fields: 'permalink' } }).catch(() => ({}));
  return { mediaId: done.id, permalink: info.permalink || null, account: target.pageName, published: true };
}
