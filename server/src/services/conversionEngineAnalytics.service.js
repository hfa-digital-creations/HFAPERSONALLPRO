import { query } from '../config/db.js';
import { getWhatsappAutonomyMode } from './workspaceSettings.service.js';
import { AGENTS } from '../ai-engine/agents/index.js';

// Every number here is derived from tables Phases 54-59 actually
// populate — no invented metrics. Two real limitations, disclosed rather
// than silently worked around: (1) "funnel stage timings" from the
// original Phase 60 scope isn't tracked — deals have no stage-change
// history, only a current stage and updated_at, so this reports the
// current distribution across stages, not how long deals spend in each
// one (that would need a new stage-history table, not built here).
// (2) "AI vs human message ratio" is real, but nothing in this app lets
// a human compose a reply through the WhatsApp integration yet — a human
// only ever approves/declines an AI draft, never writes one — so
// sender_type='human' will honestly read as zero until that capability
// exists, not because this query is wrong.
export async function getConversionEngineOverview() {
  const [dealsByStageResult, messagesBySenderResult, followUpStatsResult, draftStatsResult, autonomyMode] = await Promise.all([
    query(
      `SELECT ps.name AS stage, ps.sort_order AS "sortOrder", ps.is_won AS "isWon", ps.is_lost AS "isLost", COUNT(d.id)::int AS count
       FROM pipeline_stages ps
       JOIN pipelines p ON p.id = ps.pipeline_id AND p.is_default = true
       LEFT JOIN deals d ON d.stage_id = ps.id
       GROUP BY ps.id, ps.name, ps.sort_order, ps.is_won, ps.is_lost
       ORDER BY ps.sort_order`
    ),
    query(
      `SELECT sender_type AS "senderType", COUNT(*)::int AS count
       FROM whatsapp_messages
       WHERE direction = 'outbound' AND sender_type IS NOT NULL
       GROUP BY sender_type`
    ),
    // A permanent log (client_activities), unlike whatsapp_conversations
    // .follow_up_stage which resets to 0 the moment a lead replies —
    // using the activity log is what makes "did this follow-up lead to
    // a reply" answerable at all, since the live stage counter alone
    // can't distinguish "never needed a follow-up" from "got one, then
    // replied" once the reset has happened.
    query(
      `WITH followups AS (
         SELECT ca.client_id, ca.created_at AS followup_at
         FROM client_activities ca
         WHERE ca.content LIKE 'WhatsApp follow-up%'
       )
       SELECT
         COUNT(*)::int AS "totalSent",
         COUNT(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM whatsapp_messages m
           JOIN whatsapp_conversations wc ON wc.id = m.conversation_id
           WHERE wc.client_id = f.client_id AND m.direction = 'inbound' AND m.created_at > f.followup_at
         ))::int AS "gotReplyAfter"
       FROM followups f`
    ),
    query(
      `SELECT status, COUNT(*)::int AS count FROM whatsapp_pending_actions GROUP BY status`
    ),
    getWhatsappAutonomyMode(),
  ]);

  const draftCounts = Object.fromEntries(draftStatsResult.rows.map((r) => [r.status, r.count]));
  const messageCounts = Object.fromEntries(messagesBySenderResult.rows.map((r) => [r.senderType, r.count]));

  return {
    agents: AGENTS.map((a) => ({ key: a.key, name: a.name, description: a.description, triggeredBy: a.triggeredBy })),
    dealsByStage: dealsByStageResult.rows,
    messagesBySender: { ai: messageCounts.ai || 0, human: messageCounts.human || 0, system: messageCounts.system || 0 },
    followUpEffectiveness: {
      totalSent: followUpStatsResult.rows[0]?.totalSent || 0,
      gotReplyAfter: followUpStatsResult.rows[0]?.gotReplyAfter || 0,
    },
    autonomyMode,
    pendingDrafts: draftCounts.pending || 0,
    resolvedDrafts: { approved: draftCounts.approved || 0, declined: draftCounts.declined || 0 },
  };
}
