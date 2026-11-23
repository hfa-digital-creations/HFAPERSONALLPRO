import dns from 'node:dns/promises';
import net from 'node:net';
import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import { query } from '../config/db.js';

/**
 * Research Studio: client brief (audio / website / text) -> requirement
 * analysis -> competitor analysis -> "write a script?" -> plan + questions
 * -> script in the chosen language.
 *
 * Honesty rule: competitors are only ever named when they come from a
 * real source — live web search results, or a competitor website the user
 * gave us that we actually fetched. Without either, the analysis describes
 * the competitive landscape without inventing company names.
 */

export const SCRIPT_TYPES = {
  reel: 'Instagram Reel / YouTube Short (15-60s)',
  ad_video: 'Video ad (30s)',
  youtube: 'YouTube video (3-8 min)',
  sales_call: 'Sales call script',
  voice_ad: 'Radio / voice ad (30s)',
  landing_page: 'Website landing page copy',
  whatsapp_sequence: 'WhatsApp follow-up message sequence',
};
export const SCRIPT_LANGUAGES = ['Tamil', 'Tanglish (Tamil + English)', 'English', 'Hindi', 'Telugu', 'Malayalam', 'Kannada'];

// ---------- AI ----------

async function ai(prompt, { json = false } = {}) {
  const { getAiProvider } = await import('../ai-engine/index.js');
  const { content } = await getAiProvider().chat({ messages: [{ role: 'user', content: prompt }] });
  if (!json) return (content || '').trim();
  const match = (content || '').match(/\{[\s\S]*\}/);
  if (!match) throw new Error('The AI did not return structured data. Please retry.');
  return JSON.parse(match[0]);
}

// ---------- Web search (Tavily, else Gemini Google Search grounding) ----------

let searchStatusCache = null;

async function tavilySearch(q) {
  if (!env.search.tavilyApiKey) return null;
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: env.search.tavilyApiKey, query: q, search_depth: 'advanced', max_results: 6, country: 'india' }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`Tavily ${res.status}`);
  const data = await res.json();
  return (data.results || []).map((r) => ({ title: r.title, url: r.url, snippet: (r.content || '').slice(0, 700) }));
}

async function geminiGroundedSearch(q) {
  const client = new GoogleGenAI({ apiKey: env.aiEngine.geminiApiKey });
  const r = await client.models.generateContent({
    model: env.aiEngine.geminiChatModel,
    contents: `Search the web and list the most relevant results for: ${q}. For each: name, website and a 2-line factual summary.`,
    config: { tools: [{ googleSearch: {} }] },
  });
  const chunks = r.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  if (!chunks.length) return [];
  return chunks
    .filter((c) => c.web?.uri)
    .slice(0, 6)
    .map((c) => ({ title: c.web.title || c.web.uri, url: c.web.uri, snippet: (r.text || '').slice(0, 700) }));
}

/** Returns results, or null when no live search provider works. */
export async function webSearch(q) {
  for (const [name, fn] of [['tavily', tavilySearch], ['gemini', geminiGroundedSearch]]) {
    try {
      const results = await fn(q);
      if (results) {
        searchStatusCache = { available: true, provider: name, at: Date.now() };
        return results;
      }
    } catch (err) {
      console.warn(`[research] ${name} search unavailable: ${err.message.slice(0, 120)}`);
    }
  }
  searchStatusCache = { available: false, provider: null, at: Date.now() };
  return null;
}

/** Cheap check for the UI banner ("live search on/off"); cached for 10 minutes. */
export async function getSearchStatus() {
  if (searchStatusCache && Date.now() - searchStatusCache.at < 10 * 60e3) return searchStatusCache;
  await webSearch('digital marketing agency India');
  return searchStatusCache;
}

// ---------- Website reading (SSRF-guarded) ----------

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    return v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:127.') || v === '::';
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

export async function fetchPageText(rawUrl) {
  let url = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
  let res;
  // Follow redirects by hand so every hop is checked against private networks.
  for (let hop = 0; hop < 4; hop++) {
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only http(s) links are supported.');
    const { address } = await dns.lookup(url.hostname);
    if (isPrivateIp(address)) throw new Error('That address points to a private network and was not fetched.');
    res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HFA-Research/1.0)', Accept: 'text/html' },
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!location) break;
    url = new URL(location, url);
  }
  if (!res.ok) throw new Error(`The site responded ${res.status}.`);
  const html = (await res.text()).slice(0, 2_000_000);
  const pick = (re) => (html.match(re)?.[1] || '').replace(/\s+/g, ' ').trim();
  const title = pick(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const description = pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i) || pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)/i);
  const text = html
    .replace(/<(script|style|noscript|svg|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|p|div|li|h[1-6]|section|article|tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#?\w+;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
    .slice(0, 12000);
  if (text.length < 80) throw new Error('Could not read meaningful text from that page (it may need JavaScript to render).');
  return { url: url.toString(), title, description, text };
}

// ---------- Pipeline ----------

async function update(id, fields) {
  const keys = Object.keys(fields);
  const sets = keys.map((k, i) => `${k} = $${i + 2}`);
  const values = keys.map((k) => (fields[k] !== null && typeof fields[k] === 'object' && !Array.isArray(fields[k]) ? JSON.stringify(fields[k]) : Array.isArray(fields[k]) && k !== 'competitor_urls' ? JSON.stringify(fields[k]) : fields[k]));
  await query(`UPDATE research_projects SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, [id, ...values]);
}

export async function getProject(id, organizationId) {
  const { rows } = await query('SELECT * FROM research_projects WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL', [id, organizationId]);
  return rows[0] || null;
}

export async function listProjects(organizationId) {
  const { rows } = await query(
    `SELECT id, title, input_type, status, progress, live_search, script_language, script_type, created_at, updated_at
     FROM research_projects WHERE organization_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`,
    [organizationId]
  );
  return rows;
}

export async function createProject({ organizationId, userId, clientId, inputType, text, url, audio, competitorUrls }) {
  const title = (text || url || 'Audio brief').replace(/\s+/g, ' ').slice(0, 80);
  const { rows } = await query(
    `INSERT INTO research_projects (organization_id, created_by, client_id, title, input_type, input_text, input_url, competitor_urls, progress)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Starting…') RETURNING *`,
    [organizationId, userId, clientId || null, title, inputType, text || null, url || null, competitorUrls || []]
  );
  const project = rows[0];
  // Long-running (transcription, page reads, searches, analysis): runs in
  // the background; the page polls the project's status.
  runAnalysis(project, audio).catch(async (err) => {
    console.error('[research] analysis failed:', err.message);
    await update(project.id, { status: 'failed', error: err.message, progress: null });
  });
  return project;
}

async function runAnalysis(project, audio) {
  let brief = project.input_text || '';
  const sources = [];

  if (project.input_type === 'audio') {
    await update(project.id, { progress: 'Listening to the audio…' });
    const { geminiProvider } = await import('../ai-engine/providers/gemini.provider.js');
    const transcript = await geminiProvider.transcribeAudio(audio.base64, audio.mimeType);
    if (!transcript) throw new Error('No speech was found in that audio.');
    brief = transcript;
    await update(project.id, { input_text: transcript, title: transcript.replace(/\s+/g, ' ').slice(0, 80) });
  }

  let site = null;
  if (project.input_type === 'url') {
    await update(project.id, { progress: 'Reading the website…' });
    site = await fetchPageText(project.input_url);
    sources.push({ title: site.title || site.url, url: site.url, kind: 'client website' });
    brief = `Client website ${site.url}\nTitle: ${site.title}\nDescription: ${site.description}\n\n${site.text}`;
  }

  await update(project.id, { progress: 'Understanding the requirement…' });
  const requirement = await ai(
    `You are a senior strategist at a digital agency in Tamil Nadu. Analyse this client brief${project.input_type === 'audio' ? ' (a transcript of a voice note, possibly in Tamil/Tanglish)' : project.input_type === 'url' ? " (the client's own website)" : ''} and extract the requirement.
Return ONLY JSON:
{"businessName": "...or null", "industry": "...", "location": "city, state, country — the business is in India (usually Tamil Nadu) unless the brief clearly says otherwise; e.g. 'Salem, Tamil Nadu, India'", "whatTheyOffer": "...", "goals": ["..."], "targetAudience": "...", "servicesNeeded": ["website/app/ads/social/branding/..."], "budget": "as stated or null", "timeline": "as stated or null", "brandTone": "...", "keywords": ["..."], "competitorSearchQueries": ["2-3 web searches that would find this business's direct local competitors — ALWAYS include the city AND state/country so a same-named city abroad isn't matched, e.g. 'best bridal makeup artist in Salem Tamil Nadu'"], "missingInfo": ["important things not stated"], "summary": "3-sentence plain-English summary of what the client needs"}
Use only what the brief says or strongly implies; put null where unknown.

BRIEF:
${brief.slice(0, 15000)}`,
    { json: true }
  );
  const title = requirement.businessName ? `${requirement.businessName}${requirement.industry ? ` — ${requirement.industry}` : ''}` : project.title;
  await update(project.id, { requirement, title: title.slice(0, 200), progress: 'Finding competitors…' });

  // Evidence for the competitor analysis
  const evidence = [];
  let live = false;
  for (const q of (requirement.competitorSearchQueries || []).slice(0, 3)) {
    const results = await webSearch(q);
    if (!results) break;
    live = true;
    for (const r of results) {
      if (!evidence.some((e) => e.url === r.url)) evidence.push({ ...r, kind: 'search result', query: q });
    }
  }
  for (const cu of (project.competitor_urls || []).slice(0, 5)) {
    await update(project.id, { progress: `Reading competitor site ${cu}…` });
    try {
      const page = await fetchPageText(cu);
      evidence.push({ title: page.title || page.url, url: page.url, snippet: `${page.description}\n${page.text.slice(0, 3500)}`, kind: 'competitor website' });
    } catch (err) {
      evidence.push({ title: cu, url: cu, snippet: `(could not be read: ${err.message})`, kind: 'competitor website' });
    }
  }
  sources.push(...evidence.map(({ title: t, url, kind }) => ({ title: t, url, kind })));

  await update(project.id, { progress: 'Analysing the competition…' });
  const numbered = evidence.map((e, i) => `[${i + 1}] (${e.kind}) ${e.title} — ${e.url}\n${e.snippet}`).join('\n\n');
  const analysis = await ai(
    `You are a competitive-intelligence analyst for a digital agency. Client requirement:
${JSON.stringify(requirement)}

${evidence.length ? `EVIDENCE (the ONLY source of competitor names and facts):\n${numbered}` : 'NO LIVE EVIDENCE IS AVAILABLE.'}

Rules:
- ${evidence.length ? 'Name a competitor ONLY if it appears in the evidence above, and cite it like [3]. Skip directories/listicles as competitors, but you may use them as evidence. Never invent names, prices, ratings or follower counts.' : 'Do NOT name any specific company. Describe the types of competitors this business faces, what they typically do online, and where the gaps usually are — clearly framed as general market knowledge.'}
- Be specific to this client's industry and location. Indian market context.
- Ignore evidence about a different place with the same name (e.g. Salem, Oregon/Massachusetts, USA when the client is in Salem, Tamil Nadu) — it is not a competitor.
Return ONLY JSON:
{"competitors": [{"name": "...", "website": "...", "positioning": "...", "strengths": ["..."], "weaknesses": ["..."], "onlinePresence": "...", "sourceIds": [1]}],
 "report": "Markdown report with these sections: ## Market snapshot, ## Competitor breakdown, ## Gaps & opportunities, ## Recommended positioning for this client, ## Quick wins (first 30 days). Cite evidence like [2]."}`,
    { json: true }
  );

  await update(project.id, {
    competitors: Array.isArray(analysis.competitors) ? analysis.competitors.slice(0, 10) : [],
    competitor_report: String(analysis.report || ''),
    sources,
    live_search: live,
    status: 'competitors_ready',
    progress: null,
  });
}

/** "Yes, write a script" -> a plan of the script + the questions needed to write it well. */
export async function prepareScript(project, { language, scriptType }) {
  await update(project.id, { status: 'writing', progress: 'Planning the script…', script_language: language, script_type: scriptType });
  try {
    const out = await ai(
      `You are a creative director at a Tamil Nadu digital agency. Plan a ${SCRIPT_TYPES[scriptType] || scriptType} in ${language} for this client.

Requirement: ${JSON.stringify(project.requirement)}
Competitor analysis (use the gaps/positioning): ${(project.competitor_report || '').slice(0, 6000)}

Return ONLY JSON:
{"plan": "Markdown: **Concept** (1-2 lines), **Hook idea** (first 3 seconds / first line), **Structure** (bullets), **Why it will work** (tie to competitor gaps), **Length & format**",
 "questions": [{"id": "q1", "question": "...", "options": ["2-4 short suggested answers"]}]}
Ask 4-6 questions you genuinely need answered to write an excellent, specific script — e.g. the exact offer/price to mention, the call-to-action, who appears on camera / voice gender, shoot location or footage available, platform, must-say facts or banned claims. Don't ask things already in the requirement.`,
      { json: true }
    );
    const questions = (Array.isArray(out.questions) ? out.questions : []).slice(0, 6).map((q, i) => ({
      id: q.id || `q${i + 1}`,
      question: String(q.question || ''),
      options: Array.isArray(q.options) ? q.options.slice(0, 4).map(String) : [],
      answer: '',
    }));
    await update(project.id, { script_plan: String(out.plan || '').replace(/^s*markdown:s*/i, ''), script_questions: questions, status: 'questions_ready', progress: null });
  } catch (err) {
    await update(project.id, { status: 'competitors_ready', progress: null, error: err.message });
    throw err;
  }
  return getProject(project.id, project.organization_id);
}

/** Answers in -> research (trend search when available) -> the script. Background job. */
export async function startScript(project, { answers, feedback }) {
  const questions = (project.script_questions || []).map((q) => ({ ...q, answer: answers?.[q.id] ?? q.answer ?? '' }));
  await update(project.id, { script_questions: questions, status: 'writing', progress: 'Researching what works in this niche…', error: null });
  (async () => {
    const r = project.requirement || {};
    const trend = await webSearch(`best performing ${SCRIPT_TYPES[project.script_type] || 'video'} hooks ideas ${r.industry || ''} India 2026`);
    await update(project.id, { progress: `Writing the ${project.script_language} script…` });
    const script = await ai(
      `Write a finished, ready-to-shoot ${SCRIPT_TYPES[project.script_type] || project.script_type} in ${project.script_language} for this client.
${project.script_language.startsWith('Tamil') ? 'Write the spoken lines in natural, colloquial spoken Tamil (Tamil script), keeping common English business words as people actually say them — never stiff formal Tamil.' : ''}

Client requirement: ${JSON.stringify(r)}
Approved plan:
${project.script_plan}
Answers from the team:
${questions.map((q) => `- ${q.question} → ${q.answer || '(no answer — use your best judgement)'}`).join('\n')}
Competitor gaps to exploit: ${(project.competitor_report || '').slice(0, 3500)}
${trend?.length ? `What is working in this niche right now (from live search):\n${trend.map((t) => `- ${t.title}: ${t.snippet.slice(0, 300)}`).join('\n')}` : ''}
${feedback ? `\nREVISION REQUEST from the team — apply it to the previous script:\n${feedback}\n\nPrevious script:\n${project.script || ''}` : ''}

Format in Markdown:
# Title
**Duration / format** line
## Hook (first 3 seconds)
## Script — a table: | Time | Visual / shot | ${project.script_type === 'landing_page' || project.script_type === 'whatsapp_sequence' ? 'Copy' : 'Voiceover / dialogue'} | On-screen text |
## Call to action
## Caption & hashtags (if social)
## Shoot / production notes
Use only facts from the requirement and answers — no invented prices, awards or statistics.`
    );
    await update(project.id, { script, status: 'script_ready', progress: null });
  })().catch(async (err) => {
    console.error('[research] script failed:', err.message);
    await update(project.id, { status: 'questions_ready', progress: null, error: `Script failed: ${err.message}` });
  });
}
