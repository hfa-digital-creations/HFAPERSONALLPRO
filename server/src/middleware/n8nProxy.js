import { createProxyMiddleware } from 'http-proxy-middleware';
import { env } from '../config/env.js';

// Embeds n8n's own UI inside AI CEO's layout instead of opening it in a
// new tab.
//
// Live testing (real Playwright passes, not just curl) went through two
// broken designs before this one:
//
// 1. A path-based proxy at /automation-proxy, stripping that prefix
//    before forwarding — completely broken: n8n's own SPA requests its
//    JS/CSS bundles with root-absolute paths (/assets/*), so once loaded
//    inside an iframe at .../automation-proxy/, the browser resolves
//    those against the ORIGIN root, not the proxy prefix, and they 404
//    against this app's own API instead of ever reaching n8n. n8n's own
//    docs confirm this isn't a config detail to tune away — subpath
//    deployment (even with n8n's own N8N_PATH) is documented as
//    fragile/broken for exactly this reason; a subdomain is the
//    supported pattern. Fixed by routing on Host header instead (see
//    app.js): any request to automation.localhost, any path, forwards
//    to n8n's own root untouched.
// 2. A host-scoped session cookie gating every proxied request (an
//    iframe's first navigation carries no Authorization header). This
//    fixed the 404s but broke everything one level deeper: browser
//    testing showed n8n's own JS-initiated asset/API fetches from
//    *inside* the already-loaded iframe carried no cookie at all,
//    because the top page (localhost:5173) and the iframe
//    (automation.localhost:4000) are different sites, and a
//    SameSite=Lax cookie — the only kind settable without HTTPS — is
//    real-browser-confirmed to not survive cross-site sub-resource
//    fetches (only cross-site top-level navigation). Rather than stand
//    up local TLS for a cookie gate that's redundant anyway (n8n has
//    its own real owner-account login), this layer's own auth was
//    dropped entirely — a logged-in AI CEO session is what gates
//    reaching this hostname in the first place, n8n's own login wall is
//    what gates the data.
// 3. Real HTTPS (server/src/index.js's second listener + a self-signed
//    cert), needed for n8n's login to work at all — it refuses plain
//    HTTP except on the bare hostname "localhost". This was necessary
//    but not sufficient: live testing (curl on the real Set-Cookie
//    header) showed n8n's *own* `n8n-auth` cookie comes back
//    `Secure; SameSite=Lax` — Secure because it now detects HTTPS
//    through the proxy, but still Lax, which the same cross-site-iframe
//    rule from #2 drops just as dead as an unset Secure flag would.
//    n8n exposes no env var for this. Fixed the only place left to fix
//    it: rewriting Set-Cookie in proxyRes below, Lax -> None, on a
//    cookie already marked Secure (a SameSite=None cookie without
//    Secure is rejected outright by browsers, so this is only valid
//    because HTTPS is already in place).
// 4. The WebSocket upgrade itself was never wired at all — a WS upgrade
//    is a raw http(s).Server 'upgrade' event, which bypasses Express's
//    app.use() pipeline entirely; see index.js's server.on('upgrade', ...)
//    for the fix, required by http-proxy-middleware's own docs for
//    ws:true under Express. That got the handshake reaching n8n (real
//    progress — it went from never connecting to connecting and being
//    actively rejected), but n8n then closed every single attempt with
//    code 1008 (Policy Violation). Root cause: `changeOrigin: true`
//    rewrites the Host header sent upstream, but not the Origin header
//    — the browser's real Origin (https://automation.localhost:4443)
//    was reaching n8n unchanged, and n8n validates Origin on WebSocket
//    upgrades specifically (unlike normal HTTP requests, WS handshakes
//    aren't protected by the browser's own SOP/CORS, so servers commonly
//    enforce this themselves). Fixed via proxyReqWs, the one hook this
//    library exposes specifically for rewriting a WS upgrade request
//    before it's forwarded (confirmed present in the installed version's
//    own type definitions) — rewrites Origin to match what n8n expects
//    of itself.
export function createN8nProxy() {
  return createProxyMiddleware({
    target: env.n8n.baseUrl,
    changeOrigin: true,
    ws: true, // n8n's editor UI uses WebSockets for live execution push
    on: {
      proxyReqWs: (proxyReq) => {
        proxyReq.setHeader('origin', env.n8n.baseUrl);
      },
      proxyRes: (proxyRes) => {
        // Beyond X-Frame-Options/CSP (the primary framing blockers), n8n
        // also sends Cross-Origin-Resource-Policy/-Opener-Policy — a
        // browser (unlike curl, which doesn't enforce these) can still
        // refuse to render the iframe with those present even once the
        // more obvious headers are gone.
        delete proxyRes.headers['x-frame-options'];
        delete proxyRes.headers['content-security-policy'];
        delete proxyRes.headers['cross-origin-resource-policy'];
        delete proxyRes.headers['cross-origin-opener-policy'];
        delete proxyRes.headers['cross-origin-embedder-policy'];

        // n8n's own auth cookie comes back Secure; SameSite=Lax, which
        // a real browser drops entirely inside this cross-site iframe
        // embed (confirmed live: POST /rest/login succeeds, but
        // context.cookies() shows nothing was ever stored, cascading
        // into 401s on every follow-up call n8n's SPA makes). Safe to
        // widen to None only because it's already Secure — a
        // SameSite=None cookie without Secure is rejected outright by
        // browsers, so this can't accidentally create an insecure
        // cookie. Node represents Set-Cookie as an array even for one
        // cookie.
        const setCookie = proxyRes.headers['set-cookie'];
        if (setCookie) {
          proxyRes.headers['set-cookie'] = (Array.isArray(setCookie) ? setCookie : [setCookie]).map((cookie) =>
            /;\s*Secure/i.test(cookie) ? cookie.replace(/;\s*SameSite=Lax/i, '; SameSite=None') : cookie
          );
        }
      },
      // A real, severe bug caught live: for the proxied WebSocket
      // connection (ws: true, n8n's live execution push), an upstream
      // error hands this callback a raw net.Socket, not an
      // http.ServerResponse — sockets have no .writeHead(). The old
      // unconditional res.writeHead(502, ...) call threw an uncaught
      // TypeError on every WS reset (e.g. just closing the Automation
      // tab), which crashed this app's entire Node process, not just
      // the automation module. Now branches on the actual shape of what
      // was handed back.
      error: (err, req, res) => {
        console.error('[n8nProxy] proxy error:', err.message);
        if (typeof res?.writeHead === 'function') {
          if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end('n8n is unreachable right now.');
        } else if (typeof res?.destroy === 'function') {
          res.destroy(); // raw socket (WebSocket upgrade failure) — nothing to write a response to
        }
      },
    },
  });
}
