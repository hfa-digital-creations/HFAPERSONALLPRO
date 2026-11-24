import { query } from '../../config/db.js';

/** "STOP", "unsubscribe", "don't message me", Tamil/Tanglish equivalents. */
const STOP = /^\s*(stop|unsubscribe|opt[ -]?out)\b|\b(don'?t|do not|dont) (message|msg|text|contact) (me|us)\b|\b(venda|vendam)\b.*\b(message|msg)\b|\b(message|msg)\b.*\b(venda|vendam|anupatheenga|anuppatheenga)\b/i;

export const isOptOut = (text) => STOP.test(String(text || ''));

/**
 * Called on every inbound WhatsApp message. Marks a Lead Gen prospect as
 * replied, and if the person opted out, records it everywhere so no AI
 * agent messages them again. Returns true when it was an opt-out.
 */
export async function handleProspectReply({ organizationId, clientId, chat, text }) {
  if (!clientId) return false;
  await query(`UPDATE lead_prospects SET status = 'replied' WHERE client_id = $1 AND status = 'contacted'`, [clientId]).catch(() => {});
  if (!isOptOut(text)) return false;

  const { rows } = await query('SELECT phone FROM clients WHERE id = $1', [clientId]);
  const phone = String(rows[0]?.phone || '').replace(/\D/g, '').slice(-10) || null;
  if (organizationId && phone) {
    await query(`INSERT INTO do_not_contact (organization_id, phone, reason) SELECT $1::uuid, $2::varchar, 'Asked to stop on WhatsApp' WHERE NOT EXISTS (SELECT 1 FROM do_not_contact WHERE organization_id = $1::uuid AND phone = $2::varchar)`, [
      organizationId,
      phone,
    ]);
  }
  await query(`UPDATE lead_prospects SET status = 'do_not_contact' WHERE client_id = $1`, [clientId]);
  await query(
    `UPDATE clients SET qualification_grade = 'unfit', qualification_reason = 'Asked us to stop messaging', qualification_override = true, qualified_at = now() WHERE id = $1`,
    [clientId]
  );
  await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'note', $2)`, [clientId, `Opted out on WhatsApp ("${String(text).slice(0, 80)}") — added to do-not-contact.`]);
  if (chat?.id) await query(`UPDATE whatsapp_web_chats SET status = 'closed' WHERE id = $1`, [chat.id]).catch(() => {});
  return true;
}

/** True if no AI agent may message this client. */
export async function isBlocked(clientId) {
  const { rows } = await query(
    `SELECT 1 FROM clients c WHERE c.id = $1 AND (c.qualification_grade = 'unfit'
       OR EXISTS (SELECT 1 FROM do_not_contact d WHERE d.organization_id = c.organization_id AND d.phone = right(regexp_replace(coalesce(c.phone, ''), '\\D', '', 'g'), 10)))`,
    [clientId]
  );
  return rows.length > 0;
}
