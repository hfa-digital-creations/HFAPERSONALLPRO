import { query } from '../config/db.js';
import { sendConversationReply } from './whatsappConversation.service.js';
import { getWelcomeTemplate } from './whatsappTemplates.service.js';
import { getWhatsappAutonomyMode } from './workspaceSettings.service.js';

// Hours since last_outbound_at required before cadence step N (1-indexed)
// fires. Escalating gaps, not a fixed interval — "do not spam" from the
// original spec, not an arbitrary choice. Only one approved template is
// supported by this app today (Phase 56's whatsapp_templates, one row
// flagged is_welcome_template) — reused here as "the one configured
// cold-outbound template" rather than building a second template slot
// for a distinction (welcome vs. follow-up) Meta's own approval process
// would require a second submission for anyway.
const CADENCE_HOURS = [24, 48, 72, 96];
const MAX_STAGE = CADENCE_HOURS.length;

const CADENCE_MESSAGES = [
  (name) => `Hi ${name}, just checking in — still interested in learning more about our services? Happy to help with any questions!`,
  (name) => `Hi ${name}, following up again in case you missed my last message. Let us know if you'd like more info.`,
  (name) => `Hi ${name}, we don't want to keep bothering you — are you still interested? Just reply anytime and we'll pick things up.`,
  (name) => `Hi ${name}, this will be our last check-in for now. Feel free to reach out whenever you're ready — we're here to help!`,
];

// Every condition here is a real stop condition from the original spec:
// c.status = 'lead' stops once won/lost (Phase 52's own conversion
// definition: status <> 'lead'); wc.status = 'bot_active' stops on human
// takeover (Phase 58 sets pending_human/human_active) or closed; the
// first NOT EXISTS stops once the lead has actually replied since our
// last message; the second is a simple opt-out heuristic (a "stop"
// reply); the third avoids double-drafting a stage that already has an
// unresolved draft sitting in the approval queue.
async function findDueConversations() {
  const { rows } = await query(
    `SELECT wc.id AS conversation_id, wc.client_id, wc.lead_wa_id, wc.follow_up_stage, c.name AS client_name
     FROM whatsapp_conversations wc
     JOIN clients c ON c.id = wc.client_id
     WHERE wc.status = 'bot_active'
       AND c.status = 'lead'
       AND wc.follow_up_stage < $1
       AND wc.last_outbound_at IS NOT NULL
       AND wc.last_outbound_at <= now() - make_interval(hours => (ARRAY[24,48,72,96])[wc.follow_up_stage + 1])
       AND NOT EXISTS (
         SELECT 1 FROM whatsapp_messages m
         WHERE m.conversation_id = wc.id AND m.direction = 'inbound' AND m.created_at > wc.last_outbound_at
       )
       AND NOT EXISTS (
         SELECT 1 FROM whatsapp_messages m2
         WHERE m2.conversation_id = wc.id AND m2.direction = 'inbound' AND m2.body ~* '\\mstop\\M'
       )
       AND NOT EXISTS (
         SELECT 1 FROM whatsapp_pending_actions pa WHERE pa.conversation_id = wc.id AND pa.status = 'pending'
       )`,
    [MAX_STAGE]
  );
  return rows;
}

// The scheduled job's handler — called fresh every tick, re-deriving
// "what's due" entirely from the database each time (see scheduler
// /index.js's own comment on why this isn't the BullMQ-style risk this
// app has already rejected). Never throws past a single conversation's
// own failure — one lead's send error can't block the rest of the batch.
export async function runDueFollowUps() {
  const due = await findDueConversations();
  if (due.length === 0) return { due: 0 };

  const mode = await getWhatsappAutonomyMode();
  const template = await getWelcomeTemplate();
  let sent = 0;
  let drafted = 0;
  let skipped = 0;

  for (const conv of due) {
    if (!template) {
      skipped++;
      continue; // honest no-op, not a crash -- logged once in the return summary below
    }

    const stage = conv.follow_up_stage + 1;
    const body = CADENCE_MESSAGES[conv.follow_up_stage](conv.client_name || 'there');
    const conversation = { id: conv.conversation_id, client_id: conv.client_id };

    try {
      if (mode === 'fully_autonomous') {
        await sendConversationReply(conversation, conv.lead_wa_id, body, template);
        sent++;
      } else {
        await query(
          `INSERT INTO whatsapp_pending_actions (conversation_id, drafted_body, message_type, template_name) VALUES ($1,$2,'template',$3)`,
          [conv.conversation_id, body, template.name]
        );
        drafted++;
      }

      // Stage advances once an attempt is made (sent or drafted), not
      // only once approved — the "no pending action already exists"
      // check above is what actually prevents double-drafting the same
      // stage, so this can safely advance immediately rather than
      // waiting on a human's later approve/decline click.
      await query(`UPDATE whatsapp_conversations SET follow_up_stage = $2 WHERE id = $1`, [conv.conversation_id, stage]);
      await query(`UPDATE clients SET ai_recommended_follow_up_at = now() + make_interval(hours => $2::int) WHERE id = $1`, [
        conv.client_id,
        CADENCE_HOURS[Math.min(stage, MAX_STAGE - 1)],
      ]);
      await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'note', $2)`, [
        conv.client_id,
        `WhatsApp follow-up (stage ${stage}/${MAX_STAGE}) ${mode === 'fully_autonomous' ? 'sent' : 'drafted for approval'}.`,
      ]);
    } catch (err) {
      await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'note', $2)`, [
        conv.client_id,
        `WhatsApp follow-up (stage ${stage}/${MAX_STAGE}) failed: ${err.message}.`,
      ]);
    }
  }

  return { due: due.length, sent, drafted, skipped };
}
