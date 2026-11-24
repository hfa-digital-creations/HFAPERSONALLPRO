import { query } from '../../config/db.js';

/**
 * The free mini-audit page a prospect opens from our first WhatsApp message:
 * what we noticed about their online presence and how we'd fix it.
 * Plain server-rendered HTML (no login, works through the public tunnel).
 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export async function renderPublicAudit(token) {
  if (!/^[\w-]{10,40}$/.test(String(token || ''))) return null;
  const { rows } = await query(
    `SELECT p.*, o.name AS org_name FROM lead_prospects p JOIN organizations o ON o.id = p.organization_id WHERE p.public_token = $1 AND p.status <> 'do_not_contact'`,
    [token]
  );
  const p = rows[0];
  if (!p) return null;
  const a = p.audit || {};
  const checks = [
    ['Website', a.hasWebsite ? (a.unreachable ? 'Found, but it did not open for us' : `Yes${a.seoScore != null ? ` — on-page SEO score ${a.seoScore}/100` : ''}`) : 'No website found', a.hasWebsite && !a.unreachable && (a.seoScore ?? 0) >= 70],
    ['Mobile-friendly site', a.hasWebsite ? (a.mobileFriendly === false ? 'Needs fixing' : a.unreachable ? 'Could not check' : 'Looks OK') : '—', a.hasWebsite && a.mobileFriendly !== false && !a.unreachable],
    ['Instagram', a.instagram === 'found' ? 'Found' : 'Not found in search', a.instagram === 'found'],
  ];
  const issues = (a.issues || []).slice(0, 6);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Free online presence check — ${esc(p.business_name)}</title><meta name="robots" content="noindex">
<style>
:root{--a:#8206bc;--o:#f97316}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,'Segoe UI','Nirmala UI',sans-serif;background:#f6f3fa;color:#1d1530}
.w{max-width:680px;margin:0 auto;padding:24px 16px 48px}
.h{background:linear-gradient(135deg,var(--a),#4a0370);color:#fff;border-radius:18px;padding:28px 22px}
.h small{opacity:.8;letter-spacing:.06em;text-transform:uppercase;font-size:12px}
.h h1{margin:6px 0 8px;font-size:26px;line-height:1.2}
.card{background:#fff;border-radius:16px;padding:20px;margin-top:16px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.card h2{margin:0 0 10px;font-size:18px}
.row{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #eee}.row:last-child{border:0}
.ok{color:#15803d;font-weight:600}.bad{color:#c2410c;font-weight:600}
ul{margin:0;padding-left:20px}li{margin:4px 0}
.score{font-size:40px;font-weight:800;color:var(--a)}
.cta{display:block;text-align:center;background:var(--o);color:#fff;text-decoration:none;font-weight:700;padding:14px;border-radius:12px;margin-top:16px}
.f{color:#6b6280;font-size:13px;text-align:center;margin-top:22px}
</style></head><body><div class="w">
<div class="h"><small>Free mini audit by ${esc(p.org_name)}</small><h1>${esc(p.business_name)}</h1><div>${esc(p.category || '')}${p.city ? ` · ${esc(p.city)}` : ''}</div></div>
<div class="card"><h2>What we noticed</h2><p>${esc(p.gaps || 'A quick look at your online presence.')}</p></div>
<div class="card"><h2>Quick check</h2>${checks.map(([k, v, good]) => `<div class="row"><span>${esc(k)}</span><span class="${good ? 'ok' : 'bad'}">${esc(v)}</span></div>`).join('')}</div>
${issues.length ? `<div class="card"><h2>Website issues found</h2><ul>${issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>` : ''}
<div class="card"><h2>How we'd help</h2><p>${esc(p.services || 'Social media, ads and a website that bring you customers.')}</p>
<p>Reply to our WhatsApp message and we'll walk you through a simple plan — no obligation.</p></div>
<div class="f">This is a free, automated check based on publicly available information (${new Date(p.created_at).toLocaleDateString('en-IN')}). Don't want messages from us? Reply STOP on WhatsApp.</div>
</div></body></html>`;
}
