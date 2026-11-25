// Forwards a request to the HFA OS server behind the Cloudflare Tunnel, so the
// app on Pages talks to its API same-origin (cookies + live socket just work).
export async function proxy({ request, env }) {
  const origin = env.API_ORIGIN;
  if (!origin) return new Response('API_ORIGIN is not set', { status: 500 });
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, origin);
  const headers = new Headers(request.headers);
  headers.set('X-Forwarded-Host', url.host);
  headers.set('X-Forwarded-Proto', 'https');
  headers.set('ngrok-skip-browser-warning', '1');
  return fetch(new Request(target, { method: request.method, headers, body: request.body, redirect: 'manual' }));
}
