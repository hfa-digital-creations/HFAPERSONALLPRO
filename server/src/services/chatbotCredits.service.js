import { query } from '../config/db.js';

// Checked once per inbound WhatsApp turn (whatsappWebConversation
// .service.js#handleInboundTurn) before the AI is allowed to reply.
// Unlimited orgs (the default — see migration 082) always pass; a
// metered org with 0 remaining does not, regardless of role/plan.
export async function hasCredits(organizationId) {
  if (!organizationId) return true; // no org context — never block on something this system can't attribute
  const { rows } = await query(
    'SELECT chatbot_credits_unlimited, chatbot_credits_remaining FROM organizations WHERE id = $1',
    [organizationId]
  );
  const org = rows[0];
  if (!org) return true;
  return org.chatbot_credits_unlimited || org.chatbot_credits_remaining > 0;
}

// Only ever called after a real AI reply was actually generated and
// handed off for delivery — a turn that never produces a reply (e.g. the
// deterministic handoff/link-safety pre-checks below it in
// handleInboundTurn) never consumes a credit, since no chatbot response
// was actually served.
export async function consumeCredit(organizationId, chatId) {
  if (!organizationId) return;
  const { rows } = await query(
    `UPDATE organizations SET chatbot_credits_remaining = GREATEST(chatbot_credits_remaining - 1, 0)
     WHERE id = $1 AND chatbot_credits_unlimited = false RETURNING id`,
    [organizationId]
  );
  if (rows[0]) {
    await query('INSERT INTO chatbot_credit_usage (organization_id, chat_id) VALUES ($1, $2)', [organizationId, chatId || null]);
  }
}

export async function setChatbotCredits(organizationId, { unlimited, remaining }) {
  const sets = [];
  const values = [organizationId];
  if (unlimited !== undefined) { values.push(unlimited); sets.push(`chatbot_credits_unlimited = $${values.length}`); }
  if (remaining !== undefined) { values.push(remaining); sets.push(`chatbot_credits_remaining = $${values.length}`); }
  if (sets.length === 0) return null;

  const { rows } = await query(`UPDATE organizations SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, values);
  return rows[0] || null;
}

export async function addChatbotCredits(organizationId, amount) {
  const { rows } = await query(
    `UPDATE organizations SET chatbot_credits_remaining = chatbot_credits_remaining + $2 WHERE id = $1 RETURNING *`,
    [organizationId, amount]
  );
  return rows[0] || null;
}

export async function getUsageSummary(organizationId, days = 30) {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS used_count FROM chatbot_credit_usage WHERE organization_id = $1 AND created_at > now() - ($2 || ' days')::interval`,
    [organizationId, days]
  );
  return rows[0];
}
