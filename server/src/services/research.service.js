import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';
import { indexDocument } from './knowledge.service.js';

async function tavilySearch(topic) {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: env.search.tavilyApiKey,
      query: topic,
      search_depth: 'basic',
      max_results: 8,
    }),
  });
  if (!res.ok) {
    throw new Error(`Tavily search failed: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  return (data.results || []).map((r) => ({ title: r.title, url: r.url, snippet: r.content }));
}

async function summarize(topic, sources) {
  const provider = getAiProvider();
  const sourcesText = sources.map((s, i) => `[${i + 1}] ${s.title}\n${s.snippet}`).join('\n\n');
  const { content } = await provider.chat({
    messages: [
      {
        role: 'user',
        content: `Summarize the following web search results into a concise competitive/market research brief on "${topic}". Use the source numbers [1], [2] etc. to cite claims. Keep it factual — only state what the sources support.\n\n${sourcesText}`,
      },
    ],
  });
  return content;
}

export async function researchTopic(topic, userId, organizationId = null) {
  if (!env.search.tavilyApiKey) {
    return {
      available: false,
      message:
        'Research Agent needs a live search API key to avoid making things up. Set TAVILY_API_KEY in .env ' +
        '(free tier at tavily.com) to enable real competitor/market research with cited sources.',
    };
  }

  let sources;
  try {
    sources = await tavilySearch(topic);
  } catch (err) {
    if (/401|403/.test(err.message)) {
      return {
        available: false,
        message: 'The Tavily search key in .env was rejected (invalid or expired). Get a new free key at tavily.com, set TAVILY_API_KEY, and restart the server.',
      };
    }
    throw err;
  }
  const summary = await summarize(topic, sources);

  const { rows } = await query(
    `INSERT INTO research_reports (topic, summary, sources, created_by, organization_id) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [topic, summary, JSON.stringify(sources), userId, organizationId]
  );
  const report = rows[0];

  indexDocument({
    title: `Research: ${topic}`,
    kind: 'other',
    researchReportId: report.id,
    createdBy: userId,
    content: summary,
  }).catch((err) => console.error('[knowledge] failed to index research report:', err.message));

  return { available: true, report };
}

export async function listResearchReports(organizationId = null) {
  const { rows } = await query(
    `SELECT * FROM research_reports WHERE deleted_at IS NULL ${organizationId ? 'AND organization_id = $1' : ''} ORDER BY created_at DESC`,
    organizationId ? [organizationId] : []
  );
  return rows;
}

// Real SEO/performance/accessibility audit via Google's PageSpeed
// Insights API — the one genuinely free, no-signup-required SEO tool
// (Ahrefs/SEMrush/Moz all require a paid subscription this app has no
// way to provision). Works keyless at a low rate limit; PAGESPEED_API_KEY
// lifts that limit for real usage. Reuses research_reports/knowledge.service.js
// exactly as researchTopic does above — an SEO audit is conceptually the
// same shape (a topic, a summary, cited sources), not a separate module.
const PAGESPEED_CATEGORIES = ['SEO', 'PERFORMANCE', 'ACCESSIBILITY', 'BEST_PRACTICES'];

function formatAuditFindings(lighthouseResult) {
  const audits = lighthouseResult?.audits || {};
  const categories = lighthouseResult?.categories || {};

  const scoreLines = PAGESPEED_CATEGORIES.map((cat) => {
    const category = categories[cat.toLowerCase()];
    const score = category?.score != null ? Math.round(category.score * 100) : null;
    return `${category?.title || cat}: ${score != null ? `${score}/100` : 'N/A'}`;
  });

  // Failing audits (score < 1, i.e. not a perfect pass) are the actual
  // actionable findings — a passing audit is just noise in a summary.
  const issues = Object.values(audits)
    .filter((a) => a.score !== null && a.score < 1 && a.scoreDisplayMode !== 'informative' && a.scoreDisplayMode !== 'notApplicable')
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
    .slice(0, 15)
    .map((a) => `- ${a.title}${a.description ? `: ${a.description.split('. ')[0]}.` : ''}`);

  return [
    'Scores:',
    ...scoreLines,
    '',
    issues.length > 0 ? 'Top issues found:' : 'No significant issues found.',
    ...issues,
  ].join('\n');
}

/**
 * Built-in on-page SEO check, used when PageSpeed Insights is unavailable
 * (no API key and the shared free quota is used up, or Google is down).
 * Reads the page and its robots.txt/sitemap directly; it can't measure
 * Core Web Vitals, and the report says so.
 */
export async function basicSeoAudit(url, reason) {
  const started = Date.now();
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(25000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HFA-OS-SEO-Audit/1.0)' } });
  const ms = Date.now() - started;
  const html = await res.text();
  const finalUrl = new URL(res.url || url);
  const kb = Math.round(Buffer.byteLength(html) / 1024);
  const pick = (re) => (html.match(re) || [])[1]?.replace(/\s+/g, ' ').trim() || '';
  // Attributes of every <tag ...>, handling double, single and unquoted values (minified HTML).
  const tags = (name) =>
    (html.match(new RegExp(`<${name}\\b[^>]*>`, 'gi')) || []).map((t) =>
      Object.fromEntries([...t.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)].map((m) => [m[1].toLowerCase(), (m[2] ?? m[3] ?? m[4] ?? '').trim()]))
    );
  const metas = tags('meta');
  const meta = (name) => metas.find((m) => (m.name || m.property || '').toLowerCase() === name)?.content || '';
  const title = pick(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const description = meta('description');
  const h1s = (html.match(/<h1[\s>]/gi) || []).length;
  const imgAttrs = tags('img');
  const imgs = imgAttrs;
  const noAlt = imgAttrs.filter((a) => !a.alt).length;
  const viewport = !!meta('viewport');
  const canonical = tags('link').some((l) => (l.rel || '').toLowerCase().split(/\s+/).includes('canonical'));
  const lang = !!tags('html')[0]?.lang;
  const noindex = /noindex/i.test(meta('robots'));
  const schema = /application\/ld\+json/i.test(html);
  const og = !!meta('og:title') && !!meta('og:image');
  const scripts = (html.match(/<script\b/gi) || []).length;
  const origin = finalUrl.origin;
  const [robots, sitemap] = await Promise.all(
    ['/robots.txt', '/sitemap.xml'].map((p) =>
      fetch(origin + p, { signal: AbortSignal.timeout(10000) })
        .then((r) => r.ok)
        .catch(() => false)
    )
  );

  const checks = [
    [res.ok, `Page returns an error (HTTP ${res.status})`],
    [finalUrl.protocol === 'https:', 'Site is not on HTTPS'],
    [!!title, 'Missing <title> tag'],
    [!title || (title.length >= 15 && title.length <= 65), `Title length is ${title.length} characters (aim for 15–65)`],
    [!!description, 'Missing meta description'],
    [!description || (description.length >= 70 && description.length <= 160), `Meta description is ${description.length} characters (aim for 70–160)`],
    [h1s === 1, h1s === 0 ? 'No <h1> heading' : `${h1s} <h1> headings (use exactly one)`],
    [noAlt === 0, `${noAlt} of ${imgs.length} images have no alt text`],
    [viewport, 'No mobile viewport meta tag (page may not be mobile-friendly)'],
    [canonical, 'No canonical link tag'],
    [lang, 'No lang attribute on <html>'],
    [!noindex, 'Page is set to NOINDEX — Google will not show it'],
    [schema, 'No structured data (JSON-LD schema) found'],
    [og, 'Missing Open Graph title/image (poor previews on WhatsApp/Facebook)'],
    [robots, 'No robots.txt found'],
    [sitemap, 'No sitemap.xml found'],
    [ms < 2500, `Slow server response: ${(ms / 1000).toFixed(1)}s to load the HTML`],
    [kb < 500, `Large HTML page: ${kb} KB`],
  ];
  const issues = checks.filter(([ok]) => !ok).map(([, msg]) => `- ${msg}`);
  const score = Math.round(((checks.length - issues.length) / checks.length) * 100);
  return [
    `SEO audit for ${finalUrl.href} (built-in check — ${reason})`,
    '',
    'Scores:',
    `On-page SEO: ${score}/100`,
    'Performance / Accessibility / Best practices: not measured (needs PageSpeed Insights)',
    '',
    `Page facts: title "${title.slice(0, 80) || '—'}", ${imgs.length} images, ${scripts} scripts, ${kb} KB HTML, ${(ms / 1000).toFixed(1)}s response.`,
    '',
    issues.length ? 'Top issues found:' : 'No significant on-page issues found.',
    ...issues,
  ].join('\n');
}

export async function runSeoAudit(url, userId, organizationId = null) {
  const params = new URLSearchParams({ url, strategy: 'mobile' });
  PAGESPEED_CATEGORIES.forEach((c) => params.append('category', c));
  if (env.seo.pagespeedApiKey) params.set('key', env.seo.pagespeedApiKey);

  let summary;
  let sources;
  const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params.toString()}`, { signal: AbortSignal.timeout(90000) }).catch((err) => ({
    ok: false,
    status: 0,
    text: async () => err.message,
  }));
  if (res.ok) {
    const data = await res.json();
    summary = formatAuditFindings(data.lighthouseResult);
    sources = [{ title: 'Google PageSpeed Insights', url: `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(url)}`, snippet: 'Automated audit' }];
  } else {
    const body = await res.text();
    console.warn(`[seo] PageSpeed unavailable (${res.status}): ${body.slice(0, 160)}`);
    // Quota/outage → still give the user a real on-page audit instead of an error.
    if (![0, 429, 500, 502, 503, 504].includes(res.status)) throw new Error(`PageSpeed Insights request failed: ${res.status} ${body.slice(0, 300)}`);
    const reason =
      res.status === 429
        ? env.seo.pagespeedApiKey
          ? 'PageSpeed daily quota used up'
          : 'PageSpeed free quota used up — add PAGESPEED_API_KEY for full audits'
        : 'PageSpeed Insights is unavailable right now';
    try {
      summary = await basicSeoAudit(url, reason);
    } catch (err) {
      throw new Error(`Could not open ${url}: ${err.message}`);
    }
    sources = [{ title: 'HFA OS built-in SEO check', url, snippet: reason }];
  }

  const { rows } = await query(
    `INSERT INTO research_reports (topic, summary, sources, created_by, organization_id) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [`SEO Audit: ${url}`, summary, JSON.stringify(sources), userId, organizationId]
  );
  const report = rows[0];

  indexDocument({
    title: `SEO Audit: ${url}`,
    kind: 'other',
    researchReportId: report.id,
    createdBy: userId,
    content: summary,
  }).catch((err) => console.error('[knowledge] failed to index SEO audit:', err.message));

  return report;
}
