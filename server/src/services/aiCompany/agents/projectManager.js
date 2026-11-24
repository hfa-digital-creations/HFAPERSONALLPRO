import { query } from '../../../config/db.js';
import { ai, orgName, notifyOwners } from '../helpers.js';
import { notifyUser } from '../../notification.service.js';

/**
 * AI Project Manager.
 *  - plan_project: a plain-language brief → a full project: phases (epics),
 *    tasks with estimates / priority / due dates inside the deadline, and
 *    each task assigned to the least-loaded team member.
 *  - projects_daily: assigns any unassigned tasks (e.g. from projects auto-
 *    created on payment), finds overdue / stalled work, scores each
 *    project's health (progress vs time used) and alerts owner + assignees.
 */

const DAY = 86400e3;
const ymd = (d) => new Date(d).toISOString().slice(0, 10);
const istToday = () => ymd(Date.now() + 5.5 * 3600e3);

/** Active people who can take tasks, with their open-task load. */
async function team(orgId) {
  const { rows } = await query(
    `SELECT u.id, u.name, u.role,
            (SELECT count(*)::int FROM tasks t WHERE t.assignee_id = u.id AND t.deleted_at IS NULL AND t.status <> 'done') AS open_tasks
     FROM users u WHERE u.is_active AND u.organization_id = $1 AND u.role IN ('admin', 'owner', 'employee')
     ORDER BY open_tasks, u.created_at`,
    [orgId]
  );
  return rows;
}

/** Assigns tasks one by one to whoever has the fewest open tasks right now. */
async function balanceAssign(orgId, taskIds) {
  const people = await team(orgId);
  if (!people.length || !taskIds.length) return [];
  const load = new Map(people.map((p) => [p.id, p.open_tasks]));
  const out = [];
  for (const id of taskIds) {
    const [who] = [...load.entries()].sort((a, b) => a[1] - b[1]);
    await query(`UPDATE tasks SET assignee_id = $2, updated_at = now() WHERE id = $1 AND assignee_id IS NULL`, [id, who[0]]);
    load.set(who[0], who[1] + 1);
    out.push({ taskId: id, assigneeId: who[0], name: people.find((p) => p.id === who[0]).name });
  }
  return out;
}

async function planProject(input, ctx) {
  const { organizationId, dryRun } = ctx;
  const brief = String(input.brief || '').trim();
  if (brief.length < 10) throw new Error('Describe the project in a sentence or two.');
  const start = input.startDate || istToday();
  const days = input.dueDate ? Math.max(3, Math.round((new Date(input.dueDate) - new Date(start)) / DAY)) : null;
  let client = null;
  if (input.clientId) client = (await query(`SELECT id, name, company, requirement_details, brand_kit FROM clients WHERE id = $1 AND organization_id = $2`, [input.clientId, organizationId])).rows[0] || null;
  const people = await team(organizationId);
  const company = await orgName(organizationId);

  const plan = await ai(
    `You are the project manager at ${company}, a digital marketing agency in Salem (services: social media & reels, shoots, Meta/Google ads, websites, SEO, branding).
Plan this project realistically for a small team of ${people.length || 1} people.
BRIEF: ${brief}
${client ? `CLIENT: ${JSON.stringify({ name: client.company || client.name, requirement: client.requirement_details, brand: client.brand_kit })}` : ''}
START: ${start}. ${days ? `DEADLINE: must finish within ${days} days.` : 'Choose a realistic duration (most agency projects are 7–45 days).'}
Return ONLY JSON:
{"name": "short project name", "description": "2-3 lines", "durationDays": number,
 "phases": [{"title": "phase", "description": "1 line",
   "tasks": [{"title": "specific task", "description": "what done looks like", "startDay": 0-based day offset, "dueDay": day offset, "estimateHours": number, "priority": "low|medium|high|urgent"}]}]}
Rules: 3-6 phases in a sensible order (e.g. discovery → content/design → build/production → review → launch → report); 3-8 concrete tasks per phase; dueDay ≥ startDay; all within durationDays${days ? ` (≤ ${days})` : ''}; include client review/approval steps.`,
    { json: true }
  );
  const phases = Array.isArray(plan.phases) ? plan.phases : [];
  const taskCount = phases.reduce((n, p) => n + (p.tasks || []).length, 0);
  if (!taskCount) throw new Error('The AI could not produce a task plan — try a more specific brief.');
  const duration = Math.min(days || Number(plan.durationDays) || 30, 365);
  const dueDate = input.dueDate || ymd(new Date(start).getTime() + duration * DAY);
  if (dryRun) return { summary: `Dry run: would create "${plan.name}" with ${phases.length} phases and ${taskCount} tasks, due ${dueDate}.`, output: { plan } };

  const { rows } = await query(
    `INSERT INTO projects (organization_id, client_id, name, description, status, start_date, due_date, budget, ai_analysis_status)
     VALUES ($1, $2, $3, $4, 'active', $5, $6, $7, 'completed') RETURNING id`,
    [organizationId, client?.id || null, String(input.name || plan.name || 'New project').slice(0, 200), plan.description || brief, start, dueDate, input.budget || null]
  );
  const projectId = rows[0].id;
  const taskIds = [];
  const clamp = (d) => Math.max(0, Math.min(duration, Math.round(Number(d) || 0)));
  for (const ph of phases) {
    const e = await query(`INSERT INTO epics (project_id, title, description, generated_by_ai) VALUES ($1, $2, $3, true) RETURNING id`, [projectId, String(ph.title).slice(0, 200), ph.description || null]);
    for (const t of ph.tasks || []) {
      const s = clamp(t.startDay);
      const d = Math.max(s, clamp(t.dueDay));
      const r = await query(
        `INSERT INTO tasks (organization_id, project_id, epic_id, title, description, status, priority, start_date, due_date, time_estimate_minutes, generated_by_ai)
         VALUES ($1, $2, $3, $4, $5, 'todo', $6, $7, $8, $9, true) RETURNING id`,
        [organizationId, projectId, e.rows[0].id, String(t.title).slice(0, 300), t.description || null, ['low', 'medium', 'high', 'urgent'].includes(t.priority) ? t.priority : 'medium', ymd(new Date(start).getTime() + s * DAY), ymd(new Date(start).getTime() + d * DAY), Math.round((Number(t.estimateHours) || 2) * 60)]
      );
      taskIds.push(r.rows[0].id);
    }
  }
  const assigned = await balanceAssign(organizationId, taskIds);
  const perPerson = assigned.reduce((m, a) => ((m[a.name] = (m[a.name] || 0) + 1), m), {});
  for (const [name, n] of Object.entries(perPerson)) {
    const id = assigned.find((a) => a.name === name).assigneeId;
    await notifyUser(id, { title: 'New project tasks', body: `${n} task(s) assigned to you in "${plan.name}".`, link: `/projects/${projectId}` }).catch(() => {});
  }
  return {
    summary: `Created "${plan.name}": ${phases.length} phases, ${taskCount} tasks, due ${dueDate}; assigned ${Object.entries(perPerson).map(([n, c]) => `${n} ${c}`).join(', ') || 'nobody (no team members)'}.`,
    output: { projectId, plan, assigned: perPerson },
  };
}

async function projectsDaily(_input, ctx) {
  const { organizationId, dryRun } = ctx;
  // 1) Unassigned open tasks (e.g. auto-created from a payment) → balanced assignment.
  const { rows: unassigned } = await query(
    `SELECT t.id FROM tasks t JOIN projects p ON p.id = t.project_id
     WHERE p.organization_id = $1 AND p.deleted_at IS NULL AND p.status IN ('planning', 'active') AND t.deleted_at IS NULL AND t.status <> 'done' AND t.assignee_id IS NULL
     ORDER BY t.due_date NULLS LAST LIMIT 200`,
    [organizationId]
  );
  const assigned = dryRun ? [] : await balanceAssign(organizationId, unassigned.map((r) => r.id));

  // 2) Health of every running project: progress vs time used, overdue & stalled work.
  const { rows: projects } = await query(
    `SELECT p.id, p.name, p.start_date, p.due_date, p.status,
            count(t.id) FILTER (WHERE t.deleted_at IS NULL)::int AS total,
            count(t.id) FILTER (WHERE t.deleted_at IS NULL AND t.status = 'done')::int AS done,
            count(t.id) FILTER (WHERE t.deleted_at IS NULL AND t.status <> 'done' AND t.due_date < current_date)::int AS overdue,
            count(t.id) FILTER (WHERE t.deleted_at IS NULL AND t.status = 'in_progress' AND t.updated_at < now() - interval '5 days')::int AS stalled
     FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
     WHERE p.organization_id = $1 AND p.deleted_at IS NULL AND p.status IN ('planning', 'active')
     GROUP BY p.id`,
    [organizationId]
  );
  const report = [];
  for (const p of projects) {
    const progress = p.total ? Math.round((p.done / p.total) * 100) : 0;
    const startMs = new Date(p.start_date || Date.now()).getTime();
    const endMs = p.due_date ? new Date(p.due_date).getTime() + DAY : null;
    const timeUsed = endMs ? Math.max(0, Math.min(100, Math.round(((Date.now() - startMs) / (endMs - startMs)) * 100))) : null;
    let health = 'on_track';
    const why = [];
    if (p.total && p.done === p.total) health = 'done';
    else if (endMs && Date.now() > endMs) (health = 'late'), why.push(`past its due date ${ymd(p.due_date)} at ${progress}% done`);
    else {
      if (timeUsed != null && timeUsed - progress >= 25) (health = 'at_risk'), why.push(`${timeUsed}% of the time used but only ${progress}% done`);
      if (p.overdue >= 3) (health = 'at_risk'), why.push(`${p.overdue} overdue tasks`);
    }
    if (p.overdue && !why.some((w) => w.includes('overdue'))) why.push(`${p.overdue} overdue task(s)`);
    if (p.stalled) why.push(`${p.stalled} task(s) stuck in progress for 5+ days`);
    const note = why.join('; ') || `${progress}% done${timeUsed != null ? `, ${timeUsed}% of time used` : ''}`;
    if (!dryRun) await query(`UPDATE projects SET health = $2, health_note = $3, progress_pct = $4, health_checked_at = now() WHERE id = $1`, [p.id, health, note, progress]);
    report.push({ project: p.name, id: p.id, health, progress, timeUsed, overdue: p.overdue, stalled: p.stalled, note });
  }

  // 3) Tell people: each assignee their overdue / due-today tasks; the owner the risky projects.
  if (!dryRun) {
    const { rows: due } = await query(
      `SELECT t.assignee_id, count(*) FILTER (WHERE t.due_date < current_date)::int AS overdue, count(*) FILTER (WHERE t.due_date = current_date)::int AS today
       FROM tasks t JOIN projects p ON p.id = t.project_id
       WHERE p.organization_id = $1 AND p.deleted_at IS NULL AND t.deleted_at IS NULL AND t.status <> 'done' AND t.assignee_id IS NOT NULL AND t.due_date <= current_date
       GROUP BY t.assignee_id`,
      [organizationId]
    );
    for (const d of due) {
      await notifyUser(d.assignee_id, { title: 'Your tasks today', body: `${d.today} due today${d.overdue ? `, ${d.overdue} overdue` : ''}.`, link: '/projects' }).catch(() => {});
    }
    const risky = report.filter((r) => r.health === 'at_risk' || r.health === 'late');
    if (risky.length) await notifyOwners(organizationId, 'Projects need attention', risky.map((r) => `${r.project}: ${r.health.replace('_', ' ')} — ${r.note}`).join('\n'), '/projects');
  }
  const count = (h) => report.filter((r) => r.health === h).length;
  return {
    summary: `${dryRun ? 'Dry run: ' : ''}${report.length} running project(s): ${count('on_track')} on track, ${count('at_risk')} at risk, ${count('late')} late${assigned.length ? `; assigned ${assigned.length} task(s)` : ''}.`,
    output: { report, assigned: assigned.length },
  };
}

export const projectManager = {
  name: 'AI Project Manager',
  role: 'Plans projects from a brief, assigns tasks by workload, tracks deadlines and project health',
  tasks: { plan_project: planProject, projects_daily: projectsDaily },
};


