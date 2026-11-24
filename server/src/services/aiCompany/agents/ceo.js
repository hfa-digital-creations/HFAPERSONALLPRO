import { query } from '../../../config/db.js';
import { createTask } from '../runtime.js';
import { ai, notifyOwners, whatsappOwner, orgName } from '../helpers.js';

/**
 * AI CEO. Morning: reads the whole business, decides the day's work and
 * assigns it to the AI employees, then briefs the owner. Evening: reviews
 * what got done, re-queues failures. Monday: weekly review.
 */

const one = async (sql, params) => (await query(sql, params)).rows[0] || {};

export async function gatherState(orgId) {
  const p = [orgId];
  const [leads, clients, money, content, ads, errors, approvals, yesterday] = await Promise.all([
    one(
      `SELECT count(*) FILTER (WHERE status = 'lead')::int AS open_leads,
              count(*) FILTER (WHERE status = 'lead' AND created_at > now() - interval '7 days')::int AS new_leads_7d,
              count(*) FILTER (WHERE status = 'lead' AND COALESCE((SELECT max(created_at) FROM client_activities a WHERE a.client_id = c.id), c.created_at) < now() - interval '3 days')::int AS stale_leads
       FROM clients c WHERE organization_id = $1 AND deleted_at IS NULL`,
      p
    ),
    one(
      `SELECT count(*) FILTER (WHERE status = 'active')::int AS active_clients,
              count(*) FILTER (WHERE status = 'active' AND onboarded_at IS NULL)::int AS not_onboarded
       FROM clients WHERE organization_id = $1 AND deleted_at IS NULL`,
      p
    ),
    one(
      `SELECT count(*) FILTER (WHERE status IN ('unpaid', 'overdue'))::int AS unpaid_count,
              COALESCE(sum(total_amount) FILTER (WHERE status IN ('unpaid', 'overdue')), 0)::float AS unpaid_total,
              count(*) FILTER (WHERE status IN ('unpaid', 'overdue') AND due_date < current_date)::int AS overdue_count,
              COALESCE(sum(total_amount) FILTER (WHERE status = 'paid' AND date_trunc('month', updated_at) = date_trunc('month', now())), 0)::float AS paid_this_month
       FROM invoices WHERE organization_id = $1 AND deleted_at IS NULL`,
      p
    ),
    one(
      `SELECT count(*) FILTER (WHERE scheduled_for <= current_date AND status <> 'posted')::int AS due_today,
              count(*) FILTER (WHERE scheduled_for BETWEEN current_date AND current_date + 7)::int AS next_7_days,
              count(*) FILTER (WHERE status = 'posted' AND published_at > now() - interval '7 days')::int AS posted_7d
       FROM content_items WHERE organization_id = $1 AND deleted_at IS NULL`,
      p
    ),
    one(`SELECT count(*) FILTER (WHERE status = 'ACTIVE')::int AS active_campaigns FROM meta_campaigns`, []),
    one(`SELECT count(*)::int AS open_errors FROM app_errors WHERE status = 'open'`, []),
    one(
      `SELECT (SELECT count(*)::int FROM ai_approvals WHERE organization_id = $1 AND status = 'pending') AS pending,
              (SELECT count(*)::int FROM lead_prospects WHERE organization_id = $1 AND created_at > now() - interval '1 day') AS prospects_found_24h,
              (SELECT count(*)::int FROM lead_prospects WHERE organization_id = $1 AND status = 'replied') AS prospects_replied,
              (SELECT count(*)::int FROM clients WHERE organization_id = $1 AND deleted_at IS NULL AND status = 'lead' AND qualification_grade = 'hot') AS hot_leads,
              (SELECT count(*)::int FROM clients WHERE organization_id = $1 AND deleted_at IS NULL AND status = 'lead' AND qualification_grade = 'warm') AS warm_leads`,
      p
    ),
    one(
      `SELECT count(*) FILTER (WHERE status = 'done')::int AS done, count(*) FILTER (WHERE status = 'failed')::int AS failed
       FROM agent_tasks WHERE organization_id = $1 AND created_at > now() - interval '1 day'`,
      p
    ),
  ]);
  let billing = null;
  try {
    const { rows } = await query(`SELECT a.ad_account_id FROM meta_ad_accounts a ORDER BY (SELECT count(*) FROM meta_campaigns c WHERE c.ad_account_id = a.id) DESC LIMIT 1`);
    if (rows[0]) {
      const { getAccountBilling } = await import('../../metaAdsExtras.service.js');
      const b = await getAccountBilling(rows[0].ad_account_id);
      billing = { account: b.name, status: b.status, funds: b.fundingSource, spendCapReached: b.spendCap != null && b.amountSpent >= b.spendCap - 1 };
    }
  } catch {
    /* Meta not connected */
  }
  return { leads, clients, money, content, ads: { ...ads, billing }, engineering: errors, pipeline: approvals, last24h: yesterday };
}

/** The work every morning plan includes when the state calls for it. */
function basePlan(state, limits, weekday) {
  const t = [];
  if (state.leads.stale_leads > 0) t.push({ agent: 'sales', type: 'nurture_leads', title: `Follow up ${state.leads.stale_leads} quiet lead(s)`, priority: 2 });
  if (state.clients.not_onboarded > 0) t.push({ agent: 'account_manager', type: 'onboard_clients', title: `Onboard ${state.clients.not_onboarded} new client(s)`, priority: 1 });
  if (state.content.due_today > 0) t.push({ agent: 'content', type: 'publish_today', title: `Create, check and publish today's content (${state.content.due_today})`, priority: 3 });
  if (state.content.next_7_days < 3) t.push({ agent: 'strategist', type: 'agency_content_plan', title: 'Plan the agency’s next 30 days of content', priority: 4 });
  if (state.ads.active_campaigns > 0 && limits.adsAutoOptimize) t.push({ agent: 'ads', type: 'optimize_ads', title: 'Optimise running Meta ads', priority: 3 });
  if (state.money.overdue_count > 0) t.push({ agent: 'accountant', type: 'chase_invoices', title: `Chase ${state.money.overdue_count} overdue invoice(s)`, priority: 2 });
  if (state.engineering.open_errors > 0) t.push({ agent: 'engineer', type: 'check_errors', title: `Look at ${state.engineering.open_errors} app error(s)`, priority: 4 });
  if (weekday === 'Mon' && state.clients.active_clients > 0) t.push({ agent: 'account_manager', type: 'weekly_reports', title: 'Send weekly reports to clients', priority: 3 });
  t.push({ agent: 'automation', type: 'automation_daily', title: 'Check automations: stuck / failing runs', priority: 4 });
  if (weekday === 'Mon') t.push({ agent: 'automation', type: 'suggest_automations', title: 'Suggest useful new automations', priority: 5 });
  t.push({ agent: 'crm', type: 'crm_daily', title: 'Tidy the CRM: close won/lost deals, assign owners, flag stalled deals', priority: 2 });
  t.push({ agent: 'project_manager', type: 'projects_daily', title: 'Assign tasks, check deadlines and project health', priority: 3 });
  t.push({ agent: 'finance', type: 'finance_daily', title: 'Check the books, reconcile payments, cash outlook', priority: 3 });
  if (weekday === 'Mon') t.push({ agent: 'finance', type: 'finance_report', title: 'Weekly finance report', priority: 4, input: { kind: 'weekly' } });
  if (new Date(Date.now() + 5.5 * 3600e3).getUTCDate() === 1) t.push({ agent: 'finance', type: 'finance_report', title: 'Monthly finance report (last month)', priority: 4, input: { kind: 'monthly' } });
  if (weekday === 'Mon') t.push({ agent: 'marketing', type: 'marketing_review', title: 'Weekly marketing review — what worked, lessons for content', priority: 4 });
  if (new Date(Date.now() + 5.5 * 3600e3).getUTCDate() === 1 || weekday === 'Mon') t.push({ agent: 'marketing', type: 'plan_client_content', title: 'Make sure every client has next month planned', priority: 4 });
  if (limits.leadGenEnabled) t.push({ agent: 'lead_gen', type: 'find_prospects', title: `Find up to ${limits.prospectsPerDay} new prospects`, priority: 3 });
  if (weekday === 'Mon') {
    t.push({ agent: 'lead_gen', type: 'lead_gen_report', title: 'Lead Gen weekly numbers', priority: 5 });
    t.push({ agent: 'qualifier', type: 'calibrate_qualification', title: 'Check qualification accuracy against results', priority: 5 });
  }
  return t;
}

async function deliverBrief(ctx, title, brief) {
  await notifyOwners(ctx.organizationId, title, brief, '/ai-company');
  await whatsappOwner(ctx, `*${title}*\n\n${brief}`).catch(() => {});
  // Spoken in a live voice session, if the owner is in one.
  try {
    const { speakToUser } = await import('../../../sockets/index.js');
    const { rows } = await query(`SELECT id FROM users WHERE is_active = true AND (organization_id = $1 AND role IN ('admin','owner') OR role IN ('super_admin','owner'))`, [ctx.organizationId]);
    for (const u of rows) speakToUser(u.id, `${title}: ${brief.slice(0, 600)}`);
  } catch {
    /* no voice session */
  }
}

async function dailyCycle(_input, ctx) {
  const state = await gatherState(ctx.organizationId);
  const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(new Date());
  // Only jobs switched on in Settings → Automations.
  const { isAgentTaskOn } = await import('../../automationSwitches.service.js');
  const plan = [];
  for (const t of basePlan(state, ctx.limits, weekday)) if (await isAgentTaskOn(ctx.organizationId, t.agent, t.type)) plan.push(t);
  const company = await orgName(ctx.organizationId);

  const out = await ai(
    `You are the AI CEO of ${company}, a digital marketing agency in Salem, Tamil Nadu that is run entirely by AI employees (sales, account manager, strategist, content, ads, accountant, engineer, video editor). The owner only reads your brief.
TODAY'S BUSINESS STATE: ${JSON.stringify(state)}
WORK ALREADY PLANNED FOR TODAY: ${JSON.stringify(plan.map((t) => t.title))}

1. Write the owner's morning brief: 5-8 short lines, simple English (a little Tamil is fine). What matters today, the numbers, the plan, and anything ONLY the owner can do (e.g. add ad funds, connect an account) — be specific, never vague.
2. Set today's top 3 business goals.
Return ONLY JSON: {"brief": "...", "goals": ["...", "...", "..."], "ownerActions": ["things only the owner can do, or empty"]}`,
    { json: true }
  );

  for (const t of plan) await createTask({ organizationId: ctx.organizationId, ...t, createdBy: 'ceo' });
  const brief = `${out.brief}\n\nToday's goals:\n${(out.goals || []).map((g, i) => `${i + 1}. ${g}`).join('\n')}${out.ownerActions?.length ? `\n\nNeeds you:\n${out.ownerActions.map((a) => `• ${a}`).join('\n')}` : ''}\n\nI assigned ${plan.length} task(s) to the team.`;
  await query(`INSERT INTO ceo_briefs (organization_id, kind, brief, state, tasks_created) VALUES ($1, 'daily', $2, $3, $4)`, [ctx.organizationId, brief, JSON.stringify(state), plan.length]);
  await deliverBrief(ctx, 'Good morning — your AI CEO brief', brief);
  return { summary: `Planned the day: ${plan.length} task(s) assigned. ${String(out.goals?.[0] || '')}`, output: { state, plan, goals: out.goals, ownerActions: out.ownerActions } };
}

async function todaysWork(orgId) {
  const { rows } = await query(
    `SELECT agent, type, status, summary FROM agent_tasks WHERE organization_id = $1 AND created_at > now() - interval '14 hours' AND agent <> 'ceo' ORDER BY created_at`,
    [orgId]
  );
  return rows;
}

async function eveningReview(_input, ctx) {
  const work = await todaysWork(ctx.organizationId);
  // Failed tasks get one more try tomorrow morning.
  const failed = work.filter((w) => w.status === 'failed');
  const out = await ai(
    `You are the AI CEO of a digital agency. Today's work by your AI employees: ${JSON.stringify(work)}
Write a 3-5 line evening summary for the owner: what was done, what failed and why (simply), and what happens tomorrow. Plain text.`
  );
  await query(`INSERT INTO ceo_briefs (organization_id, kind, brief, state, tasks_created) VALUES ($1, 'daily', $2, $3, 0)`, [ctx.organizationId, `Evening review\n\n${out}`, JSON.stringify({ work })]);
  await deliverBrief(ctx, 'Evening review from your AI CEO', out);
  return { summary: `Reviewed ${work.length} task(s); ${failed.length} failed.`, output: { work } };
}

async function weeklyReview(_input, ctx) {
  const { rows } = await query(
    `SELECT agent, count(*) FILTER (WHERE status = 'done')::int AS done, count(*) FILTER (WHERE status = 'failed')::int AS failed
     FROM agent_tasks WHERE organization_id = $1 AND created_at > now() - interval '7 days' GROUP BY agent`,
    [ctx.organizationId]
  );
  const state = await gatherState(ctx.organizationId);
  const out = await ai(
    `You are the AI CEO of a digital agency run by AI employees. Last 7 days of work per employee: ${JSON.stringify(rows)}. Business state now: ${JSON.stringify(state)}.
Write the weekly review for the owner (8-12 lines): results, revenue & pipeline, what worked, what didn't, the plan for next week, and anything the owner must do. Plain text.`
  );
  await query(`INSERT INTO ceo_briefs (organization_id, kind, brief, state, tasks_created) VALUES ($1, 'weekly', $2, $3, 0)`, [ctx.organizationId, out, JSON.stringify({ perAgent: rows, state })]);
  await deliverBrief(ctx, 'Weekly review from your AI CEO', out);
  return { summary: 'Weekly review sent.', output: { perAgent: rows } };
}

export const ceo = {
  name: 'AI CEO',
  role: 'Plans the day, assigns work, reviews results, briefs the owner',
  tasks: { daily_cycle: dailyCycle, evening_review: eveningReview, weekly_review: weeklyReview },
};
