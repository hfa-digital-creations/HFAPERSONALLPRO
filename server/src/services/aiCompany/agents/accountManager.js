import { query } from '../../../config/db.js';
import { createTask } from '../runtime.js';
import { ai, whatsappClient, logClientActivity, orgName } from '../helpers.js';

/**
 * AI Account Manager: onboards new clients (brand kit, welcome message,
 * hands them to the strategist) and sends the weekly client report.
 */

async function onboardClients(_input, ctx) {
  const { rows: clients } = await query(
    `SELECT id, name, company, city, website, requirement_details, ai_services_interested, budget, notes, preferred_language
     FROM clients WHERE organization_id = $1 AND deleted_at IS NULL AND status = 'active' AND onboarded_at IS NULL ORDER BY created_at LIMIT 10`,
    [ctx.organizationId]
  );
  if (!clients.length) return { summary: 'No new clients to onboard.', skipped: true };
  const company = await orgName(ctx.organizationId);
  const done = [];

  for (const c of clients) {
    const kit = await ai(
      `You are the account manager at ${company}, a digital marketing agency in Tamil Nadu. A new client signed. Create a starting brand kit from what we know (do NOT invent facts — use "to confirm" where unknown).
CLIENT: ${JSON.stringify(c)}
Return ONLY JSON: {"businessSummary": "...", "audience": "...", "tone": "e.g. friendly, premium", "languages": "e.g. Tamil + English", "colors": ["#hex or 'to confirm'"], "dos": ["..."], "donts": ["..."], "contentPillars": ["..."], "toConfirm": ["questions to ask the client"]}`,
      { json: true }
    );
    const welcome = await ai(
      `Write a short, warm WhatsApp welcome from ${company} to our new client ${c.name}${c.company ? ` (${c.company})` : ''}. ${c.preferred_language === 'en' ? 'Simple English.' : 'Tanglish mixed with simple English.'} 3-5 lines: thank them, say our team will share the content plan soon, and ask these to finish setup: ${(kit.toConfirm || []).slice(0, 3).join('; ') || 'their logo and brand colours'}. No promises of results. Return only the text.`
    );
    const sent = await whatsappClient(ctx, c.id, welcome);
    if (!ctx.dryRun) {
      await query(`UPDATE clients SET brand_kit = $2, onboarded_at = now() WHERE id = $1`, [c.id, JSON.stringify(kit)]);
      await logClientActivity(c.id, `AI onboarding: brand kit created${sent.sent ? ', welcome message sent' : ''}.`);
      await createTask({ organizationId: ctx.organizationId, agent: 'strategist', type: 'client_strategy', title: `Strategy for ${c.name}`, clientId: c.id, input: { clientId: c.id }, createdBy: 'account_manager', priority: 3 });
    }
    done.push({ client: c.name, sent: sent.sent, simulated: !!sent.simulated, brandKit: kit, welcome });
  }
  return { summary: `${ctx.dryRun ? 'Dry run: prepared' : 'Onboarded'} ${done.length} client(s).`, output: { done } };
}

async function weeklyReports(_input, ctx) {
  const { rows: clients } = await query(
    `SELECT c.id, c.name, c.preferred_language,
       (SELECT count(*)::int FROM content_items ci WHERE ci.client_id = c.id AND ci.status = 'posted' AND ci.published_at > now() - interval '7 days') AS posts,
       (SELECT count(*)::int FROM content_items ci WHERE ci.client_id = c.id AND ci.scheduled_for BETWEEN current_date AND current_date + 7) AS upcoming,
       (SELECT string_agg(name || ' (' || status || ')', ', ') FROM projects p WHERE p.client_id = c.id AND p.deleted_at IS NULL) AS projects
     FROM clients c WHERE c.organization_id = $1 AND c.deleted_at IS NULL AND c.status = 'active' AND c.phone IS NOT NULL LIMIT 30`,
    [ctx.organizationId]
  );
  if (!clients.length) return { summary: 'No active clients to report to.', skipped: true };
  const company = await orgName(ctx.organizationId);
  const out = [];
  for (const c of clients) {
    const text = await ai(
      `Write a short weekly update on WhatsApp from ${company} to our client ${c.name}. Facts (use ONLY these, never invent numbers): posts published this week: ${c.posts}; posts planned next 7 days: ${c.upcoming}; projects: ${c.projects || 'none listed'}. ${c.preferred_language === 'en' ? 'Simple English.' : 'Tanglish + simple English.'} 3-5 lines, positive but honest, end by asking if they need anything. Return only the text.`
    );
    const sent = await whatsappClient(ctx, c.id, text);
    if (sent.sent) await logClientActivity(c.id, `AI weekly report sent:\n${text}`);
    out.push({ client: c.name, ...sent });
  }
  return { summary: `${ctx.dryRun ? 'Dry run: drafted' : 'Sent'} ${out.length} weekly report(s).`, output: { out } };
}

export const accountManager = {
  name: 'AI Account Manager',
  role: 'Onboards clients, keeps them updated, sends weekly reports',
  tasks: { onboard_clients: onboardClients, weekly_reports: weeklyReports },
};
