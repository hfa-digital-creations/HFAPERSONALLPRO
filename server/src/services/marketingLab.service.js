import { query } from '../config/db.js';
import { webSearch } from './researchStudio.service.js';

/**
 * Marketing Strategy Lab: research-backed marketing plans and focused AI
 * marketing tools. Plans use proven frameworks (ICP/personas, positioning,
 * full-funnel, channel mix with budget split, offer design, content
 * pillars, a 30-day calendar, KPIs and an A/B test plan) and live trend
 * research when web search is available. Nothing is invented as fact:
 * benchmarks are labelled as typical ranges, never as this client's data.
 */

async function ai(prompt, { json = false } = {}) {
  const { getAiProvider } = await import('../ai-engine/index.js');
  const { content } = await getAiProvider().chat({ messages: [{ role: 'user', content: prompt }] });
  if (!json) return (content || '').trim();
  const match = (content || '').match(/\{[\s\S]*\}/);
  if (!match) throw new Error('The AI did not return structured data. Please retry.');
  return JSON.parse(match[0]);
}

async function update(id, fields) {
  const keys = Object.keys(fields);
  const values = keys.map((k) => (fields[k] !== null && typeof fields[k] === 'object' ? JSON.stringify(fields[k]) : fields[k]));
  await query(
    `UPDATE marketing_plans SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1`,
    [id, ...values]
  );
}

export async function listPlans(organizationId) {
  const { rows } = await query(
    `SELECT id, title, status, progress, live_search, created_at FROM marketing_plans
     WHERE organization_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`,
    [organizationId]
  );
  return rows;
}

export async function getPlan(id, organizationId) {
  const { rows } = await query('SELECT * FROM marketing_plans WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL', [id, organizationId]);
  return rows[0] || null;
}

export async function createPlan({ organizationId, userId, inputs }) {
  let research = null;
  if (inputs.researchProjectId) {
    const { rows } = await query('SELECT * FROM research_projects WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL', [
      inputs.researchProjectId,
      organizationId,
    ]);
    research = rows[0] || null;
  }
  const title = (inputs.business || research?.title || 'Marketing plan').slice(0, 180);
  const { rows } = await query(
    `INSERT INTO marketing_plans (organization_id, created_by, research_project_id, title, inputs, progress)
     VALUES ($1, $2, $3, $4, $5, 'Starting…') RETURNING *`,
    [organizationId, userId, research?.id || null, `Plan: ${title}`, JSON.stringify(inputs)]
  );
  const plan = rows[0];
  runPlan(plan, inputs, research).catch(async (err) => {
    console.error('[marketing] plan failed:', err.message);
    await update(plan.id, { status: 'failed', error: err.message, progress: null });
  });
  return plan;
}

async function runPlan(plan, inputs, research) {
  const req = research?.requirement || {};
  const industry = inputs.industry || req.industry || '';
  const location = inputs.location || req.location || 'Tamil Nadu, India';

  await update(plan.id, { progress: 'Researching trends and what is working now…' });
  const evidence = [];
  const queries = [
    `${industry} marketing trends India 2026`,
    `${industry} instagram reels content ideas ${location}`,
    `${industry} customer acquisition strategy small business India`,
  ];
  let live = false;
  for (const q of queries) {
    const results = await webSearch(q);
    if (!results) break;
    live = true;
    for (const r of results.slice(0, 4)) if (!evidence.some((e) => e.url === r.url)) evidence.push(r);
  }

  await update(plan.id, { progress: 'Building the strategy…' });
  const numbered = evidence.map((e, i) => `[${i + 1}] ${e.title} — ${e.url}\n${e.snippet}`).join('\n\n');
  const out = await ai(
    `You are a world-class growth marketer for Indian SMBs (Tamil Nadu focus). Build an advanced, practical marketing plan.

BUSINESS: ${inputs.business || req.businessName || 'the client'} — ${industry}, ${location}
OFFERING: ${inputs.offering || req.whatTheyOffer || 'see requirement'}
GOAL: ${inputs.goal || (req.goals || []).join(', ') || 'grow qualified leads and sales'}
MONTHLY BUDGET: ${inputs.budget || req.budget || 'not stated — give a lean and a growth option'}
CHANNELS AVAILABLE: ${(inputs.channels || []).join(', ') || 'recommend the best mix'}
AUDIENCE NOTES: ${inputs.audience || req.targetAudience || 'infer carefully'}
PLAN LANGUAGE FOR CONTENT: ${inputs.contentLanguage || 'Tamil + English mix'}
${research?.competitor_report ? `COMPETITOR ANALYSIS (from research):\n${research.competitor_report.slice(0, 5000)}` : ''}
${evidence.length ? `LIVE TREND RESEARCH (cite like [2]):\n${numbered}` : 'No live trend research available — rely on established best practice, and say so.'}

Use these frameworks: ICP + 2 buyer personas (pains, desires, objections, where they hang out); positioning statement + unique mechanism; full funnel (awareness → consideration → conversion → retention/referral) with specific tactics per stage; channel mix with a rupee budget split; an irresistible offer (value stack, risk reversal, urgency only if genuine); 3-5 content pillars; lead magnet; WhatsApp follow-up automation; retargeting; KPIs with typical benchmark ranges (clearly labelled as typical, not guaranteed); a 2-week A/B test plan; a 90-day roadmap.
Never invent statistics about this business. Typical benchmarks must be labelled "typical range".

Return ONLY JSON:
{"plan": "Markdown with ## sections: Executive summary, Ideal customer & personas, Positioning, Offer, Funnel strategy, Channel mix & budget (a table), Content pillars, Lead magnet & WhatsApp automation, Retargeting, KPIs & targets (a table), A/B test plan, 90-day roadmap",
 "calendar": [{"day": 1, "platform": "instagram|facebook|linkedin|youtube|whatsapp|google", "format": "reel|carousel|post|story|ad|broadcast|blog", "pillar": "...", "topic": "...", "hook": "first line, in the content language"}],
 "kpis": [{"metric": "...", "target": "...", "why": "..."}]}
The calendar must have 30 entries (days 1-30), realistic for a small team.`,
    { json: true }
  );

  await update(plan.id, {
    plan: String(out.plan || ''),
    calendar: (Array.isArray(out.calendar) ? out.calendar : []).slice(0, 31),
    kpis: Array.isArray(out.kpis) ? out.kpis.slice(0, 12) : [],
    sources: evidence.map((e) => ({ title: e.title, url: e.url })),
    live_search: live,
    status: 'ready',
    progress: null,
  });
}

/** Turns a plan's 30-day calendar into content items, dated from startDate. */
export async function addCalendarToContent(plan, { startDate, userId }) {
  const start = new Date(`${startDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) throw new Error('Invalid start date');
  const items = Array.isArray(plan.calendar) ? plan.calendar : [];
  let added = 0;
  for (const entry of items) {
    const day = Math.max(1, Number(entry.day) || 1);
    const date = new Date(start.getTime() + (day - 1) * 86400e3).toISOString().slice(0, 10);
    const platform = ['instagram', 'facebook', 'linkedin', 'google', 'youtube', 'whatsapp'].includes(entry.platform) ? entry.platform : 'general';
    await query(
      `INSERT INTO content_items (organization_id, platform, topic, hook, caption, hashtags, suggested_posting_time, created_by, scheduled_for, format, plan_id)
       VALUES ($1, $2, $3, $4, $5, '', $6, $7, $8, $9, $10)`,
      [plan.organization_id, platform, String(entry.topic || '').slice(0, 200), entry.hook || '', `Pillar: ${entry.pillar || '-'}`, date, userId, date, entry.format || null, plan.id]
    );
    added++;
  }
  return added;
}

// ---------------- AI tools ----------------

export const MARKETING_TOOLS = {
  hooks: {
    label: 'Hook generator',
    description: '10 scroll-stopping hooks, each using a different psychological trigger.',
    fields: ['topic', 'audience', 'language'],
  },
  ad_copy: {
    label: 'Ad copy A/B variants',
    description: 'Meta + Google ad variants within character limits, each testing one angle.',
    fields: ['product', 'offer', 'audience', 'language'],
  },
  offer: {
    label: 'Offer builder',
    description: 'Turn a plain service into a value-stacked offer with bonuses and risk reversal.',
    fields: ['product', 'price', 'audience'],
  },
  persona: {
    label: 'Buyer persona builder',
    description: 'Detailed personas: pains, desires, objections, channels, buying triggers.',
    fields: ['product', 'audience'],
  },
  trends: {
    label: 'Trend research (live)',
    description: 'What is trending right now in a niche, with sources, and how to use it.',
    fields: ['topic'],
  },
  repurpose: {
    label: 'Content repurposer',
    description: 'One idea → reel script, carousel, post, WhatsApp broadcast and email.',
    fields: ['topic', 'language'],
  },
};

export async function runMarketingTool(tool, inputs) {
  const v = (k, d = '') => String(inputs?.[k] || d).slice(0, 1500);
  const lang = v('language', 'Tamil + English mix');
  switch (tool) {
    case 'hooks':
      return {
        output: await ai(
          `Write 10 scroll-stopping opening hooks (first line / first 3 seconds) for content about "${v('topic')}" for ${v('audience', 'Tamil Nadu audience')}, in ${lang}.
Each must use a DIFFERENT trigger: curiosity gap, pattern interrupt, bold claim (truthful), pain point, social proof (no fake numbers), contrarian, question, mistake/warning, before-after, urgency (only genuine).
Markdown table: | # | Trigger | Hook | Why it works |`
        ),
      };
    case 'ad_copy':
      return {
        output: await ai(
          `Create ad copy for ${v('product')}${v('offer') ? ` — offer: ${v('offer')}` : ''}, audience: ${v('audience', 'local customers in Tamil Nadu')}, language: ${lang}.
## Meta ads — 4 variants, each testing ONE angle (pain, desire, social proof, offer). For each: Primary text (≤125 chars), Headline (≤40 chars), Description (≤30 chars), CTA button.
## Google search ads — 2 variants: 5 headlines (≤30 chars each) and 2 descriptions (≤90 chars each).
## What to test first and how to read the results.
No invented statistics or testimonials.`
        ),
      };
    case 'offer':
      return {
        output: await ai(
          `Design an irresistible offer for: ${v('product')} at ${v('price', 'its current price')}, for ${v('audience', 'local SMB customers')}.
Sections: ## Core offer (dream outcome, perceived likelihood, time to result, effort) ## Value stack (table: item | what they get | perceived value in ₹) ## Bonuses ## Risk reversal / guarantee (only ones a small business can honour) ## Genuine scarcity/urgency options ## Offer name ideas ## How to present it on a sales call (5 lines).`
        ),
      };
    case 'persona':
      return {
        output: await ai(
          `Build 3 detailed buyer personas for ${v('product')} (${v('audience', 'Tamil Nadu market')}). For each: name & snapshot, demographics, a day in their life, top pains, desires, objections + how to answer each, where they spend time online, trigger events that make them buy now, messaging that resonates (in their words), and which content format converts them. Markdown.`
        ),
      };
    case 'trends': {
      const results = await webSearch(`${v('topic')} trends India 2026`);
      const results2 = results ? await webSearch(`${v('topic')} viral content ideas instagram India`) : null;
      const all = [...(results || []), ...(results2 || [])].slice(0, 10);
      if (!all.length) {
        return { output: '**Live web search is unavailable right now**, so no trend claims are made. Add a working TAVILY_API_KEY to enable this tool.', sources: [] };
      }
      return {
        output: await ai(
          `From these live search results, report what is trending for "${v('topic')}" in India and how a small Tamil Nadu business can use each trend this month. Cite like [2]. Only use what the sources support.
## Top trends (each: what it is, evidence, how to use it, content idea)
## Formats & hooks working now
## What to avoid

${all.map((r, i) => `[${i + 1}] ${r.title} — ${r.url}\n${r.snippet}`).join('\n\n')}`
        ),
        sources: all.map((r) => ({ title: r.title, url: r.url })),
      };
    }
    case 'repurpose':
      return {
        output: await ai(
          `Repurpose this one idea into a full content set in ${lang}: "${v('topic')}".
## Reel script (30s) — table: | Time | Visual | Voiceover | On-screen text |
## Carousel (7 slides) — slide-by-slide text
## Feed post caption + 8 hashtags
## WhatsApp broadcast message (short, friendly, one CTA)
## Email (subject + 120-word body)
## LinkedIn post (professional angle)`
        ),
      };
    default:
      throw new Error('Unknown tool');
  }
}
