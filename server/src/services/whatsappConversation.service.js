import { query } from '../config/db.js';
import { decrypt } from './encryption.service.js';
import { sendTextMessage, sendTemplateMessage, getDefaultPhoneNumberWithToken } from './whatsapp.service.js';
import { runWhatsAppOrchestratorTurn } from '../ai-engine/whatsappOrchestrator.js';
import { getWhatsappAutonomyMode } from './workspaceSettings.service.js';
import { requestHumanHandoff } from './humanHandoff.service.js';
import { getIo } from '../sockets/index.js';
import { ApiError } from '../utils/apiError.js';

// Defense-in-depth alongside the AI's own request_human_handoff tool
// call: a fast, deterministic pre-check on the lead's own message, run
// BEFORE any Gemini call — catches obvious pricing/legal/contract terms
// even if the model doesn't recognize them as handoff-worthy, and skips
// an unnecessary AI turn entirely when it fires. \b word boundaries so
// "contract" doesn't also match inside an unrelated word.
const HANDOFF_KEYWORDS = /\b(contract|legal|lawsuit|sue|refund|chargeback|discount|lowest price|negotiate|custom quote|cancel my)\b/i;

export async function getOrCreateConversation(clientId, phoneNumberDbId, leadWaId) {
  const { rows } = await query(
    `INSERT INTO whatsapp_conversations (client_id, phone_number_id, lead_wa_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (client_id) DO UPDATE SET updated_at = now()
     RETURNING *`,
    [clientId, phoneNumberDbId, leadWaId]
  );
  return rows[0];
}

// Previously nothing surfaced whatsapp_conversations at all — there was
// no way, UI or API, to even discover which leads have a thread, let
// alone read it. last_message_at/last_message_preview so the UI can
// render a list without a second round-trip per row.
export async function listConversations() {
  const { rows } = await query(
    `SELECT wc.id, wc.client_id, c.name AS client_name, wc.lead_wa_id, wc.status,
            wc.follow_up_stage, wc.last_outbound_at, wc.updated_at,
            m.body AS last_message_preview, m.created_at AS last_message_at
     FROM whatsapp_conversations wc
     JOIN clients c ON c.id = wc.client_id
     LEFT JOIN LATERAL (
       SELECT body, created_at FROM whatsapp_messages
       WHERE conversation_id = wc.id ORDER BY created_at DESC LIMIT 1
     ) m ON true
     ORDER BY COALESCE(m.created_at, wc.updated_at) DESC`
  );
  return rows;
}

export async function getRecentMessages(conversationId, limit = 20) {
  const { rows } = await query(
    `SELECT sender_type, body, direction, created_at FROM whatsapp_messages
     WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [conversationId, limit]
  );
  return rows.reverse();
}

// Actually sends a reply and records it — shared by the fully_autonomous
// path here, the pending-action approval endpoint (whatsappMessages
// .controller.js), and the Phase 56 welcome-message send (leadWelcome
// .service.js), so there is exactly one place that calls the Graph API
// for an AI-drafted reply. `template` is required for any cold,
// business-initiated first contact (welcome messages) — free-form text
// only works once the lead has messaged first and opened the 24h window
// (Phase 55's reply-to-inbound case, still the default here).
export async function sendConversationReply(conversation, to, body, template = null) {
  const target = await getDefaultPhoneNumberWithToken();
  if (!target) throw new ApiError(503, 'No connected WhatsApp phone number — connect a WhatsApp Business Account first.');

  const accessToken = decrypt(target.encrypted_token);
  const result = template
    ? await sendTemplateMessage({
        phoneNumberId: target.phone_number_id,
        accessToken,
        to,
        templateName: template.name,
        languageCode: template.languageCode,
        params: [body],
      })
    : await sendTextMessage({ phoneNumberId: target.phone_number_id, accessToken, to, body });

  const { rows } = await query(
    `INSERT INTO whatsapp_messages (wa_message_id, client_id, phone_number_id, conversation_id, direction, message_type, template_name, sender_type, body, status)
     VALUES ($1,$2,$3,$4,'outbound',$5,$6,'ai',$7,$8) RETURNING *`,
    [
      result.waMessageId,
      conversation.client_id,
      target.id,
      conversation.id,
      template ? 'template' : 'text',
      template?.name || null,
      body,
      result.waMessageId ? 'sent' : 'failed',
    ]
  );
  // The anchor followUpCadence.service.js measures every cadence delay
  // from — updated on every actual outbound send (welcome, a normal AI
  // reply, or a follow-up itself), not just follow-ups specifically, so
  // a lead who replies and gets a fresh AI reply always gets a full
  // cadence window measured from that newest message.
  await query(`UPDATE whatsapp_conversations SET last_outbound_at = now() WHERE id = $1`, [conversation.id]);

  getIo()?.emit('crm:whatsapp-message', { message: rows[0], clientId: conversation.client_id });
  return rows[0];
}

// Shared by both the normal AI-reply path below and the deterministic
// handoff pre-check — "send now or draft for approval" is the same
// decision either way, driven by the same autonomy setting.
async function deliverReply(conversation, leadPhone, body) {
  const mode = await getWhatsappAutonomyMode();
  if (mode === 'fully_autonomous') {
    await sendConversationReply(conversation, leadPhone, body);
  } else {
    const { rows } = await query(
      `INSERT INTO whatsapp_pending_actions (conversation_id, drafted_body) VALUES ($1, $2) RETURNING *`,
      [conversation.id, body]
    );
    getIo()?.emit('crm:whatsapp-draft', { draft: rows[0], clientId: conversation.client_id });
  }
}

// The core of Phase 55: given a conversation that just received an inbound
// message (already persisted by whatsappWebhook.controller.js before this
// is called), drive one AI turn and either send the reply immediately
// (fully_autonomous) or park it as an approvable draft (draft_and_approve,
// the default) — never both, and never silently dropped either way.
export async function handleInboundTurn(conversation, leadPhone) {
  if (conversation.status !== 'bot_active') return; // pending_human/human_active/closed: AI stays out of it

  const history = await getRecentMessages(conversation.id);

  // Deterministic pre-check (Phase 58) — runs before any Gemini call.
  // The just-stored inbound message is always the last item in history
  // (whatsappWebhook.controller.js inserts it before calling this).
  const lastMessage = history[history.length - 1];
  if (lastMessage?.sender_type === 'lead' && HANDOFF_KEYWORDS.test(lastMessage.body || '')) {
    const handedOff = await requestHumanHandoff(conversation, 'the message mentioned pricing/contract/legal terms that need a human\'s judgment');
    if (handedOff) {
      await deliverReply(conversation, leadPhone, "Thanks for reaching out — I've looped in a member of our team who'll follow up with you shortly!");
    }
    return; // skip the AI turn entirely for this message either way
  }

  const { reply } = await runWhatsAppOrchestratorTurn({ clientId: conversation.client_id, conversationId: conversation.id, history });
  if (!reply) return;

  // The AI may have called request_human_handoff mid-turn (e.g. the lead's
  // message wasn't caught by the keyword pre-check but the model judged it
  // handoff-worthy anyway) — its closing reply still goes out via the
  // normal path below either way, same as the pre-check's acknowledgment.
  await deliverReply(conversation, leadPhone, reply);
}
