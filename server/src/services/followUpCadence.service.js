import { query } from '../config/db.js';
import { sendMessage } from './whatsappWeb.service.js';
import { getWhatsappAutonomyMode } from './workspaceSettings.service.js';

// Hours since last_outbound_at required before cadence step N (1-indexed)
// fires. Escalating gaps, not a fixed interval — "do not spam" from the
// original spec, not an arbitrary choice. No template lookup here
// anymore — whatsapp-web.js sends free text with no Meta approval step,
// so the old "no approved template configured -> skip" gate is gone.
const CADENCE_HOURS = [24, 48, 72, 96];
const MAX_STAGE = CADENCE_HOURS.length;

const CADENCE_MESSAGES = [
  (name) => `Hi ${name}, just checking in — still interested in learning more about our services? Happy to help with any questions!`,
  (name) => `Hi ${name}, following up again in case you missed my last message. Let us know if you'd like more info.`,
  (name) => `Hi ${name}, we don't want to keep bothering you — are you still interested? Just reply anytime and we'll pick things up.`,
  (name) => `Hi ${name}, this will be our last check-in for now. Feel free to reach out whenever you're ready — we're here to help!`,
];

// Every condition here is a real stop condition from the original spec:
// c.status = 'lead' stops once won/lost; wc.status = 'bot_active' stops
// on human takeover or closed; the first NOT EXISTS stops once the lead
// has actually replied since our last message; the second is a simple
// opt-out heuristic (a "stop" reply); the third avoids double-drafting a
// stage that already has an unresolved draft sitting in the approval
// queue. Joined through whatsapp_web_contacts for client_id since chats
// don't carry it directly — only their contact does.
async function findDueConversations() {
  const { rows } = await query(
    `SELECT wc.id AS chat_id, wc.whatsapp_web_account_id AS account_id, ct.client_id, wc.follow_up_stage, c.name AS client_name
     FROM whatsapp_web_chats wc
     JOIN whatsapp_web_contacts ct ON ct.id = wc.contact_id
     JOIN clients c ON c.id = ct.client_id
     WHERE wc.status = 'bot_active'
       AND c.status = 'lead'
       AND wc.follow_up_stage < $1
       AND wc.last_outbound_at IS NOT NULL
       AND wc.last_outbound_at <= now() - make_interval(hours => (ARRAY[24,48,72,96])[wc.follow_up_stage + 1])
       AND NOT EXISTS (
         SELECT 1 FROM whatsapp_web_messages m
         WHERE m.chat_id = wc.id AND m.direction = 'inbound' AND m.created_at > wc.last_outbound_at
       )
       AND NOT EXISTS (
         SELECT 1 FROM whatsapp_web_messages m2
         WHERE m2.chat_id = wc.id AND m2.direction = 'inbound' AND m2.body ~* '\\mstop\\M'
       )
       AND NOT EXISTS (
         SELECT 1 FROM whatsapp_web_pending_actions pa WHERE pa.chat_id = wc.id AND pa.status = 'pending'
       )`,
    [MAX_STAGE]
  );
  return rows;
}

// The scheduled job's handler — called fresh every tick, re-deriving
// "what's due" entirely from the database each time. Never throws past a
// single conversation's own failure — one lead's send error can't block
// the rest of the batch.
export async function runDueFollowUps() {
  const due = await findDueConversations();
  if (due.length === 0) return { due: 0 };

  const mode = await getWhatsappAutonomyMode();
  let sent = 0;
  let drafted = 0;

  for (const conv of due) {
    const stage = conv.follow_up_stage + 1;
    const body = CADENCE_MESSAGES[conv.follow_up_stage](conv.client_name || 'there');

    try {
      if (mode === 'fully_autonomous') {
        await sendMessage({ accountId: conv.account_id, chatId: conv.chat_id, body, senderType: 'ai' });
        sent++;
      } else {
        await query(`INSERT INTO whatsapp_web_pending_actions (chat_id, drafted_body) VALUES ($1, $2)`, [
          conv.chat_id,
          body,
        ]);
        drafted++;
      }

      // Stage advances once an attempt is made (sent or drafted), not
      // only once approved — the "no pending action already exists"
      // check above is what actually prevents double-drafting the same
      // stage, so this can safely advance immediately rather than
      // waiting on a human's later approve/decline click.
      await query(`UPDATE whatsapp_web_chats SET follow_up_stage = $2 WHERE id = $1`, [conv.chat_id, stage]);
      await query(`UPDATE clients SET ai_recommended_follow_up_at = now() + make_interval(hours => $2::int) WHERE id = $1`, [
        conv.client_id,
        CADENCE_HOURS[Math.min(stage, MAX_STAGE - 1)],
      ]);
      await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'whatsapp_web', $2)`, [
        conv.client_id,
        `WhatsApp follow-up (stage ${stage}/${MAX_STAGE}) ${mode === 'fully_autonomous' ? 'sent' : 'drafted for approval'}.`,
      ]);
    } catch (err) {
      await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'whatsapp_web', $2)`, [
        conv.client_id,
        `WhatsApp follow-up (stage ${stage}/${MAX_STAGE}) failed: ${err.message}.`,
      ]);
    }
  }

  return { due: due.length, sent, drafted };
}
