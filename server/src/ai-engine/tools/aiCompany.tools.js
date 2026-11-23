import { query } from '../../config/db.js';
import { currentOrgId } from '../toolContext.js';
import { overview, listApprovals, decideApproval, runNow, listBriefs } from '../../services/aiCompany/company.service.js';
import { getSettings, saveSettings } from '../../services/aiCompany/settings.js';

// Voice/chat access to the AI Company: "what did the AI team do today?",
// "run the CEO now", "any approvals?", "approve it". Admins only.

async function adminOrg(userId) {
  const { rows } = await query('SELECT role, organization_id FROM users WHERE id = $1', [userId]);
  if (!['super_admin', 'owner', 'admin'].includes(rows[0]?.role)) throw new Error('Only admins can manage the AI Company.');
  const id = currentOrgId() || rows[0].organization_id;
  if (id) return id;
  const one = await query(`SELECT id FROM organizations WHERE status = 'active' ORDER BY created_at LIMIT 1`);
  if (!one.rows[0]) throw new Error('No organization found.');
  return one.rows[0].id;
}

/** @type {import('./types.js').ToolDefinition[]} */
export const aiCompanyTools = [
  {
    name: 'ai_company_status',
    module: 'system',
    description:
      'Status of the AI Company (the AI CEO and AI employees that run the agency): what each AI employee did today, the latest CEO brief, pending approvals, and whether it is on / in dry-run. Use for "what did the AI team do today?", "CEO brief enna?", "AI company status".',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async (_a, ctx) => {
      const o = await overview(await adminOrg(ctx.userId));
      const agents = o.agents.map((a) => `${a.name}: ${a.lastTask ? `${a.lastTask.status} — ${a.lastTask.summary || a.lastTask.title}` : 'no work yet'}`).join('\n');
      return {
        content: `AI Company is ${o.settings.enabled ? 'ON' : 'OFF'}${o.settings.dryRun ? ' (dry run: nothing is sent or published)' : ''}. Today: ${o.today.done} done, ${o.today.in_progress} in progress, ${o.today.failed} failed. Pending approvals: ${o.pendingApprovals}.
Latest CEO brief: ${o.latestBrief ? o.latestBrief.brief.slice(0, 1200) : 'none yet'}
Employees:\n${agents}`,
        meta: { navigate: '/ai-company' },
      };
    },
  },
  {
    name: 'run_ai_ceo',
    module: 'system',
    description:
      'Run the AI CEO now (morning planning: reviews the business and assigns work to the AI employees), or run one AI employee task now. agent/type examples: ceo/daily_cycle, ceo/evening_review, sales/nurture_leads, content/publish_today, ads/optimize_ads, accountant/chase_invoices, account_manager/onboard_clients, strategist/agency_content_plan, engineer/check_errors.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        agent: { type: 'string', description: 'Default ceo' },
        type: { type: 'string', description: 'Default daily_cycle' },
      },
    },
    handler: async (a, ctx) => {
      const task = await runNow(await adminOrg(ctx.userId), { agent: a.agent || 'ceo', type: a.type || 'daily_cycle' });
      return { content: `Started "${task.title}"${task.dry_run ? ' in dry-run mode' : ''}. It runs within a minute; the result shows on the AI Company page.`, meta: { navigate: '/ai-company?tab=tasks' } };
    },
  },
  {
    name: 'list_pending_approvals',
    module: 'system',
    description: 'List things the AI employees want the owner to approve (e.g. raising an ad budget above the limit). Numbered, so the user can say which to approve or reject.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async (_a, ctx) => {
      const list = await listApprovals(await adminOrg(ctx.userId));
      if (!list.length) return { content: 'Nothing is waiting for your approval.', meta: { navigate: '/ai-company?tab=approvals' } };
      return { content: list.map((x, i) => `${i + 1}. ${x.summary}`).join('\n'), meta: { navigate: '/ai-company?tab=approvals' } };
    },
  },
  {
    name: 'decide_approval',
    module: 'system',
    description: 'Approve or reject one pending AI request by its number from list_pending_approvals.',
    destructive: true,
    parameters: {
      type: 'object',
      properties: {
        number: { type: 'number', description: 'Number from list_pending_approvals' },
        approve: { type: 'boolean', description: 'true = approve, false = reject' },
      },
      required: ['number', 'approve'],
    },
    summarize: async (a, ctx) => {
      const list = await listApprovals(await adminOrg(ctx.userId));
      const x = list[Number(a.number) - 1];
      if (!x) throw new Error(`There is no request number ${a.number}.`);
      return `${a.approve ? 'Approve' : 'Reject'}: ${x.summary}`;
    },
    handler: async (a, ctx) => {
      const orgId = await adminOrg(ctx.userId);
      const x = (await listApprovals(orgId))[Number(a.number) - 1];
      if (!x) throw new Error(`There is no request number ${a.number}.`);
      const r = await decideApproval(orgId, x.id, { approve: !!a.approve, userId: ctx.userId });
      return { content: `${r.status === 'approved' ? 'Approved' : 'Rejected'}. ${r.result}` };
    },
  },
  {
    name: 'set_ai_company_mode',
    module: 'system',
    description: 'Turn the AI Company on or off, or switch dry-run (practice mode: nothing is sent, posted or spent) on or off.',
    destructive: true,
    parameters: {
      type: 'object',
      properties: { enabled: { type: 'boolean' }, dryRun: { type: 'boolean' } },
    },
    summarize: async (a) =>
      [a.enabled != null && `Turn the AI Company ${a.enabled ? 'ON' : 'OFF'}`, a.dryRun != null && `${a.dryRun ? 'Switch to dry run (practice)' : 'Go LIVE (real messages, posts and ad changes)'}`].filter(Boolean).join(' and ') ||
      'No change',
    handler: async (a, ctx) => {
      const s = await saveSettings(await adminOrg(ctx.userId), { enabled: a.enabled, dryRun: a.dryRun });
      return { content: `AI Company is now ${s.enabled ? 'ON' : 'OFF'}${s.dryRun ? ' in dry run' : ' and LIVE'}.` };
    },
  },
  {
    name: 'read_ceo_briefs',
    module: 'system',
    description: 'Read recent AI CEO briefs (morning plans, evening and weekly reviews).',
    destructive: false,
    parameters: { type: 'object', properties: { count: { type: 'number' } } },
    handler: async (a, ctx) => {
      const briefs = await listBriefs(await adminOrg(ctx.userId), Math.min(Number(a.count) || 2, 5));
      const s = await getSettings(await adminOrg(ctx.userId));
      return {
        content: briefs.length ? briefs.map((b) => `[${b.kind}, ${new Date(b.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}]\n${b.brief}`).join('\n\n') : `No briefs yet. The CEO plans every day at ${s.limits.ceoDailyTime}.`,
        meta: { navigate: '/ai-company?tab=briefs' },
      };
    },
  },
];
