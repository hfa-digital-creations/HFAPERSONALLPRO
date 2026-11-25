// Forwards a request to the HFA OS server behind the Cloudflare Tunnel, so the
// app on Pages talks to its API same-origin (cookies + live socket just work).
// The tunnel address lives in KV (the server keeps it current); API_ORIGIN is
// the fallback.
export async function proxy({ request, env }) {
  let origin = null;
  try {
    origin = await env.HFA_OS_TUNNEL?.get('origin', { cacheTtl: 30 });
  } catch {
    /* KV unavailable — fall back */
  }
  origin = origin || env.API_ORIGIN;
  if (!origin) return new Response('The HFA OS server is offline (no tunnel address).', { status: 503 });
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, origin);
  const headers = new Headers(request.headers);
  headers.set('X-Forwarded-Host', url.host);
  headers.set('X-Forwarded-Proto', 'https');
  try {
    return await fetch(new Request(target, { method: request.method, headers, body: request.body, redirect: 'manual' }));
  } catch {
    return new Response('The HFA OS server is not reachable right now.', { status: 502 });
  }
}
