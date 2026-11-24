import { query } from '../config/db.js';
import { generateLeadInsights } from './aiLeadInsights.service.js';
import { getOrCreateChatForClient } from './whatsappWeb.service.js';
import { deliverReply } from './whatsappWebConversation.service.js';

async function logSkip(clientId, reason) {
  await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'whatsapp_web', $2)`, [
    clientId,
    `WhatsApp welcome message skipped — ${reason}.`,
  ]);
}

// Called once per genuinely-new (non-duplicate) Meta lead, from
// ingestLead() — never for the manual bulk-sync path. Never throws —
// every failure mode here degrades to a logged, honest activity note
// rather than blocking lead creation or routing. No template/"connected
// phone number" gate anymore — getOrCreateChatForClient() throws its own
// clear message if no whatsapp-web number is set as the automation
// default, caught below like any other failure.
export async function triggerLeadWelcome(clientId) {
  const { resolveOrgIdFromClient } = await import('./permissions.service.js');
  const { isAutomationOn } = await import('./automationSwitches.service.js');
  if (!(await isAutomationOn(await resolveOrgIdFromClient(clientId).catch(() => null), 'lead_welcome'))) return; // switched off in Settings
  try {
    await generateLeadInsights(clientId, null);
  } catch (err) {
    await logSkip(clientId, `AI lead scoring failed (${err.message})`);
    return;
  }

  const { rows } = await query('SELECT phone, ai_first_message FROM clients WHERE id = $1', [clientId]);
  const client = rows[0];
  if (!client?.phone) {
    await logSkip(clientId, 'no phone number on file');
    return;
  }
  if (!client.ai_first_message) {
    await logSkip(clientId, 'the AI did not produce a first message');
    return;
  }

  try {
    const { chat } = await getOrCreateChatForClient(clientId);
    await deliverReply(chat, client.ai_first_message);
  } catch (err) {
    await logSkip(clientId, `send attempt failed (${err.message})`);
  }
}
