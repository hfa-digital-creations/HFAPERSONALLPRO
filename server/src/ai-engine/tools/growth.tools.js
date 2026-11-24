import { query } from '../../config/db.js';
import { env } from '../../config/env.js';
import { currentOrgId, orgClause } from '../toolContext.js';

// Voice/chat access to the newer modules: Research Studio, Marketing
// Strategy Lab, Sales Caller, Automation workflows and Support. Every tool
// acts inside the caller's organization (toolContext.js).

function requireOrg() {
  const orgId = currentOrgId();
  if (!orgId) throw new Error('This needs an organization — open "View as organization" first.');
  return orgId;
}

async function findClient(name) {
  const params = [`%${name}%`];
  const scope = orgClause('organization_id', params);
  const { rows } = await query(
    `SELECT id, name, phone, organization_id FROM clients WHERE name ILIKE $1 AND deleted_at IS NULL${scope} ORDER BY created_at DESC LIMIT 2`,
    params
  );
  if (!rows.length) throw new Error(`No client matching "${name}".`);
  if (rows.length > 1 && rows[0].name.toLowerCase() !== name.toLowerCase()) {
    throw new Error(`More than one client matches "${name}" (e.g. ${rows.map((r) => r.name).join(', ')}). Ask which one.`);
  }
  return rows[0];
}

/** @type {import('./types.js').ToolDefinition[]} */
export const growthTools = [
  {
    name: 'start_client_research',
    module: 'research',
    description:
      "Start a Research Studio analysis of a client's requirement: works out what they need and analyses their competitors (live web search, cited). Use when the user describes a client's requirement or gives their website and wants research or competitor analysis.",
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        brief: { type: 'string', description: "The client's requirement in the user's words (any language), OR leave empty if a website is given" },
        website: { type: 'string', description: "The client's website, if they gave one" },
      },
    },
    handler: async (args, ctx) => {
      const organizationId = requireOrg();
      const { createProject } = await import('../../services/researchStudio.service.js');
      const isUrl = !!args.website?.trim();
      if (!isUrl && (args.brief || '').trim().length < 10) return { content: 'I need a bit more about the requirement, or their website.' };
      const project = await createProject({
        organizationId,
        userId: ctx.userId,
        inputType: isUrl ? 'url' : 'text',
        text: isUrl ? undefined : args.brief.trim(),
        url: isUrl ? args.website.trim() : undefined,
      });
      return {
        content: 'Started — the requirement and competitor analysis will be ready on the Research page in about 30 seconds. After that I can write the script.',
        meta: { navigate: '/research', researchProjectId: project.id },
      };
    },
  },
  {
    name: 'create_marketing_strategy',
    module: 'marketing',
    description: 'Build a full research-backed marketing strategy (personas, funnel, budget split, offer, KPIs, 30-day content calendar) for a business.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        business: { type: 'string', description: 'Business name' },
        industry: { type: 'string', description: 'What kind of business' },
        location: { type: 'string', description: 'City' },
        goal: { type: 'string', description: 'What they want to achieve' },
        budget: { type: 'string', description: 'Monthly marketing budget, as said' },
      },
      required: ['industry'],
    },
    handler: async (args, ctx) => {
      const organizationId = requireOrg();
      const { createPlan } = await import('../../services/marketingLab.service.js');
      await createPlan({ organizationId, userId: ctx.userId, inputs: { ...args, contentLanguage: 'Tamil + English mix' } });
      return { content: 'Building the strategy now — it will be on the Marketing page (Strategy Lab) in about 20 seconds.', meta: { navigate: '/marketing' } };
    },
  },
  {
    name: 'create_sales_call_link',
    module: 'crm',
    description: 'Create an AI sales-call link for a client (they tap it and talk to the Tamil AI sales agent). Use when the user wants the AI to call/talk to a client.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        clientName: { type: 'string', description: 'The client to call' },
        objective: { type: 'string', description: 'What the call should achieve (optional)' },
      },
      required: ['clientName'],
    },
    handler: async (args, ctx) => {
      const organizationId = requireOrg();
      const client = await findClient(args.clientName);
      const { createSalesCall } = await import('../../services/salesCaller.service.js');
      const call = await createSalesCall({ organizationId, clientId: client.id, createdBy: ctx.userId, mode: 'web_link', objective: args.objective || null });
      const link = (await import('../../services/salesCaller.service.js')).callLinkFor(call.link_token);
      return {
        content: `Call link for ${client.name} is ready (valid 7 days). Send it from the Sales Caller page — there's a one-tap WhatsApp button.`,
        meta: { navigate: '/sales-caller', link },
      };
    },
  },
  {
    name: 'list_automations',
    module: 'automation',
    description: 'List the automation workflows and whether each is on, with how many times it has run.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async () => {
      const params = [];
      const scope = orgClause('organization_id', params);
      const { rows } = await query(
        `SELECT name, is_active, run_count, trigger_type, trigger_event FROM workflows WHERE deleted_at IS NULL${scope} ORDER BY created_at DESC LIMIT 20`,
        params
      );
      if (!rows.length) return { content: 'No automation workflows yet.' };
      return {
        content: rows.map((w) => `- ${w.name}: ${w.is_active ? 'on' : 'off'}, ${w.run_count} runs (${w.trigger_type === 'event' ? w.trigger_event : w.trigger_type})`).join('\n'),
      };
    },
  },
  {
    name: 'run_automation',
    module: 'automation',
    description: 'Run a scheduled or manual automation workflow right now, by name (e.g. "run the daily brief now").',
    destructive: true,
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: 'Workflow name or part of it' } },
      required: ['name'],
    },
    summarize: async (args) => {
      const params = [`%${args.name}%`];
      const scope = orgClause('organization_id', params);
      const { rows } = await query(`SELECT name FROM workflows WHERE name ILIKE $1 AND deleted_at IS NULL AND trigger_type <> 'event'${scope} LIMIT 1`, params);
      if (!rows[0]) throw new Error(`No scheduled/manual workflow matching "${args.name}".`);
      return `Run the "${rows[0].name}" automation now (it may send messages)`;
    },
    handler: async (args) => {
      const params = [`%${args.name}%`];
      const scope = orgClause('organization_id', params);
      const { rows } = await query(`SELECT * FROM workflows WHERE name ILIKE $1 AND deleted_at IS NULL AND trigger_type <> 'event'${scope} LIMIT 1`, params);
      const wf = rows[0];
      if (!wf) return { content: `No scheduled/manual workflow matching "${args.name}".` };
      const { buildContext, addBusinessSnapshot, startRun } = await import('../../services/workflowEngine.service.js');
      const ctx = await buildContext('manual', { organizationId: wf.organization_id });
      await addBusinessSnapshot(ctx, wf.organization_id);
      const run = await startRun(wf, ctx);
      return { content: `Ran "${wf.name}": ${run.status}${run.error ? ` — ${run.error}` : ''}.`, meta: { navigate: '/automation' } };
    },
  },
  {
    name: 'list_open_support_tickets',
    module: 'support',
    description: 'List open support tickets (not resolved/closed), most urgent first.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async () => {
      const params = [];
      const scope = orgClause('c.organization_id', params);
      const { rows } = await query(
        `SELECT t.subject, t.status, t.priority, c.name AS client FROM support_tickets t
         LEFT JOIN clients c ON c.id = t.client_id
         WHERE t.deleted_at IS NULL AND t.status NOT IN ('resolved', 'closed')${scope}
         ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, t.created_at LIMIT 15`,
        params
      );
      if (!rows.length) return { content: 'No open support tickets.' };
      return { content: `${rows.length} open ticket(s):\n${rows.map((r) => `- [${r.priority}] ${r.subject}${r.client ? ` (${r.client})` : ''} — ${r.status}`).join('\n')}` };
    },
  },
];
