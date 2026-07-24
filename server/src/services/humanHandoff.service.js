import { query } from '../config/db.js';
import { getIo } from '../sockets/index.js';
import { notifyUser } from './notification.service.js';

// A small leaf-level module deliberately separate from whatsappWebConversation
// .service.js / whatsappTools.js — both need this, and either direction
// of import between those two would create a real cycle (whatsappWebConversation
// .service.js -> whatsappOrchestrator.js -> whatsappTools.js -> back to
// whatsappWebConversation.service.js), the exact class of bug Phase 53 hit.
//
// `WHERE status = 'bot_active'` is the concurrency guard — the same shape
// used everywhere else in this app for a one-way state transition
// (resolvePendingAction's `WHERE status = 'pending'`, etc.). Whichever of
// the two handoff triggers (the deterministic keyword pre-check or the
// AI's own request_human_handoff tool call) gets there first wins; the
// other silently no-ops instead of double-notifying the salesperson.
// clientId is passed separately (not read off `chat`) since
// whatsapp_web_chats has no client_id column of its own — only its
// contact does — and the caller (whatsappWebConversation.service.js /
// whatsappTools.js) already has it at hand either way.
export async function requestHumanHandoff(chat, clientId, reason) {
  const { rows } = await query(
    `UPDATE whatsapp_web_chats SET status = 'pending_human', handed_off_at = now() WHERE id = $1 AND status = 'bot_active' RETURNING *`,
    [chat.id]
  );
  if (!rows[0]) return false;

  const { rows: clientRows } = await query('SELECT name, owner_id FROM clients WHERE id = $1', [clientId]);
  const client = clientRows[0];

  if (clientId) {
    await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'whatsapp_web', $2)`, [
      clientId,
      `WhatsApp conversation handed off to a human — ${reason}.`,
    ]);
  }

  if (client?.owner_id) {
    await notifyUser(client.owner_id, {
      title: 'WhatsApp conversation needs you',
      body: `${client.name || 'A lead'}'s WhatsApp conversation needs human attention — ${reason}.`,
      link: '/crm?tab=whatsapp-web',
    });
  }

  getIo()?.emit('crm:whatsapp-web-handoff', { clientId, chatId: chat.id, reason });
  return true;
}
