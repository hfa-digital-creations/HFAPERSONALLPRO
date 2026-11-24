import { query } from '../../config/db.js';
import { notifyUser } from '../notification.service.js';

/** Shared tools for the AI employees. Outward actions all go through here so dry-run and limits apply everywhere. */

export async function ai(prompt, { json = false } = {}) {
  const { getAiProvider } = await import('../../ai-engine/index.js');
  let content;
  // Gemini's "high demand" (503) / rate (429) errors are usually gone in seconds.
  for (let attempt = 1; ; attempt++) {
    try {
      ({ content } = await getAiProvider().chat({ messages: [{ role: 'user', content: prompt }] }));
      break;
    } catch (err) {
      if (attempt >= 3 || !/503|UNAVAILABLE|429|RESOURCE_EXHAUSTED|overloaded|high demand/i.test(err.message)) throw err;
      await new Promise((r) => setTimeout(r, attempt * 8000));
    }
  }
  if (!json) return (content || '').trim();
  const m = (content || '').match(/[[{][\s\S]*[\]}]/);
  if (!m) throw new Error('The AI did not return structured data.');
  return JSON.parse(m[0]);
}

export async function orgName(organizationId) {
  const { rows } = await query('SELECT name FROM organizations WHERE id = $1', [organizationId]);
  return rows[0]?.name || 'HFA Digital Creations';
}

export async function notifyOwners(organizationId, title, body, link = '/ai-company') {
  const { rows } = await query(
    `SELECT id FROM users WHERE is_active = true AND (organization_id = $1 AND role IN ('admin', 'owner') OR role IN ('super_admin', 'owner'))`,
    [organizationId]
  );
  await Promise.all(rows.map((u) => notifyUser(u.id, { title, body: body?.slice(0, 900), link }).catch(() => {})));
  return rows.map((r) => r.id);
}

/** Outbound AI WhatsApp messages to this client in the last 24 hours. */
async function messagesToday(clientId) {
  const { rows } = await query(
    `SELECT count(*)::int AS n FROM whatsapp_web_messages m
     JOIN whatsapp_web_chats ch ON ch.id = m.chat_id JOIN whatsapp_web_contacts ct ON ct.id = ch.contact_id
     WHERE ct.client_id = $1 AND m.direction = 'outbound' AND m.created_at > now() - interval '24 hours'`,
    [clientId]
  );
  return rows[0]?.n || 0;
}

/**
 * Sends a WhatsApp message to a client from the connected business number.
 * Respects the per-client daily cap and dry-run. Returns what happened.
 */
export async function whatsappClient(ctx, clientId, text) {
  const { isBlocked } = await import('./optOut.js');
  if (await isBlocked(clientId)) return { sent: false, reason: 'opted out / marked unfit — never messaged' };
  if ((await messagesToday(clientId)) >= ctx.limits.maxMessagesPerClientPerDay) return { sent: false, reason: 'daily message limit reached' };
  if (ctx.dryRun) return { sent: false, simulated: true, text };
  // One unreachable client (no phone, not on WhatsApp) must not fail the agent's whole batch.
  try {
    const wa = await import('../whatsappWeb.service.js');
    const { chat, account } = await wa.getOrCreateChatForClient(clientId);
    await wa.sendMessage({ accountId: account.id, chatId: chat.id, body: text, senderType: 'ai' });
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: err.message.slice(0, 200) };
  }
}

/** WhatsApp to the owner's own number (CEO brief), if they set one. */
export async function whatsappOwner(ctx, text) {
  const phone = String(ctx.limits.ownerWhatsapp || '').replace(/\D/g, '');
  if (!phone || ctx.dryRun) return { sent: false };
  const wa = await import('../whatsappWeb.service.js');
  const account = await wa.getAutomationDefaultAccount();
  await wa.sendMessageByPhone({ accountId: account.id, phone: phone.length === 10 ? `91${phone}` : phone, body: text, senderType: 'ai' });
  return { sent: true };
}

export async function logClientActivity(clientId, content) {
  await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'note', $2)`, [clientId, content.slice(0, 2000)]).catch(() => {});
}

/** Puts an action that's beyond the owner's limits into the Approval Inbox. */
export async function requestApproval(ctx, { kind, summary, payload }) {
  const { rows } = await query(
    `INSERT INTO ai_approvals (organization_id, task_id, agent, kind, summary, payload) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [ctx.organizationId, ctx.task.id, ctx.task.agent, kind, summary, JSON.stringify(payload || {})]
  );
  await notifyOwners(ctx.organizationId, 'AI needs your OK', summary, '/ai-company?tab=approvals');
  return rows[0].id;
}

/**
 * QA / brand guardian: checks a piece of client-facing content before it
 * goes out — brand rules, honesty (no fake claims/urgency/discounts), Meta
 * ad policy, language quality.
 */
export async function qaCheck(text, { brandKit = null, purpose = 'social post' } = {}) {
  const out = await ai(
    `You are the QA / brand guardian of a digital agency in Tamil Nadu. Review this ${purpose} before it is published.
Check: 1) no invented facts, fake discounts, fake urgency, fake reviews or guaranteed results; 2) follows Meta advertising policy (no personal attributes like "Are you overweight?", no misleading claims); 3) matches the brand rules if given; 4) natural language (Tamil/English as written), no obvious errors; 5) appropriate and respectful.
${brandKit ? `BRAND RULES: ${JSON.stringify(brandKit)}` : ''}
CONTENT:
${text}
Return ONLY JSON: {"pass": true|false, "issues": ["..."], "fixed": "a corrected version if it fails and can be fixed, else null"}`,
    { json: true }
  );
  return { pass: !!out.pass, issues: Array.isArray(out.issues) ? out.issues : [], fixed: out.fixed || null };
}

/** An admin of the organization, for records that need a "created by" user. */
export async function ownerUserId(organizationId) {
  const { rows } = await query(
    `SELECT id FROM users WHERE is_active = true AND organization_id = $1 ORDER BY (role IN ('owner','admin')) DESC, created_at LIMIT 1`,
    [organizationId]
  );
  if (rows[0]) return rows[0].id;
  const any = await query(`SELECT id FROM users WHERE is_active = true AND role IN ('super_admin','owner','admin') ORDER BY created_at LIMIT 1`);
  return any.rows[0]?.id || null;
}
