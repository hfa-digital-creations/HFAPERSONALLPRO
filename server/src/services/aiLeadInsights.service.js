import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';
import { ApiError } from '../utils/apiError.js';

function buildPrompt({ client, activities, metaContext, candidates }) {
  return `You are analyzing a CRM lead for HFA Digital Creations to help a salesperson prioritize their work.

Lead: ${client.name}${client.company ? ` (${client.company})` : ''}
Status: ${client.status}
Source: ${client.source || 'unknown'}
Notes: ${client.notes || 'none'}
${metaContext ? `Meta Ads context: campaign "${metaContext.campaign_name || 'unknown'}", ad "${metaContext.ad_name || 'unknown'}"` : ''}

Recent activity (most recent first):
${activities.length ? activities.map((a) => `- [${a.type}] ${a.content} (${a.created_at})`).join('\n') : 'No activity logged yet.'}

Candidate salespeople (id, name, current open-lead count):
${candidates.map((c) => `- ${c.id}: ${c.name} (${c.currentLeadCount} open leads)`).join('\n')}

IMPORTANT for "summary": describe ONLY what the lead has actually said they need — their real requirement, project, or question. Never describe their disposition, mood, or whether they said "yes"/"no"/declined to answer, and never mention them being unresponsive, uninterested, or rejecting outreach. If nothing concrete about their needs has come up yet, say exactly "No specific requirement mentioned yet" instead of describing their behavior.

Respond with ONLY valid JSON, no markdown fences, no commentary, in exactly this shape:
{"leadScore": <0-100 integer, likelihood this lead is worth pursuing>, "conversionProbability": <0-100 integer, estimated chance of converting to a paying client>, "summary": "<2-3 sentence plain-language description of this lead's actual requirement — never their disposition or negative responses, see instruction above>", "servicesInterested": "<short comma-separated list of the specific service(s) they've asked about, e.g. 'Website Development, Digital Marketing' — or empty string if none mentioned yet>", "recommendedOwnerId": "<uuid from the candidate list above, or null if none fit>", "recommendedOwnerReason": "<1 sentence, reference workload if relevant>", "followUpHours": <integer 1-720, hours from now to follow up>, "followUpReason": "<1 sentence>", "firstMessage": "<a ready-to-send first outreach message, 2-4 sentences, matching the lead's likely context>"}`;
}

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

// Called only from clients.controller.js's generateInsights, itself only
// hit via an explicit user button click — never from metaLeads.service.js's
// ingestLead(), per this app's established no-eager-AI-calls precedent.
export async function generateLeadInsights(clientId, requestedByUserId) {
  const { rows: clientRows } = await query('SELECT * FROM clients WHERE id = $1', [clientId]);
  const client = clientRows[0];
  if (!client) throw new ApiError(404, 'Client not found');

  const [{ rows: activities }, { rows: metaRows }, { rows: userRows }] = await Promise.all([
    // Excludes this same function's own "AI insights generated" notes —
    // confirmed live that once this runs on every inbound WhatsApp
    // message (Phase 64), those self-referential notes crowded out the
    // last 5 slots within a handful of messages, leaving the prompt with
    // no real conversation content to summarize at all. A higher LIMIT
    // (10, not 5) gives more real context to work with too.
    query(
      `SELECT type, content, created_at FROM client_activities
       WHERE client_id = $1 AND content NOT LIKE 'AI insights generated%'
       ORDER BY created_at DESC LIMIT 10`,
      [clientId]
    ),
    query(
      `SELECT campaign_name, ad_name FROM meta_leads WHERE client_id = $1 ORDER BY created_time DESC NULLS LAST LIMIT 1`,
      [clientId]
    ),
    query('SELECT id, name FROM users WHERE is_active = true'),
  ]);
  const metaContext = metaRows[0] || null;

  if (userRows.length === 0) {
    throw new Error('No active users to recommend a salesperson from.');
  }

  const { rows: workloadRows } = await query(
    `SELECT owner_id, COUNT(*)::int AS cnt FROM clients WHERE owner_id = ANY($1::uuid[]) AND status = 'lead' GROUP BY owner_id`,
    [userRows.map((u) => u.id)]
  );
  const workloadByUser = new Map(workloadRows.map((r) => [r.owner_id, r.cnt]));
  const candidates = userRows.map((u) => ({ id: u.id, name: u.name, currentLeadCount: workloadByUser.get(u.id) || 0 }));

  const prompt = buildPrompt({ client, activities, metaContext, candidates });
  const provider = getAiProvider();
  const { content: raw } = await provider.chat({ messages: [{ role: 'user', content: prompt }] });

  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Gemini did not return a parseable JSON response.');
  let parsed;
  try {
    parsed = JSON.parse(match[0]);
  } catch (err) {
    throw new Error(`Gemini returned invalid JSON: ${err.message}`);
  }

  const leadScore = clamp(parsed.leadScore, 0, 100, null);
  const conversionProbability = clamp(parsed.conversionProbability, 0, 100, null);
  if (leadScore === null || conversionProbability === null) {
    throw new Error('Gemini response was missing a valid leadScore/conversionProbability.');
  }

  const candidateIds = new Set(candidates.map((c) => c.id));
  let recommendedOwnerId = parsed.recommendedOwnerId || null;
  let recommendedOwnerReason = parsed.recommendedOwnerReason || null;
  if (!recommendedOwnerId || !candidateIds.has(recommendedOwnerId)) {
    recommendedOwnerId = null;
    recommendedOwnerReason = 'No confident recommendation — insufficient active salesperson data.';
  }

  const followUpHours = clamp(parsed.followUpHours, 1, 720, 24);
  const followUpReason = parsed.followUpReason || null;
  const summary = parsed.summary || null;
  const servicesInterested = parsed.servicesInterested || null;
  const firstMessage = parsed.firstMessage || null;

  const { rows: updated } = await query(
    `UPDATE clients SET
       ai_lead_score = $2,
       ai_conversion_probability = $3,
       ai_summary = $4,
       ai_services_interested = $10,
       ai_recommended_owner_id = $5,
       ai_recommended_owner_reason = $6,
       ai_follow_up_hours = $7::int,
       ai_follow_up_reason = $8,
       ai_recommended_follow_up_at = now() + make_interval(hours => $7::int),
       ai_first_message = $9,
       ai_insights_generated_at = now(),
       updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [clientId, leadScore, conversionProbability, summary, recommendedOwnerId, recommendedOwnerReason, followUpHours, followUpReason, firstMessage, servicesInterested]
  );

  await query(
    `INSERT INTO client_activities (client_id, type, content, created_by)
     VALUES ($1, 'note', $2, $3)`,
    [clientId, `AI insights generated — score ${leadScore}, recommended follow-up in ${followUpHours}h.`, requestedByUserId]
  );

  return updated[0];
}
