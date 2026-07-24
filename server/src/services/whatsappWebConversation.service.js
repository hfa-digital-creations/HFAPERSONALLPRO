import { query } from '../config/db.js';
import { sendMessage } from './whatsappWeb.service.js';
import { runWhatsAppOrchestratorTurn } from '../ai-engine/whatsappOrchestrator.js';
import { getWhatsappAutonomyMode } from './workspaceSettings.service.js';
import { requestHumanHandoff } from './humanHandoff.service.js';
import { getIo } from '../sockets/index.js';

// Replaces whatsappConversation.service.js (deleted along with the
// official Meta Cloud API integration) — same conversation-automation
// shape (deterministic handoff pre-check -> AI turn -> autonomy-aware
// deliver), now driving whatsapp_web_chats/whatsapp_web_messages instead
// of whatsapp_conversations/whatsapp_messages, and calling
// whatsappWeb.service.js#sendMessage instead of the Graph API.
const HANDOFF_KEYWORDS = /\b(contract|legal|lawsuit|sue|refund|chargeback|discount|lowest price|negotiate|custom quote|cancel my)\b/i;

// A handed-off chat previously had no way back to bot_active at all —
// manual or automatic — so a lead whose assigned human never actually
// replied (busy, missed the notification, or the chat is a stale
// leftover from before a client record was lost, see
// docs/ROADMAP.md Phase 68) went permanently silent even when they
// messaged again days later. Checked at the top of every inbound turn
// (event-driven off real activity) rather than a separate polling job —
// the moment a lead who's been waiting messages again is exactly when
// resuming matters.
const HANDOFF_IDLE_RESUME_HOURS = 2;

async function maybeAutoResume(chat) {
  if (chat.status !== 'pending_human' && chat.status !== 'human_active') return chat;
  if (!chat.handed_off_at) return chat; // pre-migration row with no timestamp — leave as-is rather than guess
  const idleHours = (Date.now() - new Date(chat.handed_off_at).getTime()) / 3_600_000;
  if (idleHours < HANDOFF_IDLE_RESUME_HOURS) return chat;

  const { rows: humanReplyRows } = await query(
    `SELECT 1 FROM whatsapp_web_messages WHERE chat_id = $1 AND sender_type = 'user' AND created_at > $2 LIMIT 1`,
    [chat.id, chat.handed_off_at]
  );
  if (humanReplyRows[0]) return chat; // a human genuinely took it from here — stay out for good, don't second-guess them

  const { rows } = await query(
    `UPDATE whatsapp_web_chats SET status = 'bot_active', handed_off_at = NULL WHERE id = $1 RETURNING *`,
    [chat.id]
  );
  return rows[0] || chat;
}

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

// Called by whatsappWebInternal.controller.js#reportInboundMessage right
// after a real inbound message is recorded, only when the chat's contact
// is linked to a real CRM client (never for family/wrong-number/
// unlinked chats — same scoping Phase 62 already applied to CRM linking,
// now also gating AI auto-reply).
export async function handleInboundTurn(chat, clientId) {
  if (chat.status === 'closed') return; // deliberate terminal state — never auto-resume

  if (chat.status !== 'bot_active') {
    const resumed = await maybeAutoResume(chat);
    if (resumed.status !== 'bot_active') return; // still within the human's window, or a human already replied
    chat = resumed;
    if (clientId) {
      await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'whatsapp_web', $2)`, [
        clientId,
        `AI auto-resumed this WhatsApp conversation after ${HANDOFF_IDLE_RESUME_HOURS}h with no human reply since handoff.`,
      ]);
    }
  }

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
