import { query } from '../../config/db.js';
import { currentOrgId } from '../toolContext.js';

// Voice / chat access to the AI Campaign Agent (CRM → Meta Ads →
// Campaign Manager): start a campaign from a spoken brief, answer its
// questions in conversation, then publish (confirmation-gated — it spends
// money). Every step also opens the agent on screen so the user can watch.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pagePath = (draftId) => `/crm?tab=meta&sub=manage&agent=${draftId}`;

async function pickAdAccount(name) {
  const { rows } = await query(
    `SELECT a.ad_account_id, a.name, (SELECT count(*) FROM meta_campaigns c WHERE c.ad_account_id = a.id) AS campaigns
     FROM meta_ad_accounts a ORDER BY campaigns DESC, a.connected_at`
  );
  if (!rows.length) throw new Error('No Meta ad account is connected — connect Meta in CRM → Meta Ads first.');
  if (name) {
    const hit = rows.find((r) => r.name.toLowerCase().includes(String(name).toLowerCase()));
    if (!hit) throw new Error(`No ad account called "${name}". Connected: ${rows.map((r) => r.name).join(', ')}.`);
    return hit;
  }
  return rows[0]; // the account actually running campaigns
}

async function draftFor(id) {
  const orgId = currentOrgId();
  const { rows } = await query('SELECT * FROM meta_campaign_drafts WHERE id = $1 AND ($2::uuid IS NULL OR organization_id = $2)', [id, orgId]);
  if (!rows[0]) throw new Error('That campaign draft was not found — start a new one.');
  return rows[0];
}

/**
 * The draft a follow-up refers to: for answers, the newest one still
 * waiting for answers; for publishing, the newest ready plan.
 */
async function latestOpenDraft(userId, { for: purpose = 'answers' } = {}) {
  const statuses = purpose === 'publish' ? ['ready', 'failed'] : ['questions'];
  const { rows } = await query(
    `SELECT * FROM meta_campaign_drafts
     WHERE organization_id = $1 AND created_by = $2 AND status = ANY($3) ${purpose === 'publish' ? 'AND plan IS NOT NULL' : ''}
     ORDER BY created_at DESC LIMIT 1`,
    [currentOrgId(), userId, statuses]
  );
  return rows[0] || null;
}

/** Rough "same subject?" check between two briefs (word overlap, any language). */
function sameSubject(a, b) {
  const STOP = new Set(['a', 'an', 'the', 'for', 'with', 'and', 'in', 'of', 'to', 'on', 'meta', 'ad', 'ads', 'campaign', 'create', 'run', 'make', 'my', 'our', 'has', 'leads', 'lead']);
  const words = (s) => new Set(String(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w)));
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return false;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return common / Math.min(A.size, B.size) >= 0.5;
}

/** Waits (up to `ms`) while the agent's background step runs. */
async function waitWhileBusy(id, busy, ms) {
  let d = await draftFor(id);
  const until = Date.now() + ms;
  while (busy.includes(d.status) && Date.now() < until) {
    await sleep(1500);
    d = await draftFor(id);
  }
  return d;
}

function describeQuestions(d) {
  return d.questions
    .map((q) => {
      const rec = q.options?.find((o) => o.value === q.recommended)?.label || q.recommended || '';
      const opts = q.options?.length ? ` Options: ${q.options.map((o) => `${o.label} [${o.value}]`).join(' / ')}.` : '';
      return `- id "${q.id}": ${q.question}${opts} Recommended: ${rec}${q.recommended && rec !== q.recommended ? ` [${q.recommended}]` : ''}`;
    })
    .join('\n');
}

function describePlan(d) {
  const p = d.plan;
  const total = p.durationDays ? p.dailyBudget * p.durationDays : null;
  return `Plan "${p.name}": ${p.objectiveLabel} on ${p.pageName}; ₹${p.dailyBudget}/day ${p.durationDays ? `for ${p.durationDays} days (about ₹${total} total)` : 'until stopped'}; ${p.audience.cities.map((c) => c.name).join(', ') || 'India'}, age ${p.audience.ageMin}-${p.audience.ageMax}, ${p.audience.genders}. ${p.ads.length} ad versions with ${d.creatives.some((c) => c.source === 'upload') ? 'your photos' : 'designed posters'}.${p.warnings?.length ? ` Warnings: ${p.warnings.join(' | ')}` : ''}`;
}

/** @type {import('./types.js').ToolDefinition[]} */
export const metaAgentTools = [
  {
    name: 'start_meta_ad_campaign',
    module: 'meta_ads',
    description:
      'Start a BRAND-NEW Meta (Facebook/Instagram) ad campaign with the AI Campaign Agent from what the user wants to advertise, e.g. "run an ad for social media management with shoots" / "website leads-க்கு campaign போடு". It picks the strategy and returns the questions it needs — ask the user those questions (briefly, suggesting the recommended answers). IMPORTANT: if you already started a campaign in this conversation and asked its questions, the user\'s next message is their ANSWERS — call answer_meta_ad_campaign, never this tool again.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        brief: { type: 'string', description: 'What to advertise and any details the user gave, in their words' },
        adAccountName: { type: 'string', description: 'Only if the user named a specific ad account' },
        forceNew: { type: 'boolean', description: 'Only true if the user clearly wants a DIFFERENT, additional campaign while another one is still waiting for answers' },
      },
      required: ['brief'],
    },
    handler: async (a, ctx) => {
      const organizationId = currentOrgId();
      if (!organizationId) throw new Error('This needs an organization — open "View as organization" first.');
      // Chat history doesn't carry tool results, so the model sometimes
      // re-starts the campaign when the user is really answering its
      // questions. Guard: a campaign still waiting for answers wins.
      if (!a.forceNew) {
        const { rows } = await query(
          `SELECT id, brief, created_at FROM meta_campaign_drafts
           WHERE organization_id = $1 AND created_by = $2 AND status = 'questions' AND created_at > now() - interval '30 minutes'
           ORDER BY created_at DESC LIMIT 1`,
          [organizationId, ctx.userId]
        );
        if (rows[0] && sameSubject(a.brief, rows[0].brief)) {
          return {
            content: `A campaign is already waiting for the user's answers (started ${Math.max(1, Math.round((Date.now() - new Date(rows[0].created_at).getTime()) / 60000))} min ago): "${rows[0].brief}". The user's message is most likely their answers — call answer_meta_ad_campaign NOW with their answers (it finds that campaign by itself; use recommended values for anything not mentioned). Only if they clearly asked for a different, additional campaign, call start_meta_ad_campaign again with forceNew=true.`,
            meta: { navigate: pagePath(rows[0].id) },
          };
        }
      }
      const acc = await pickAdAccount(a.adAccountName);
      const { startDraft } = await import('../../services/metaCampaignAgent.service.js');
      const draft = await startDraft({ organizationId, userId: ctx.userId, adAccountId: acc.ad_account_id, brief: a.brief });
      const d = await waitWhileBusy(draft.id, ['analyzing'], 30000);
      if (d.status === 'failed') return { content: `The agent couldn't plan this: ${d.error}`, meta: { navigate: pagePath(d.id) } };
      if (d.status !== 'questions') return { content: 'The agent is still thinking — it will appear on screen in a moment.', meta: { navigate: pagePath(d.id) } };
      return {
        content: `Draft id: ${d.id} (ad account: ${acc.name}).
Recommended strategy: ${d.strategy?.summary} — ${d.strategy?.why}
Questions (recommended answers in brackets are the option values to send):
${describeQuestions(d)}
NEXT: tell the user the recommendation in one or two sentences, then ask the 2-4 most important questions (which package/offer, budget, cities, how long) — offering the recommended answers — and ask if the rest can go with your recommendations. Photos can't be sent by voice: use creative "generate" unless they'll upload on screen. Then call answer_meta_ad_campaign with ALL answers keyed by id.`,
        meta: { navigate: pagePath(d.id) },
      };
    },
  },
  {
    name: 'answer_meta_ad_campaign',
    module: 'meta_ads',
    description:
      "Send the user's answers (or 'go with your recommendations' / 'ok') to the campaign you already started and asked questions about — no draftId needed, it finds the open campaign. It then builds the campaign (audience, budget, 3 ad versions, designed posters) and returns the plan to read back. Use the option values given; for anything the user didn't change, send the recommended value.",
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        draftId: { type: 'string', description: 'The draft id from start_meta_ad_campaign (omit to use the latest open draft)' },
        answers: { type: 'object', description: 'Map of question id → answer value, e.g. {"objective":"whatsapp","dailyBudget":"500","cities":"Salem, Erode","creative":"generate"}' },
      },
      required: ['answers'],
    },
    handler: async (a, ctx) => {
      const d0 = a.draftId ? await draftFor(a.draftId) : await latestOpenDraft(ctx.userId, { for: 'answers' });
      if (!d0) throw new Error('No campaign draft is waiting for answers — start one first.');
      if (!['questions', 'ready', 'failed'].includes(d0.status)) throw new Error('The agent is busy with this campaign — wait a moment.');
      // The model doesn't always use the exact question ids — map the usual
      // variants, and pull numbers out of phrases like "7 days" / "₹300".
      const given = { ...(a.answers || {}) };
      const ALIASES = {
        dailyBudget: ['budget', 'daily_budget', 'dailybudget', 'budgetPerDay', 'amount'],
        durationDays: ['duration', 'days', 'duration_days', 'runDays', 'period'],
        cities: ['city', 'location', 'locations', 'areas', 'area'],
        audience: ['target', 'targetAudience', 'age', 'ageRange'],
        objective: ['goal', 'contact', 'contactMethod'],
        language: ['lang', 'adLanguage'],
        creative: ['photos', 'images', 'poster', 'posters'],
      };
      for (const [id, names] of Object.entries(ALIASES)) {
        if (given[id] == null) {
          const hit = names.find((n) => given[n] != null);
          if (hit) given[id] = given[hit];
        }
      }
      const num = (v) => {
        const m = String(v ?? '').replace(/,/g, '').match(/\d+/);
        return m ? m[0] : null;
      };
      if (given.dailyBudget != null) given.dailyBudget = num(given.dailyBudget) ?? given.dailyBudget;
      if (given.durationDays != null) {
        given.durationDays = /until|stop|ongoing|always|நிறுத்/i.test(String(given.durationDays)) ? '0' : num(given.durationDays) ?? given.durationDays;
      }
      if (Array.isArray(given.cities)) given.cities = given.cities.join(', ');
      // Fill anything not mentioned with the agent's recommendation.
      const answers = Object.fromEntries(
        d0.questions.map((q) => [q.id, String(given[q.id] ?? d0.answers?.[q.id] ?? q.recommended ?? '')])
      );
      if (answers.creative === 'upload') answers.creative = 'generate'; // photos can't come through voice
      const { submitAnswers } = await import('../../services/metaCampaignAgent.service.js');
      await submitAnswers(d0, { answers, photos: [] });
      const d = await waitWhileBusy(d0.id, ['planning'], 60000);
      if (d.status === 'failed') return { content: `Building the campaign failed: ${d.error}`, meta: { navigate: pagePath(d.id) } };
      if (d.status !== 'ready') return { content: 'Still designing the posters — the preview will appear on screen shortly.', meta: { navigate: pagePath(d.id) } };
      return {
        content: `${describePlan(d)}
The preview with the posters is on screen. Read the plan back briefly (name, budget per day and total, where, how long, and the key warnings — especially funds/spending limit), then ask "shall I publish it?". Only if they clearly agree, call publish_meta_ad_campaign.`,
        meta: { navigate: pagePath(d.id) },
      };
    },
  },
  {
    name: 'publish_meta_ad_campaign',
    module: 'meta_ads',
    description: 'Publish the campaign the AI Campaign Agent prepared — it goes live on Meta and starts spending its budget. Only after the user clearly agreed to publish.',
    destructive: true,
    parameters: {
      type: 'object',
      properties: { draftId: { type: 'string', description: 'Draft id (omit for the latest ready draft)' } },
    },
    summarize: async (a, ctx) => {
      const d = a.draftId ? await draftFor(a.draftId) : await latestOpenDraft(ctx.userId, { for: 'publish' });
      if (!d?.plan) throw new Error('No campaign plan is ready to publish yet.');
      const p = d.plan;
      const total = p.durationDays ? p.dailyBudget * p.durationDays : null;
      return `Publish "${p.name}" on Meta — ₹${p.dailyBudget.toLocaleString('en-IN')}/day${total ? ` for ${p.durationDays} days (about ₹${total.toLocaleString('en-IN')})` : ' until stopped'}`;
    },
    handler: async (a, ctx) => {
      const d0 = a.draftId ? await draftFor(a.draftId) : await latestOpenDraft(ctx.userId, { for: 'publish' });
      if (!d0?.plan) throw new Error('No campaign plan is ready to publish yet.');
      const { publishDraft } = await import('../../services/metaCampaignAgent.service.js');
      await publishDraft(d0);
      const d = await waitWhileBusy(d0.id, ['publishing'], 90000);
      if (d.status === 'failed') return { content: `Publishing failed: ${d.error}`, meta: { navigate: pagePath(d.id) } };
      if (d.status !== 'published') return { content: 'Publishing is still running on Meta — the report will appear on screen.', meta: { navigate: pagePath(d.id) } };
      return {
        content: `Published "${d.plan.name}" — status ${d.result?.status}. Campaign id ${d.result?.campaignId}, ${(d.result?.adIds || []).length} ads. The full report is on screen. Tell the user it's live (after Meta's review) and mention any warning about funds or the spending limit.`,
        meta: { navigate: pagePath(d.id) },
      };
    },
  },
];
