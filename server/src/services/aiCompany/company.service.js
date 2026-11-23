import { query } from '../../config/db.js';
import { createTask } from './runtime.js';
import { getSettings } from './settings.js';
import { ApiError } from '../../utils/apiError.js';

/** Read/act API for the AI Company page and the voice assistant. */

export async function overview(organizationId) {
  const { agentDirectory } = await import('./agents/index.js');
  const [stats, perAgent, brief, approvals, settings] = await Promise.all([
    query(
      `SELECT count(*) FILTER (WHERE status = 'done')::int AS done, count(*) FILTER (WHERE status = 'failed')::int AS failed,
              count(*) FILTER (WHERE status IN ('queued', 'running'))::int AS in_progress, count(*) FILTER (WHERE status = 'skipped')::int AS skipped
       FROM agent_tasks WHERE organization_id = $1 AND created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`,
      [organizationId]
    ),
    query(
      `SELECT DISTINCT ON (agent) agent, status, summary, title, finished_at, created_at FROM agent_tasks WHERE organization_id = $1 ORDER BY agent, created_at DESC`,
      [organizationId]
    ),
    query(`SELECT * FROM ceo_briefs WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 1`, [organizationId]),
    query(`SELECT count(*)::int AS n FROM ai_approvals WHERE organization_id = $1 AND status = 'pending'`, [organizationId]),
    getSettings(organizationId),
  ]);
  const last = Object.fromEntries(perAgent.rows.map((r) => [r.agent, r]));
  return {
    agents: agentDirectory().map((a) => ({ ...a, lastTask: last[a.key] || null })),
    today: stats.rows[0],
    latestBrief: brief.rows[0] || null,
    pendingApprovals: approvals.rows[0].n,
    settings,
  };
}

export async function listTasks(organizationId, { status, agent, limit = 100 } = {}) {
  const { rows } = await query(
    `SELECT id, agent, type, title, summary, status, priority, attempts, error, dry_run, created_by, client_id, created_at, started_at, finished_at, run_after
     FROM agent_tasks WHERE organization_id = $1 AND ($2::text IS NULL OR status = $2) AND ($3::text IS NULL OR agent = $3)
     ORDER BY created_at DESC LIMIT $4`,
    [organizationId, status || null, agent || null, Math.min(Number(limit) || 100, 300)]
  );
  return rows;
}

export async function getTask(organizationId, id) {
  const { rows } = await query(`SELECT * FROM agent_tasks WHERE organization_id = $1 AND id = $2`, [organizationId, id]);
  return rows[0] || null;
}

export async function listBriefs(organizationId, limit = 30) {
  const { rows } = await query(`SELECT id, kind, brief, tasks_created, created_at FROM ceo_briefs WHERE organization_id = $1 ORDER BY created_at DESC LIMIT $2`, [
    organizationId,
    limit,
  ]);
  return rows;
}

export async function listApprovals(organizationId, status = 'pending') {
  const { rows } = await query(
    `SELECT a.*, u.name AS decided_by_name FROM ai_approvals a LEFT JOIN users u ON u.id = a.decided_by
     WHERE a.organization_id = $1 AND ($2::text IS NULL OR a.status = $2) ORDER BY a.created_at DESC LIMIT 100`,
    [organizationId, status || null]
  );
  return rows;
}

/** What approving each kind of request actually does. */
async function execute(approval) {
  const p = approval.payload || {};
  if (approval.kind === 'ads_budget') {
    const { setBudget } = await import('../metaManage.service.js');
    await setBudget(p.adAccountId, p.objectId, { daily: p.daily });
    return `Daily budget set to ₹${p.daily}.`;
  }
  if (approval.kind === 'task') {
    await createTask({ organizationId: approval.organization_id, ...p, createdBy: 'owner' });
    return 'Task queued.';
  }
  throw new Error(`Don't know how to carry out "${approval.kind}".`);
}

export async function decideApproval(organizationId, id, { approve, userId }) {
  const { rows } = await query(`SELECT * FROM ai_approvals WHERE id = $1 AND organization_id = $2`, [id, organizationId]);
  const a = rows[0];
  if (!a) throw new ApiError(404, 'Approval not found');
  if (a.status !== 'pending') throw new ApiError(409, `Already ${a.status}.`);
  let result = 'Rejected — nothing was done.';
  if (approve) result = await execute(a);
  await query(`UPDATE ai_approvals SET status = $2, decided_by = $3, decided_at = now() WHERE id = $1`, [id, approve ? 'approved' : 'rejected', userId]);
  return { status: approve ? 'approved' : 'rejected', result };
}

/** Run the CEO (or one agent's task) now instead of waiting for the schedule. */
export async function runNow(organizationId, { agent = 'ceo', type = 'daily_cycle', input = {}, dryRun = null }) {
  const { AGENTS } = await import('./agents/index.js');
  if (!AGENTS[agent]?.tasks?.[type]) throw new ApiError(400, `Unknown task ${agent}/${type}`);
  const task = await createTask({ organizationId, agent, type, title: `${AGENTS[agent].name}: ${type.replace(/_/g, ' ')} (run now)`, input, priority: 0, createdBy: 'owner' });
  if (dryRun != null) await query(`UPDATE agent_tasks SET dry_run = $2 WHERE id = $1`, [task.id, !!dryRun]);
  return { ...task, dry_run: dryRun != null ? !!dryRun : task.dry_run };
}

export async function retryTask(organizationId, id) {
  const { rows } = await query(
    `UPDATE agent_tasks SET status = 'queued', attempts = 0, error = NULL, run_after = now() WHERE id = $1 AND organization_id = $2 AND status IN ('failed', 'skipped') RETURNING *`,
    [id, organizationId]
  );
  if (!rows[0]) throw new ApiError(409, 'Only a failed or skipped task can be retried.');
  return rows[0];
}
