import { query } from '../config/db.js';
import { getIo } from '../sockets/index.js';
import { notifyUser } from './notification.service.js';

// A small leaf-level module deliberately separate from whatsappConversation
// .service.js / whatsapp.tools.js — both need this, and either direction
// of import between those two would create a real cycle (whatsappConversation
// .service.js -> whatsappOrchestrator.js -> whatsappTools.js -> back to
// whatsappConversation.service.js), the exact class of bug Phase 53 hit.
//
// `WHERE status = 'bot_active'` is the concurrency guard — the same shape
// used everywhere else in this app for a one-way state transition
// (resolvePendingAction's `WHERE status = 'pending'`, etc.). Whichever of
// the two handoff triggers (the deterministic keyword pre-check or the
// AI's own request_human_handoff tool call) gets there first wins; the
// other silently no-ops instead of double-notifying the salesperson.
export async function requestHumanHandoff(conversation, reason) {
  const { rows } = await query(
    `UPDATE whatsapp_conversations SET status = 'pending_human', updated_at = now() WHERE id = $1 AND status = 'bot_active' RETURNING *`,
    [conversation.id]
  );
  if (!rows[0]) return false;

  const { rows: clientRows } = await query('SELECT name, owner_id FROM clients WHERE id = $1', [conversation.client_id]);
  const client = clientRows[0];

  await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'note', $2)`, [
    conversation.client_id,
    `WhatsApp conversation handed off to a human — ${reason}.`,
  ]);

  if (client?.owner_id) {
    await notifyUser(client.owner_id, {
      title: 'WhatsApp conversation needs you',
      body: `${client.name || 'A lead'}'s WhatsApp conversation needs human attention — ${reason}.`,
      link: '/crm?tab=whatsapp',
    });
  }

  getIo()?.emit('crm:whatsapp-handoff', { clientId: conversation.client_id, conversationId: conversation.id, reason });
  return true;
}
