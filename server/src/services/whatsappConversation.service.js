import { query } from '../config/db.js';
import { decrypt } from './encryption.service.js';
import { sendTextMessage, sendTemplateMessage, getDefaultPhoneNumberWithToken } from './whatsapp.service.js';
import { runWhatsAppOrchestratorTurn } from '../ai-engine/whatsappOrchestrator.js';
import { getWhatsappAutonomyMode } from './workspaceSettings.service.js';
import { getIo } from '../sockets/index.js';
import { ApiError } from '../utils/apiError.js';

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

// The core of Phase 55: given a conversation that just received an inbound
// message (already persisted by whatsappWebhook.controller.js before this
// is called), drive one AI turn and either send the reply immediately
// (fully_autonomous) or park it as an approvable draft (draft_and_approve,
// the default) — never both, and never silently dropped either way.
export async function handleInboundTurn(conversation, leadPhone) {
  if (conversation.status !== 'bot_active') return; // pending_human/human_active/closed: AI stays out of it

  const history = await getRecentMessages(conversation.id);
  const { reply } = await runWhatsAppOrchestratorTurn({ clientId: conversation.client_id, history });
  if (!reply) return;

  const mode = await getWhatsappAutonomyMode();
  if (mode === 'fully_autonomous') {
    await sendConversationReply(conversation, leadPhone, reply);
  } else {
    const { rows } = await query(
      `INSERT INTO whatsapp_pending_actions (conversation_id, drafted_body) VALUES ($1, $2) RETURNING *`,
      [conversation.id, reply]
    );
    getIo()?.emit('crm:whatsapp-draft', { draft: rows[0], clientId: conversation.client_id });
  }
}
