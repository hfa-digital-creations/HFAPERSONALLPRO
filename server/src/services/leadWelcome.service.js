import { query } from '../config/db.js';
import { generateLeadInsights } from './aiLeadInsights.service.js';
import { getWelcomeTemplate } from './whatsappTemplates.service.js';
import { getDefaultPhoneNumberWithToken } from './whatsapp.service.js';
import { getOrCreateConversation, sendConversationReply } from './whatsappConversation.service.js';
import { getWhatsappAutonomyMode } from './workspaceSettings.service.js';

async function logSkip(clientId, reason) {
  await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'note', $2)`, [
    clientId,
    `WhatsApp welcome message skipped — ${reason}.`,
  ]);
}

// Called once per genuinely-new (non-duplicate) Meta lead, from
// ingestLead() — never for the manual bulk-sync path (syncPageLeads
// passes triggerWelcome:false; "welcome" only makes sense for someone
// who just arrived in real time, not a historical lead being backfilled
// weeks later). Never throws — every failure mode here degrades to a
// logged, honest activity note rather than blocking lead creation or
// routing, matching routeLead()'s own "never breaks the pipeline" stance.
export async function triggerLeadWelcome(clientId) {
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

  const target = await getDefaultPhoneNumberWithToken();
  if (!target) {
    await logSkip(clientId, 'no connected WhatsApp account');
    return;
  }

  const template = await getWelcomeTemplate();
  if (!template) {
    await logSkip(clientId, 'no approved welcome template configured');
    return;
  }

  const leadWaId = client.phone.replace(/\D/g, '');
  const conversation = await getOrCreateConversation(clientId, target.id, leadWaId);

  try {
    const mode = await getWhatsappAutonomyMode();
    if (mode === 'fully_autonomous') {
      await sendConversationReply(conversation, leadWaId, client.ai_first_message, template);
    } else {
      await query(
        `INSERT INTO whatsapp_pending_actions (conversation_id, drafted_body, message_type, template_name) VALUES ($1,$2,'template',$3)`,
        [conversation.id, client.ai_first_message, template.name]
      );
    }
  } catch (err) {
    await logSkip(clientId, `send attempt failed (${err.message})`);
  }
}
