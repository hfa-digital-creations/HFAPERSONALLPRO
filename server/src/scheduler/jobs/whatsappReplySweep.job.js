import { registerJob } from '../index.js';
import { query } from '../../config/db.js';

// WhatsApp auto-reply safety net. The inbound webhook starts the AI reply
// straight away, but that reply can be lost — the AI provider is overloaded
// for a while, WhatsApp Web hiccups, or the server restarts mid-turn — and
// nothing ever tried again, so the client just never heard back.
//
// Every minute this finds 1:1 chats the AI is handling whose newest message
// is still the client's (unanswered for 1+ minute, within the last 24 hours,
// no draft waiting for approval) and runs the reply again. Retries back off
// (1, 2, 4, 8 minutes); after the 4th failure the client gets a short
// "we'll get back to you" message and the owners are told, so nobody is
// left without an answer.
const MAX_ATTEMPTS = 4;
const attempts = new Map(); // `${chatId}:${messageId}` -> { n, nextAt }

const HOLDING_REPLY = 'Thanks for your message! 🙏 Our team will get back to you very shortly.';

export async function sweepUnansweredChats() {
  const { rows } = await query(
    `SELECT ch.*, ct.client_id, last.id AS last_message_id, last.created_at AS last_message_created
     FROM whatsapp_web_chats ch
     JOIN whatsapp_web_contacts ct ON ct.id = ch.contact_id
     JOIN LATERAL (
       SELECT m.id, m.sender_type, m.created_at FROM whatsapp_web_messages m
       WHERE m.chat_id = ch.id ORDER BY m.created_at DESC LIMIT 1
     ) last ON true
     WHERE ch.is_group = false AND ch.status = 'bot_active' AND ct.client_id IS NOT NULL
       AND last.sender_type = 'contact'
       AND last.created_at < now() - interval '1 minute'
       AND last.created_at > now() - interval '24 hours'
       AND NOT EXISTS (SELECT 1 FROM whatsapp_web_pending_actions pa WHERE pa.chat_id = ch.id AND pa.created_at >= last.created_at)
     ORDER BY last.created_at
     LIMIT 10`
  );
  if (!rows.length) return null;

  const { handleInboundTurn, isTurnInFlight, deliverReply } = await import('../../services/whatsappWebConversation.service.js');
  const { isAutomationOn } = await import('../../services/automationSwitches.service.js');
  const { resolveOrgIdFromClient } = await import('../../services/permissions.service.js');

  let replied = 0;
  let held = 0;
  for (const chat of rows) {
    if (isTurnInFlight(chat.id)) continue;
    const organizationId = await resolveOrgIdFromClient(chat.client_id);
    if (!(await isAutomationOn(organizationId, 'whatsapp_auto_reply'))) continue;

    const key = `${chat.id}:${chat.last_message_id}`;
    const state = attempts.get(key) || { n: 0, nextAt: 0 };
    if (Date.now() < state.nextAt) continue;

    let error = null;
    try {
      await handleInboundTurn(chat, chat.client_id);
    } catch (err) {
      error = err;
    }
    if (await answered(chat)) {
      attempts.delete(key);
      replied++;
      continue;
    }

    state.n++;
    state.nextAt = Date.now() + 60_000 * 2 ** (state.n - 1);
    attempts.set(key, state);
    console.error(`[whatsapp-reply-sweep] chat ${chat.id}: reply attempt ${state.n} did not go out${error ? ` — ${error.message}` : ''}`);
    if (state.n < MAX_ATTEMPTS) continue;

    attempts.delete(key);
    try {
      await deliverReply(chat, HOLDING_REPLY);
      held++;
    } catch (err) {
      console.error(`[whatsapp-reply-sweep] chat ${chat.id}: holding reply failed — ${err.message}`);
    }
    const { notifyOwners } = await import('../../services/aiCompany/helpers.js');
    await notifyOwners(
      organizationId,
      'WhatsApp: a client is waiting for a reply',
      `${chat.name || 'A client'} messaged on WhatsApp and the AI could not reply after ${MAX_ATTEMPTS} tries${error ? ` (${error.message})` : ''}. They were told the team will get back to them — please reply from CRM → WhatsApp.`,
      '/crm'
    ).catch(() => {});
    query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'whatsapp_web', $2)`, [
      chat.client_id,
      `AI auto-reply failed ${MAX_ATTEMPTS} times${error ? `: ${error.message}` : ''} — sent a holding message and notified the team.`,
    ]).catch(() => {});
  }

  // Forget retry state for messages that are long gone.
  if (attempts.size > 500) attempts.clear();
  return replied || held ? { checked: rows.length, replied, held } : null;
}

/** True once something went out (or a draft is waiting) after the client's last message. */
async function answered(chat) {
  const { rows } = await query(
    `SELECT (SELECT sender_type FROM whatsapp_web_messages WHERE chat_id = $1 ORDER BY created_at DESC LIMIT 1) <> 'contact'
         OR EXISTS (SELECT 1 FROM whatsapp_web_pending_actions WHERE chat_id = $1 AND created_at >= $2)
         OR (SELECT status FROM whatsapp_web_chats WHERE id = $1) <> 'bot_active' AS done`,
    [chat.id, chat.last_message_created]
  );
  return rows[0]?.done === true;
}

export function register() {
  registerJob('whatsapp-reply-sweep', '* * * * *', sweepUnansweredChats);
}
