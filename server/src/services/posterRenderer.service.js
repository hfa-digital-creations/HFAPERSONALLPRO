import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';

/**
 * Renders ad posters (1080×1080 PNG) from an AI-written spec using an HTML
 * template and the machine's installed Chrome in headless screenshot mode —
 * no extra dependencies. Used when the user has no photo for an ad and AI
 * image generation isn't available on the Gemini plan.
 *
 * Set CHROME_PATH if Chrome/Chromium isn't in a standard location (e.g. in
 * Docker: install chromium and set CHROME_PATH=/usr/bin/chromium).
 */

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

export function findChrome() {
  return CANDIDATES.find((p) => existsSync(p)) || null;
}

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function shade(hex, amount) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v + amount * 255)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => c(v).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * spec: { layout: 'bold'|'split'|'offer', headline, subline, bullets[], cta,
 *         badge (e.g. "₹17,000/month" or "Limited slots"), footer (brand/contact),
 *         palette: { primary, accent } }
 */
export function posterHtml(spec, { brandName, brandColor, logoDataUrl } = {}) {
  const primary = spec.palette?.primary || brandColor || '#8206bc';
  const accent = spec.palette?.accent || '#f97316';
  const dark = shade(primary, -0.35);
  const bullets = (spec.bullets || []).slice(0, 4).map((b) => `<li>${esc(b)}</li>`).join('');
  const font = `'Poppins','Segoe UI','Nirmala UI','Latha','Noto Sans Tamil',system-ui,sans-serif`;
  const logo = logoDataUrl
    ? `<img class="logo" src="${logoDataUrl}" />`
    : `<div class="logo-text">${esc(brandName || '')}</div>`;
  const layout = ['bold', 'split', 'offer'].includes(spec.layout) ? spec.layout : 'bold';

  // Headline size steps down for longer text so nothing overflows the canvas.
  const hLen = String(spec.headline || '').length;
  const hSize = hLen > 60 ? 60 : hLen > 44 ? 70 : hLen > 30 ? 80 : 92;
  const sLen = String(spec.subline || '').length;
  const sSize = sLen > 110 ? 28 : sLen > 70 ? 32 : 36;

  const base = `
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:1080px;height:1080px;overflow:hidden}
  body{font-family:${font};color:#fff;background:${dark};position:relative}
  .frame{position:absolute;inset:0;padding:56px 64px 52px;display:flex;flex-direction:column;z-index:1}
  .top{height:72px;display:flex;align-items:center}
  .logo{height:72px;max-width:280px;object-fit:contain}
  .logo-text{font-size:30px;font-weight:700;letter-spacing:.5px;opacity:.95}
  .content{flex:1;display:flex;flex-direction:column;justify-content:center;min-height:0}
  .wrap h1{font-size:${hSize}px !important}
  .wrap h2{font-size:${sSize}px !important}
  .bottom{display:flex;align-items:center;justify-content:space-between;gap:24px;margin-top:28px}
  .cta{display:inline-block;background:${accent};color:#fff;font-weight:800;font-size:34px;padding:20px 44px;border-radius:999px;box-shadow:0 10px 30px rgba(0,0,0,.25);white-space:nowrap}
  .footer-right{font-size:26px;opacity:.85;text-align:right}
  ul{list-style:none;margin-top:30px}
  li{font-size:32px;line-height:1.32;margin:10px 0;padding-left:52px;position:relative}
  li:before{content:'✓';position:absolute;left:0;top:0;width:38px;height:38px;border-radius:50%;background:${accent};color:#fff;font-size:24px;display:flex;align-items:center;justify-content:center;font-weight:800}
  .badge{display:inline-block;background:#fff;color:${dark};font-weight:800;font-size:34px;padding:14px 28px;border-radius:16px;margin-bottom:30px}`;

  const layouts = {
    bold: `
      body{background:radial-gradient(circle at 85% 15%, ${accent}55 0, transparent 38%),radial-gradient(circle at 10% 95%, ${primary} 0, transparent 55%),linear-gradient(135deg, ${primary} 0%, ${dark} 100%)}
      h1{line-height:1.04;font-weight:800;letter-spacing:-1px}
      h2{font-weight:500;margin-top:22px;opacity:.92;line-height:1.3}
      .ring{position:absolute;right:-140px;top:-140px;width:520px;height:520px;border:60px solid ${accent}40;border-radius:50%}`,
    split: `
      body{background:${dark}}
      .side{position:absolute;right:0;top:0;bottom:0;width:340px;background:linear-gradient(180deg, ${accent}, ${primary})}
      .side:after{content:'';position:absolute;left:-90px;top:0;bottom:0;width:180px;background:${dark};transform:skewX(-8deg)}
      .wrap{max-width:660px}
      h1{line-height:1.06;font-weight:800}
      h2{font-weight:500;margin-top:20px;opacity:.9;line-height:1.3}`,
    offer: `
      body{background:linear-gradient(160deg, ${dark} 0%, ${primary} 70%, ${accent} 140%)}
      h1{line-height:1.05;font-weight:800}
      h2{font-weight:500;margin-top:22px;opacity:.92;line-height:1.3}
      .badge{font-size:46px;padding:18px 34px;background:${accent};color:#fff;transform:rotate(-2deg)}`,
  };

  return `<!doctype html><html><head><meta charset="utf-8"><style>${base}${layouts[layout]}</style></head>
<body>
  ${layout === 'bold' ? '<div class="ring"></div>' : ''}${layout === 'split' ? '<div class="side"></div>' : ''}
  <div class="frame">
    <div class="top">${logo}</div>
    <div class="content"><div class="wrap">
      ${spec.badge ? `<div class="badge">${esc(spec.badge)}</div>` : ''}
      <h1>${esc(spec.headline)}</h1>
      ${spec.subline ? `<h2>${esc(spec.subline)}</h2>` : ''}
      ${bullets ? `<ul>${bullets}</ul>` : ''}
    </div></div>
    <div class="bottom">
      ${spec.cta ? `<div class="cta">${esc(spec.cta)}</div>` : '<span></span>'}
      <div class="footer-right">${esc(spec.footerRight || spec.footer || '')}</div>
    </div>
  </div>
</body></html>`;
}

/** Renders a poster spec to a PNG buffer. */
export async function renderPoster(spec, brand = {}) {
  const chrome = findChrome();
  if (!chrome) throw new Error('No Chrome/Chromium found to render posters — install Chrome or set CHROME_PATH.');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hfa-poster-'));
  const html = path.join(dir, 'poster.html');
  const out = path.join(dir, `${crypto.randomUUID()}.png`);
  await fs.writeFile(html, posterHtml(spec, brand), 'utf8');
  try {
    await new Promise((resolve, reject) => {
      execFile(
        chrome,
        [
          '--headless=new',
          '--disable-gpu',
          '--no-sandbox',
          '--hide-scrollbars',
          '--force-device-scale-factor=1',
          '--window-size=1080,1080',
          '--virtual-time-budget=3000',
          `--user-data-dir=${path.join(dir, 'profile')}`,
          `--screenshot=${out}`,
          `file:///${html.replace(/\\/g, '/')}`,
        ],
        { timeout: 45000, windowsHide: true },
        (err) => (err && !existsSync(out) ? reject(err) : resolve())
      );
    });
    return await fs.readFile(out);
  } finally {
    fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
