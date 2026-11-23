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

export async function runSeoAudit(url, userId, organizationId = null) {
  const params = new URLSearchParams({ url, strategy: 'mobile' });
  PAGESPEED_CATEGORIES.forEach((c) => params.append('category', c));
  if (env.seo.pagespeedApiKey) params.set('key', env.seo.pagespeedApiKey);

  const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params.toString()}`);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`PageSpeed Insights request failed: ${res.status} ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  const summary = formatAuditFindings(data.lighthouseResult);
  const sources = [{ title: 'Google PageSpeed Insights', url: `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(url)}`, snippet: 'Automated audit' }];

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
