import { query } from '../config/db.js';

/**
 * One on/off switch for every automatic behaviour in HFA OS (Settings →
 * Automations). Stored per organization in ai_company_settings.limits
 * .disabledAutomations (a list of switched-off keys — everything is ON
 * unless switched off). Safety housekeeping (WhatsApp reconnect watchdog,
 * Trash clean-up, trial expiry) is deliberately not switchable.
 */
export const SYSTEM_AUTOMATIONS = [
  { key: 'whatsapp_auto_reply', group: 'WhatsApp & leads', name: 'WhatsApp AI auto-reply', description: 'The AI answers clients’ WhatsApp messages by itself (24×7).' },
  { key: 'lead_welcome', group: 'WhatsApp & leads', name: 'Welcome message to new leads', description: 'A WhatsApp welcome as soon as a new lead arrives from a Meta form.' },
  { key: 'meta_lead_routing', group: 'WhatsApp & leads', name: 'Assign Meta leads to an owner', description: 'New Meta leads are assigned to a team member by your routing rules.' },
  { key: 'follow_up_cadence', group: 'WhatsApp & leads', name: 'Automatic follow-up messages', description: 'Scheduled WhatsApp follow-ups to leads who stop replying.' },
  { key: 'payment_confirmation', group: 'Billing & projects', name: 'Payment “thank you” + receipt', description: 'When an invoice is paid, the client gets a thank-you and the PDF receipt on WhatsApp.' },
  { key: 'project_auto_create', group: 'Billing & projects', name: 'Create a project when an invoice is paid', description: 'A paid invoice becomes a project with sprints and AI-planned tasks.' },
  { key: 'daily_executive_report', group: 'Reports & sync', name: 'Daily executive report', description: 'The daily business summary to admins.' },
  { key: 'meta_campaign_sync', group: 'Reports & sync', name: 'Meta campaign sync', description: 'Pulls your Meta ad campaigns and results every 3 hours.' },
  { key: 'hr_auto_checkout', group: 'Reports & sync', name: 'HR auto check-out', description: 'Checks out employees who forgot to at the end of their shift.' },
  { key: 'native_workflows', group: 'Your automations', name: 'All automations in the Automation menu', description: 'Master switch for the workflows you (or the AI) built in Automation. Each one also has its own switch there.' },
];

/** Scheduler job name → its switch. */
export const JOB_SWITCHES = {
  'follow-up-cadence': 'follow_up_cadence',
  'daily-executive-report': 'daily_executive_report',
  'meta-campaign-auto-sync': 'meta_campaign_sync',
  'auto-checkout': 'hr_auto_checkout',
  'workflow tick': 'native_workflows',
  'whatsapp-reply-sweep': 'whatsapp_auto_reply',
};

const agentKey = (agent, type) => `agent:${agent}/${type}`;

/** Every switch: system ones + one per AI Company agent job. */
export async function automationCatalog() {
  const { agentDirectory } = await import('./aiCompany/agents/index.js');
  const agentSwitches = agentDirectory().flatMap((a) =>
    a.tasks.map((t) => ({ key: agentKey(a.key, t), group: `AI Company — ${a.name}`, name: t.replace(/_/g, ' '), description: a.role }))
  );
  return [...SYSTEM_AUTOMATIONS, ...agentSwitches];
}

async function disabledFor(orgId) {
  if (!orgId) return new Set();
  const { getSettings } = await import('./aiCompany/settings.js');
  return new Set((await getSettings(orgId)).limits.disabledAutomations || []);
}

/** Is this automation on for this organization? WhatsApp auto-reply is always ON. */
export async function isAutomationOn(orgId, key) {
  if (key === 'whatsapp_auto_reply') return true;
  return !(await disabledFor(orgId)).has(key);
}

export const isAgentTaskOn = (orgId, agent, type) => isAutomationOn(orgId, agentKey(agent, type));

/** For global scheduler jobs: run if at least one active organization has it on. */
export async function isOnForAnyOrg(key) {
  if (key === 'whatsapp_auto_reply') return true;
  const { rows } = await query(
    `SELECT 1 FROM organizations o LEFT JOIN ai_company_settings s ON s.organization_id = o.id
     WHERE o.status = 'active' AND NOT COALESCE(s.limits->'disabledAutomations', '[]'::jsonb) ? $1 LIMIT 1`,
    [key]
  );
  return rows.length > 0;
}

export async function listSwitches(orgId) {
  const [catalog, off] = await Promise.all([automationCatalog(), disabledFor(orgId)]);
  return catalog.map((c) => ({ ...c, enabled: c.key === 'whatsapp_auto_reply' ? true : !off.has(c.key) }));
}

export async function setSwitch(orgId, key, enabled) {
  const catalog = await automationCatalog();
  if (!catalog.some((c) => c.key === key)) throw Object.assign(new Error('Unknown automation'), { statusCode: 400 });
  if (key === 'whatsapp_auto_reply') return { key, enabled: true };
  const { getSettings, saveSettings } = await import('./aiCompany/settings.js');
  const off = new Set((await getSettings(orgId)).limits.disabledAutomations || []);
  if (enabled) off.delete(key);
  else off.add(key);
  await saveSettings(orgId, { limits: { disabledAutomations: [...off] } });
  return { key, enabled };
}
