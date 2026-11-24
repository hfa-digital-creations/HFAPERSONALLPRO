import { query } from '../../config/db.js';
import { currentOrgId } from '../toolContext.js';
import { overview, listApprovals, decideApproval, runNow, listBriefs, listProspects, listQualification, overrideGrade } from '../../services/aiCompany/company.service.js';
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
    name: 'find_prospects',
    module: 'system',
    description:
      'Have the AI Lead Generator search for new local business prospects now — e.g. "find 20 clinics in Erode", "puthu leads kandupidi". Optional niche (business type), city and count. It audits each, adds the good ones to the CRM as leads and drafts first messages for approval.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        niche: { type: 'string', description: 'Business type, e.g. "clinic", "bakery"' },
        city: { type: 'string', description: 'City, e.g. "Erode"' },
        count: { type: 'number', description: 'How many prospects (max = daily limit)' },
      },
    },
    handler: async (a, ctx) => {
      const input = { force: true, ...(a.niche ? { niche: a.niche } : {}), ...(a.city ? { city: a.city } : {}), ...(a.count ? { count: a.count } : {}) };
      const task = await runNow(await adminOrg(ctx.userId), { agent: 'lead_gen', type: 'find_prospects', input });
      return {
        content: `Started looking for ${a.count || ''} ${a.niche || 'business'} prospects${a.city ? ` in ${a.city}` : ''}. It takes a few minutes; results appear on AI Company → Lead Gen and first messages wait in Approvals.`,
        meta: { navigate: '/ai-company?tab=leadgen' },
      };
    },
  },
  {
    name: 'show_prospects',
    module: 'system',
    description: 'Summarise the prospects the AI Lead Generator found (today and overall): counts, the best ones and why.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async (_a, ctx) => {
      const { prospects, stats } = await listProspects(await adminOrg(ctx.userId));
      const top = prospects.filter((p) => p.status !== 'skipped').slice(0, 8);
      return {
        content: `Prospects: ${stats.total} found (${stats.today} today), ${stats.qualified} good, ${stats.contacted} contacted, ${stats.replied} replied.\n${top.map((p, i) => `${i + 1}. ${p.business_name} (${p.category}, ${p.city}) — ${p.score}/100 — ${p.gaps || ''} [${p.status}]`).join('\n') || 'None yet.'}`,
        meta: { navigate: '/ai-company?tab=leadgen' },
      };
    },
  },
  {
    name: 'show_qualified_leads',
    module: 'system',
    description:
      'Show leads by AI qualification grade (hot / warm / cold / unfit) with the reason — e.g. "show hot leads", "why is Ravi marked cold?". Optional grade filter or a lead name to explain.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: { grade: { type: 'string', description: 'hot | warm | cold | unfit' }, name: { type: 'string', description: 'A lead name to explain in detail' } },
    },
    handler: async (a, ctx) => {
      let leads = await listQualification(await adminOrg(ctx.userId));
      if (a.name) {
        const l = leads.find((x) => `${x.name} ${x.company || ''}`.toLowerCase().includes(String(a.name).toLowerCase()));
        if (!l) return { content: `No lead named "${a.name}".` };
        const q = l.qualification || {};
        return {
          content: `${l.name}: ${String(l.grade || 'not graded').toUpperCase()} (${l.score ?? '-'}/100) — ${l.reason || ''}\nBudget: ${q.budget?.status} (${q.budget?.note || ''})\nDecision maker: ${q.authority?.status} (${q.authority?.note || ''})\nNeed: ${q.need?.status} (${q.need?.note || ''})\nTimeline: ${q.timeline?.status} (${q.timeline?.note || ''})${l.override ? '\n(Grade set manually.)' : ''}`,
          meta: { navigate: `/crm/${l.id}` },
        };
      }
      if (a.grade) leads = leads.filter((l) => l.grade === String(a.grade).toLowerCase());
      return {
        content: leads.length ? leads.slice(0, 12).map((l, i) => `${i + 1}. ${l.name}${l.company ? ` (${l.company})` : ''} — ${String(l.grade || 'not graded').toUpperCase()} ${l.score ?? ''} — ${l.reason || ''}`).join('\n') : 'No leads in that group.',
        meta: { navigate: '/ai-company?tab=qualification' },
      };
    },
  },
  {
    name: 'set_lead_grade',
    module: 'system',
    description: 'Manually set a lead’s qualification grade (hot/warm/cold/unfit) — the AI then keeps it. Use "auto" to let the AI decide again.',
    destructive: true,
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: 'Lead name' }, grade: { type: 'string', description: 'hot | warm | cold | unfit | auto' } },
      required: ['name', 'grade'],
    },
    summarize: async (a, ctx) => {
      const leads = await listQualification(await adminOrg(ctx.userId));
      const l = leads.find((x) => `${x.name} ${x.company || ''}`.toLowerCase().includes(String(a.name).toLowerCase()));
      if (!l) throw new Error(`No lead named "${a.name}".`);
      return `Set ${l.name} to ${String(a.grade).toUpperCase()} (currently ${String(l.grade || 'not graded').toUpperCase()})`;
    },
    handler: async (a, ctx) => {
      const orgId = await adminOrg(ctx.userId);
      const l = (await listQualification(orgId)).find((x) => `${x.name} ${x.company || ''}`.toLowerCase().includes(String(a.name).toLowerCase()));
      if (!l) throw new Error(`No lead named "${a.name}".`);
      const g = String(a.grade).toLowerCase();
      await overrideGrade(orgId, l.id, g === 'auto' ? null : g, 'voice');
      return { content: `${l.name} is now ${g === 'auto' ? 'back to automatic grading' : g.toUpperCase()}.` };
    },
  },
  {
    name: 'ai_plan_project',
    module: 'projects',
    description:
      'Have the AI Project Manager create a complete project from a description — phases, tasks with due dates and estimates, assigned to the team by workload. E.g. "create a 30-day Instagram launch project for Karthik Textiles, deadline 25 December". Optional client name, start and due dates (YYYY-MM-DD).',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        brief: { type: 'string', description: 'What the project is, in the user’s words' },
        clientName: { type: 'string' },
        startDate: { type: 'string', description: 'YYYY-MM-DD' },
        dueDate: { type: 'string', description: 'YYYY-MM-DD' },
      },
      required: ['brief'],
    },
    handler: async (a, ctx) => {
      const orgId = await adminOrg(ctx.userId);
      let clientId = null;
      if (a.clientName) {
        const { rows } = await query(
          `SELECT id FROM clients WHERE organization_id = $1 AND deleted_at IS NULL AND (name ILIKE $2 OR company ILIKE $2) LIMIT 1`,
          [orgId, `%${a.clientName}%`]
        );
        clientId = rows[0]?.id || null;
      }
      const ok = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? d : undefined);
      await runNow(orgId, { agent: 'project_manager', type: 'plan_project', input: { brief: a.brief, clientId, startDate: ok(a.startDate), dueDate: ok(a.dueDate) }, dryRun: false });
      return { content: `The AI Project Manager is planning it now (about a minute): phases, tasks, due dates and assignments${a.clientName && !clientId ? ` — note: no client named "${a.clientName}" was found, so it isn't linked to a client` : ''}. It will appear in Projects.`, meta: { navigate: '/projects' } };
    },
  },
  {
    name: 'project_health',
    module: 'projects',
    description: 'Which projects are on track, at risk or late (from the AI Project Manager’s daily check), and who has overdue tasks.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async (_a, ctx) => {
      const orgId = await adminOrg(ctx.userId);
      const { rows } = await query(
        `SELECT name, health, health_note, progress_pct, due_date FROM projects WHERE organization_id = $1 AND deleted_at IS NULL AND status IN ('planning', 'active')
         ORDER BY CASE health WHEN 'late' THEN 0 WHEN 'at_risk' THEN 1 ELSE 2 END LIMIT 15`,
        [orgId]
      );
      return {
        content: rows.length ? rows.map((p) => `${p.name}: ${String(p.health || 'not checked yet').replace('_', ' ')} — ${p.progress_pct ?? 0}% done${p.due_date ? `, due ${new Date(p.due_date).toLocaleDateString('en-IN')}` : ''}${p.health_note ? ` (${p.health_note})` : ''}`).join('\n') : 'No running projects.',
        meta: { navigate: '/projects' },
      };
    },
  },
  {
    name: 'marketing_status',
    module: 'marketing',
    description:
      'Real marketing results from the AI Marketing Manager: recent Instagram posts with likes/comments, best and worst posts, posts in the last 30 days, what is scheduled next, and the lessons the AI learned. Use for "how is our Instagram doing?", "marketing results?", "best post?".',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async (_a, ctx) => {
      const orgId = await adminOrg(ctx.userId);
      const { marketingOverview } = await import('../../services/aiCompany/agents/marketing.js');
      const o = await marketingOverview(orgId, (await getSettings(orgId)).limits);
      const ig = o.instagram.posts ? o.instagram : null;
      const st = ig?.stats;
      return {
        content: `${ig ? `Instagram (${ig.account}): ${st.postsLast30Days} posts in 30 days, average engagement ${st.avgEngagement} (likes + 3×comments). Best: ${st.best.map((p) => `${p.date} ${p.type} ${p.likes}♥ ${p.comments}💬 "${p.caption.slice(0, 50)}"`).join('; ')}.` : `Instagram: ${o.instagram.error}`}
Next scheduled: ${o.upcoming.slice(0, 4).map((c) => `${c.scheduled_for?.slice?.(0, 10) || c.scheduled_for} ${c.topic}`).join('; ') || 'nothing'}.
Lessons in use: ${o.lessons.join(' | ') || 'none yet'}.`,
        meta: { navigate: '/growth?section=marketing' },
      };
    },
  },
  {
    name: 'create_automation',
    module: 'automation',
    description:
      'Build and switch on a business automation from a plain-language instruction (Tamil or English), e.g. "when a lead comes from Meta, welcome them on WhatsApp and create a deal", "every Monday 9am send me unpaid invoices".',
    destructive: true, // a new automation can message clients — confirm first
    parameters: { type: 'object', properties: { instruction: { type: 'string', description: 'What should happen, and when' } }, required: ['instruction'] },
    summarize: async (a) => `Create and switch on an automation: "${String(a.instruction).slice(0, 160)}"`,
    handler: async (a, ctx) => {
      const orgId = await adminOrg(ctx.userId);
      const { createAutomation } = await import('../../services/aiCompany/agents/automation.js');
      const s = await getSettings(orgId);
      const out = await createAutomation({ description: a.instruction, userId: ctx.userId }, { organizationId: orgId, settings: s, limits: s.limits, dryRun: false, task: { id: null, agent: 'automation' } });
      return { content: out.summary, meta: { navigate: '/automation?tab=workflows' } };
    },
  },
  {
    name: 'finance_overview',
    module: 'system',
    description:
      'Live finance numbers from the AI Finance Manager: this month vs last month revenue (excl. GST), spend, profit & margin, GST collected, money owed to us (aging), 30-day cash forecast, pipeline, top clients and alerts. Use for "how is money?", "profit evlo?", "who owes us?", "cash flow?".',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async (_a, ctx) => {
      const { financeOverview } = await import('../../services/aiCompany/agents/finance.js');
      const o = await financeOverview(await adminOrg(ctx.userId));
      const m = o.metrics;
      const inr = (n) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;
      return {
        content: `This month: revenue ${inr(m.thisMonth.netRevenue)} (excl. GST; ${m.growth.revenue ?? '–'}% vs last month), spend ${inr(m.thisMonth.expenses)}, profit ${inr(m.thisMonth.profit)}${m.thisMonth.margin != null ? ` (${m.thisMonth.margin}% margin)` : ''}, GST collected ${inr(m.thisMonth.gstCollected)}.
Owed to us: ${inr(m.receivables.total)} across ${m.receivables.count} invoice(s) (over 60 days: ${inr(m.receivables.aging.days60plus)}).
Next 30 days cash: in ~${inr(m.cashForecast30.expectedIn)}, out ~${inr(m.cashForecast30.expectedOut)}, net ${inr(m.cashForecast30.net)}.
Pipeline: ${m.pipeline.openDeals} open deal(s) worth ${inr(m.pipeline.openValue)} (weighted ${inr(m.pipeline.weightedValue)}).
${o.alerts.length ? `Alerts: ${o.alerts.join(' ')}` : 'No alerts.'}${o.reports[0] ? `\nLatest CFO report: ${o.reports[0].commentary.slice(0, 600)}` : ''}`,
        meta: { navigate: '/finance' },
      };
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
