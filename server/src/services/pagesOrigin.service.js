import { exec } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The hosted app on Cloudflare Pages forwards /api and /socket.io to this
 * server through the Cloudflare Tunnel. A quick tunnel's address changes on
 * every cloudflared restart, so whenever it changes we write the new one to
 * the Pages site's KV namespace (key "origin") — Pages picks it up within
 * ~30s, no redeploy. Uses the local `wrangler login`.
 */
const CLIENT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../client');

export function syncPagesOrigin(origin) {
  const NAMESPACE_ID = process.env.PAGES_KV_NAMESPACE_ID || ''; // read late: .env loads after imports
  if (!NAMESPACE_ID) return;
  // Only ever a tunnel hostname — it goes on a shell command line.
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(origin) || !/^[a-f0-9]{32}$/i.test(NAMESPACE_ID)) {
    console.warn('[pages-origin] refusing to sync an unexpected value');
    return;
  }
  const cmd = `npx wrangler kv key put origin ${origin} --namespace-id=${NAMESPACE_ID} --remote`;
  exec(cmd, { cwd: CLIENT_DIR, timeout: 60_000, windowsHide: true }, (err, _stdout, stderr) => {
    if (err) console.warn(`[pages-origin] could not update the Pages site: ${(stderr || err.message).trim().split('\n').pop()}`);
    else console.log(`[pages-origin] Pages site now forwards to ${origin}`);
  });
}
