import { query } from '../config/db.js';
import { sendMessage, sendMediaMessage } from './whatsappWeb.service.js';
import { runWhatsAppOrchestratorTurn } from '../ai-engine/whatsappOrchestrator.js';
import { getWhatsappAutonomyMode, getQuotationSendMode } from './workspaceSettings.service.js';
import { requestHumanHandoff } from './humanHandoff.service.js';
import { getIo } from '../sockets/index.js';

// Replaces whatsappConversation.service.js (deleted along with the
// official Meta Cloud API integration) — same conversation-automation
// shape (deterministic handoff pre-check -> AI turn -> autonomy-aware
// deliver), now driving whatsapp_web_chats/whatsapp_web_messages instead
// of whatsapp_conversations/whatsapp_messages, and calling
// whatsappWeb.service.js#sendMessage instead of the Graph API.
// "discount"/"lowest price"/"negotiate" deliberately removed — those are
// now handled automatically by the negotiate_quotation_price tool (a
// capped, one-time 2% discount) rather than forcing an immediate human
// handoff before the AI even gets a turn to use that tool.
const HANDOFF_KEYWORDS = /\b(contract|legal|lawsuit|sue|refund|chargeback|custom quote|cancel my)\b/i;

async function getRecentMessages(chatId, limit = 20) {
  const { rows } = await query(
    `SELECT sender_type, body, direction, created_at FROM whatsapp_web_messages
     WHERE chat_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [chatId, limit]
  );
  return rows.reverse();
}

// Shared by the fully_autonomous path here, leadWelcome.service.js, and
// followUpCadence.service.js — the one place that decides "send now or
// draft for approval" so that decision is never duplicated. Unlike the
// old sendConversationReply, no template concept — whatsapp-web.js sends
// free text with no Meta approval step.
export async function deliverReply(chat, body) {
  const mode = await getWhatsappAutonomyMode();
  if (mode === 'fully_autonomous') {
    await sendMessage({ accountId: chat.whatsapp_web_account_id, chatId: chat.id, body, senderType: 'ai' });
  } else {
    const { rows } = await query(
      `INSERT INTO whatsapp_web_pending_actions (chat_id, drafted_body) VALUES ($1, $2) RETURNING *`,
      [chat.id, body]
    );
    getIo()?.emit('crm:whatsapp-web-draft', { draft: rows[0], chatId: chat.id });
  }
}

// Same "one shared chokepoint" role as deliverReply, for the quotation-
// PDF feature — called by quotationGenerator.service.js once a proposal
// has been generated and needs to actually reach the lead. Uses its own
// quotation_send_mode setting (not the general chat autonomy mode): a
// real priced document going out automatically is a materially bigger
// real-world consequence than an autonomous chat reply, so it's
// controlled separately and defaults conservative (manual_send).
export async function deliverQuotation(chatId, proposal) {
  const { rows } = await query(`SELECT * FROM whatsapp_web_chats WHERE id = $1`, [chatId]);
  const chat = rows[0];
  if (!chat) throw new Error('Chat not found for quotation delivery');

  const filename = `${proposal.title.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)}.pdf`;
  const caption =
    Number(proposal.discount_percent) > 0
      ? `Here's your updated quotation with a ${proposal.discount_percent}% discount applied, ${proposal.title.replace(/^Quotation for /, '')}! Take a look and let us know if you have any questions. 😊`
      : `Here's your detailed quotation, ${proposal.title.replace(/^Quotation for /, '')}! Take a look and let us know if you have any questions. 😊`;
  const mode = await getQuotationSendMode();

  if (mode === 'auto_send') {
    await sendMediaMessage({
      accountId: chat.whatsapp_web_account_id,
      chatId: chat.id,
      objectKey: proposal.pdf_path,
      filename,
      mimeType: 'application/pdf',
      caption,
      senderType: 'ai',
    });
  } else {
    const { rows: draftRows } = await query(
      `INSERT INTO whatsapp_web_pending_actions (chat_id, drafted_body, media_path, media_filename, proposal_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [chat.id, caption, proposal.pdf_path, filename, proposal.id]
    );
    getIo()?.emit('crm:whatsapp-web-draft', { draft: draftRows[0], chatId: chat.id });
  }
}

// Called by whatsappWebInternal.controller.js#reportInboundMessage right
// after a real inbound message is recorded, only when the chat's contact
// is linked to a real CRM client (never for family/wrong-number/
// unlinked chats — same scoping Phase 62 already applied to CRM linking,
// now also gating AI auto-reply).
export async function handleInboundTurn(chat, clientId) {
  if (chat.status !== 'bot_active') return; // pending_human/human_active/closed: AI stays out of it

  const history = await getRecentMessages(chat.id);

  // Deterministic pre-check, before any Gemini call. The just-stored
  // inbound message is always the last item in history (recordInboundMessage
  // runs before this is called).
  const lastMessage = history[history.length - 1];
  if (lastMessage?.sender_type === 'contact' && HANDOFF_KEYWORDS.test(lastMessage.body || '')) {
    const handedOff = await requestHumanHandoff(chat, clientId, "the message mentioned pricing/contract/legal terms that need a human's judgment");
    if (handedOff) {
      await deliverReply(chat, "Thanks for reaching out — I've looped in a member of our team who'll follow up with you shortly!");
    }
    return; // skip the AI turn entirely for this message either way
  }

  const { reply } = await runWhatsAppOrchestratorTurn({ clientId, conversationId: chat.id, history });
  if (!reply) return;

  // The AI may have called request_human_handoff mid-turn — its closing
  // reply still goes out via the normal path below either way.
  await deliverReply(chat, reply);
}
