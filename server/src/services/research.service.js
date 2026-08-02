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

export async function researchTopic(topic, userId) {
  if (!env.search.tavilyApiKey) {
    return {
      available: false,
      message:
        'Research Agent needs a live search API key to avoid making things up. Set TAVILY_API_KEY in .env ' +
        '(free tier at tavily.com) to enable real competitor/market research with cited sources.',
    };
  }

  const sources = await tavilySearch(topic);
  const summary = await summarize(topic, sources);

  const { rows } = await query(
    `INSERT INTO research_reports (topic, summary, sources, created_by) VALUES ($1, $2, $3, $4) RETURNING *`,
    [topic, summary, JSON.stringify(sources), userId]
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

export async function listResearchReports() {
  const { rows } = await query('SELECT * FROM research_reports WHERE deleted_at IS NULL ORDER BY created_at DESC');
  return rows;
}
