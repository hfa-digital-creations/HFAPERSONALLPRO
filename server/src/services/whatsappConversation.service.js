import { query } from '../config/db.js';
import { decrypt } from './encryption.service.js';
import { sendTextMessage } from './whatsapp.service.js';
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

async function getDefaultPhoneNumberWithToken() {
  const { rows } = await query(
    `SELECT pn.id, pn.phone_number_id, t.encrypted_token
     FROM whatsapp_phone_numbers pn
     JOIN whatsapp_accounts a ON a.id = pn.whatsapp_account_id AND a.status = 'active'
     JOIN whatsapp_tokens t ON t.whatsapp_account_id = a.id
     WHERE pn.is_default = true
     ORDER BY t.created_at DESC LIMIT 1`
  );
  return rows[0] || null;
}

// Actually sends a reply and records it — shared by both the fully_autonomous
// path here and the pending-action approval endpoint (whatsappMessages
// .controller.js), so there is exactly one place that calls the Graph API
// for an AI-drafted reply.
export async function sendConversationReply(conversation, to, body) {
  const target = await getDefaultPhoneNumberWithToken();
  if (!target) throw new ApiError(503, 'No connected WhatsApp phone number — connect a WhatsApp Business Account first.');

  const accessToken = decrypt(target.encrypted_token);
  const result = await sendTextMessage({ phoneNumberId: target.phone_number_id, accessToken, to, body });

  const { rows } = await query(
    `INSERT INTO whatsapp_messages (wa_message_id, client_id, phone_number_id, conversation_id, direction, message_type, sender_type, body, status)
     VALUES ($1,$2,$3,$4,'outbound','text','ai',$5,$6) RETURNING *`,
    [result.waMessageId, conversation.client_id, target.id, conversation.id, body, result.waMessageId ? 'sent' : 'failed']
  );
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
