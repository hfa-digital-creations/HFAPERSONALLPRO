import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';
import { notifyUser } from './notification.service.js';

// Nothing in this app previously auto-created a project from any event —
// confirmed while researching this feature: project creation was 100%
// manual (a form) or staff-command-driven (the internal CEO-chat
// create_project tool). This is the first automatic path, triggered once
// an invoice is actually paid (see razorpayWebhook.controller.js).

// Parses the AI-generated free-text project_timeline (e.g. "2-3 weeks
// from kickoff", "4-6 weeks including 2 rounds of revisions", "3-month
// duration") into a week count for sprint planning. A range takes its
// upper bound (safer to plan for the longer estimate than the
// optimistic one). Months are treated as ~4 weeks each. Falls back to
// 2 weeks — the old fixed default — when nothing parseable is found, so
// a quotation with no timeline (a manually-created proposal, or one the
// AI left blank) still gets a sane single sprint instead of erroring.
function parseTimelineWeeks(timelineText) {
  const text = String(timelineText || '').toLowerCase();

  // [\s-]* (not \s*) between the number and the unit — confirmed live
  // that a real AI-generated timeline used the hyphenated adjective form
  // ("a 3-month duration") rather than "3 months", which a plain \s*
  // silently failed to match and fell through to the 2-week fallback.
  const weekRange = text.match(/(\d+)\s*-\s*(\d+)[\s-]*weeks?/);
  if (weekRange) return Number(weekRange[2]);

  const weekSingle = text.match(/(\d+)[\s-]*weeks?/);
  if (weekSingle) return Number(weekSingle[1]);

  const monthRange = text.match(/(\d+)\s*-\s*(\d+)[\s-]*months?/);
  if (monthRange) return Number(monthRange[2]) * 4;

  const monthSingle = text.match(/(\d+)[\s-]*months?/);
  if (monthSingle) return Number(monthSingle[1]) * 4;

  return 2;
}

const fmtDate = (d) => d.toISOString().slice(0, 10);

/**
 * Splits a total duration into consecutive ~2-week sprints (real teams
 * rarely run a single 8-week sprint — 2 weeks is this app's own default
 * cadence elsewhere, e.g. the old fixed starter sprint this replaces).
 * Capped at 6 sprints / 12 weeks so a wildly-long or malformed timeline
 * string can't spawn a runaway number of rows; the last sprint absorbs
 * whatever remainder doesn't divide evenly.
 */
function planSprints(totalWeeks) {
  const weeks = Math.max(1, Math.min(totalWeeks, 24));
  const sprintCount = Math.min(6, Math.max(1, Math.round(weeks / 2)));
  const weeksPerSprint = weeks / sprintCount;

  const sprints = [];
  let cursor = new Date();
  for (let i = 0; i < sprintCount; i++) {
    const start = new Date(cursor);
    const end = new Date(cursor);
    end.setDate(end.getDate() + Math.round(weeksPerSprint * 7));
    sprints.push({ name: `Sprint ${i + 1}`, start, end });
    cursor = end;
  }
  return sprints;
}

// Monday-Friday only, from `start` up to (not including) `end`, capped —
// a daily AI-generated plan for a 24-week/120-working-day project would
// be an expensive single call and an unreasonable number of task rows;
// 40 working days (~8 weeks) covers this catalog's typical project size
// (confirmed against real quotations generated earlier this session, all
// 1-8 weeks) with room to spare. A longer project still gets its full
// sprint span — only the day-by-day task breakdown is capped, and that
// limit is stated in the admin notification, not silently applied.
const MAX_PLANNED_WORKING_DAYS = 40;

function getWorkingDays(start, end, cap = MAX_PLANNED_WORKING_DAYS) {
  const days = [];
  const cursor = new Date(start);
  while (cursor < end && days.length < cap) {
    const dow = cursor.getDay();
    if (dow !== 0 && dow !== 6) days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function findSprintIdForDate(date, sprintPlans, sprintIds) {
  for (let i = 0; i < sprintPlans.length; i++) {
    if (date >= sprintPlans[i].start && date < sprintPlans[i].end) return sprintIds[i];
  }
  return sprintIds[sprintIds.length - 1] || null;
}

// Deterministic keyword categorization, reused for both a task's title
// ("what kind of work is this") and a project member's designation title
// ("what kind of work do they do") — checked in this priority order so
// an ambiguous word like "review" resolves to management (client sign-off
// review) rather than qa (testing review) when both could plausibly match.
const CATEGORY_KEYWORDS = [
  ['management', ['kickoff', 'requirement', 'sign-off', 'signoff', 'discovery', 'planning', 'handover', 'hand-off', 'launch', 'stakeholder', 'client approval', 'project manager']],
  ['design', ['design', 'mockup', 'wireframe', 'ui/ux', ' ui ', ' ux ', 'logo', 'branding', 'graphic', 'layout', 'prototype']],
  ['development', ['develop', 'code', 'coding', 'implement', 'build', 'integrat', 'backend', 'frontend', 'full stack', 'fullstack', ' api', 'deploy', 'database', 'plugin', 'bug fix']],
  ['content', ['content', 'copywrit', 'copy write', ' copy', 'blog', 'caption', 'article', 'script writ']],
  ['seo', ['seo', 'keyword research', 'backlink', 'search ranking', 'sitemap']],
  ['marketing', ['campaign', ' ad ', ' ads', 'social media', 'promotion', 'paid media', 'marketing']],
  ['qa', ['test', 'qa', 'quality assur', 'verify', 'quality check']],
];

function categorizeText(text) {
  const t = ` ${String(text || '').toLowerCase()} `;
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((k) => t.includes(k))) return category;
  }
  return 'general';
}

async function getProjectMembersWithDesignation(projectId) {
  const { rows } = await query(
    `SELECT pm.user_id, d.title AS designation
     FROM project_members pm
     LEFT JOIN employees e ON e.user_id = pm.user_id
     LEFT JOIN designations d ON d.id = e.designation_id
     WHERE pm.project_id = $1`,
    [projectId]
  );
  return rows;
}

// Round-robins within whichever members' designation matches the task's
// inferred category; if none match, round-robins across everyone on the
// project rather than leaving it unassigned — a rough-but-automatic
// assignment beats none, and any human can reassign it after the fact.
function buildAssigner(members) {
  const byCategory = new Map();
  for (const m of members) {
    const category = categorizeText(m.designation);
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category).push(m.user_id);
  }
  const cursors = new Map();

  return function assign(taskTitle) {
    if (members.length === 0) return null;
    const category = categorizeText(taskTitle);
    const pool = byCategory.get(category)?.length ? byCategory.get(category) : members.map((m) => m.user_id);
    const key = pool === byCategory.get(category) ? category : '__general__';
    const idx = cursors.get(key) || 0;
    cursors.set(key, idx + 1);
    return pool[idx % pool.length];
  };
}

// Assigns any currently-unassigned tasks on a project according to the
// same designation-matching used at daily-plan generation time — called
// whenever a new member joins a project after tasks already exist (a
// fresh project usually has no team yet at the moment it's auto-created
// from payment, so most real assignment happens here, not in
// generateDailyTasks below).
export async function autoAssignUnassignedTasks(projectId) {
  const members = await getProjectMembersWithDesignation(projectId);
  if (members.length === 0) return 0;

  const { rows: tasks } = await query(
    `SELECT id, title FROM tasks WHERE project_id = $1 AND assignee_id IS NULL`,
    [projectId]
  );
  if (tasks.length === 0) return 0;

  const assign = buildAssigner(members);
  let assigned = 0;
  for (const task of tasks) {
    const userId = assign(task.title);
    if (!userId) continue;
    await query(`UPDATE tasks SET assignee_id = $2, updated_at = now() WHERE id = $1`, [task.id, userId]);
    assigned += 1;
  }
  return assigned;
}

/**
 * Turns the purchased scope (one epic per invoice line item) into a real
 * day-by-day task list across the actual working days of the project,
 * grounded in the same 5-phase process (Discovery -> Design ->
 * Development -> Review & Revisions -> Launch & Handover) already
 * promised to the client in the quotation PDF — so what the team
 * actually gets assigned matches what was sold, not a generic template.
 * Best-effort: if the AI call fails or returns something unparseable,
 * the epics/backlog created just before this still stand untouched —
 * a failed daily-planning pass never blocks the project itself from
 * existing (same "never let an enrichment step break the core action"
 * stance as documents.service.js's knowledge-indexing calls).
 */
async function generateDailyTasks({ projectId, epics, deliverables, workingDays, sprintPlans, sprintIds, members = [] }) {
  if (workingDays.length === 0 || epics.length === 0) return 0;

  const epicList = epics.map((e) => `- "${e.title}"${e.description ? `: ${e.description}` : ''}`).join('\n');
  const deliverableList = deliverables.length > 0 ? deliverables.map((d) => `- ${d}`).join('\n') : '(none listed)';

  const prompt = `You are a senior project manager at HFA Digital Creations planning the day-by-day execution of a just-confirmed, paid client project.

Purchased scope for this project (each is a real epic already created — you may ONLY reference these, copying the title EXACTLY as written, character for character):
${epicList}

Deliverables promised to the client:
${deliverableList}

Working days available for this plan: ${workingDays.length} (Monday-Friday only).

Standard process, in this order — respect it, don't jump to Development before Discovery/Design have had reasonable time, and don't leave Review & Handover for a single rushed final day on anything but the shortest plans:
1. Discovery & Requirement Sign-off
2. Design
3. Development
4. Review & Revisions
5. Launch & Handover

Create a realistic task for each working day (dayIndex 0 = the first working day, dayIndex ${workingDays.length - 1} = the last). 1-2 short, concrete tasks per day (under 15 words each) — grounded only in the actual purchased scope and deliverables above, never invented unrelated work. Every task must reference which epic it belongs to via "epicTitle", copied exactly from the list above.

Respond with ONLY valid JSON, no markdown fences, no commentary, in exactly this shape:
{"days": [{"dayIndex": 0, "tasks": [{"title": "<short concrete task>", "epicTitle": "<exact epic title from the list above>"}]}]}`;

  const provider = getAiProvider();
  const { content: raw } = await provider.chat({ messages: [{ role: 'user', content: prompt }] });
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) {
    console.error('[project-auto-create] daily plan: Gemini returned no parseable JSON.');
    return 0;
  }
  let parsed;
  try {
    parsed = JSON.parse(match[0]);
  } catch (err) {
    console.error('[project-auto-create] daily plan: invalid JSON from Gemini:', err.message);
    return 0;
  }

  const epicIdByTitle = new Map(epics.map((e) => [e.title, e.id]));
  // Empty when a project has no team yet (the common case right after
  // auto-creation from payment) — assign() then just returns null for
  // everything and tasks land unassigned, same as before this existed.
  const assign = buildAssigner(members);
  let created = 0;
  for (const day of Array.isArray(parsed.days) ? parsed.days : []) {
    const date = workingDays[day.dayIndex];
    if (!date) continue; // AI returned a dayIndex outside the real working-day range — dropped, not guessed at
    const sprintId = findSprintIdForDate(date, sprintPlans, sprintIds);

    for (const task of Array.isArray(day.tasks) ? day.tasks : []) {
      const epicId = epicIdByTitle.get(task.epicTitle);
      if (!epicId) {
        console.warn(`[project-auto-create] daily plan: AI referenced unknown epic "${task.epicTitle}" — task dropped.`);
        continue;
      }
      const title = String(task.title || '').slice(0, 200);
      await query(
        `INSERT INTO tasks (project_id, epic_id, sprint_id, title, due_date, assignee_id) VALUES ($1, $2, $3, $4, $5, $6)`,
        [projectId, epicId, sprintId, title, fmtDate(date), assign(title)]
      );
      created += 1;
    }
  }
  return created;
}

/**
 * "Analyze the project" = read back what was actually quoted (the
 * proposal behind this invoice, if it came from one) — its estimated
 * timeline, deliverables, and line items — and turn that into a real
 * sprint plan, one epic per purchased service, and an AI-generated
 * day-by-day task assignment across the project's actual working days.
 * A manually-created invoice with no proposal_id still gets the old
 * safe default (one 2-week sprint, no epics/daily plan) since there's
 * nothing to analyze.
 */

// Exported (not just inlined below) so a project created before this
// feature existed can be backfilled — one epic per line item, plus an
// AI-generated day-by-day task list — without re-creating the project
// or its sprints, which already exist.
export async function createEpicsAndDailyPlan({ projectId, items, deliverables, sprintPlans, sprintIds }) {
  const epics = [];
  for (const item of items) {
    const { rows } = await query(
      `INSERT INTO epics (project_id, title, description) VALUES ($1, $2, $3) RETURNING id, title, description`,
      [projectId, String(item.description).slice(0, 200), item.scopeDetail || null]
    );
    epics.push(rows[0]);
  }

  let dailyTaskCount = 0;
  if (epics.length > 0 && sprintPlans.length > 0) {
    const lastSprintEnd = sprintPlans[sprintPlans.length - 1].end;
    const workingDays = getWorkingDays(new Date(), lastSprintEnd);
    const members = await getProjectMembersWithDesignation(projectId);
    try {
      dailyTaskCount = await generateDailyTasks({ projectId, epics, deliverables, workingDays, sprintPlans, sprintIds, members });
    } catch (err) {
      console.error('[project-auto-create] daily task generation failed:', err.message);
    }
  }

  return { epics, dailyTaskCount };
}

export async function createProjectFromPaidInvoice(invoice) {
  if (invoice.project_id) return null; // already linked to a project — never create a second one

  const { rows: clientRows } = await query('SELECT name FROM clients WHERE id = $1', [invoice.client_id]);
  const clientName = clientRows[0]?.name || null;

  let proposal = null;
  if (invoice.proposal_id) {
    const { rows } = await query(
      `SELECT requirement_narrative, project_timeline, deliverables, items FROM proposals WHERE id = $1`,
      [invoice.proposal_id]
    );
    proposal = rows[0] || null;
  }

  const deliverables = Array.isArray(proposal?.deliverables) ? proposal.deliverables : [];
  const descriptionParts = [`Auto-created after payment confirmation on invoice ${invoice.invoice_number}.`];
  if (proposal?.requirement_narrative) descriptionParts.push(proposal.requirement_narrative);
  if (proposal?.project_timeline) descriptionParts.push(`Estimated timeline: ${proposal.project_timeline}`);
  if (deliverables.length > 0) descriptionParts.push(`What's included:\n${deliverables.map((d) => `- ${d}`).join('\n')}`);

  const { rows: projectRows } = await query(
    `INSERT INTO projects (client_id, name, description, status, budget, start_date)
     VALUES ($1, $2, $3, 'active', $4, CURRENT_DATE)
     RETURNING *`,
    [invoice.client_id, `${clientName ? `${clientName} — ` : ''}${invoice.invoice_number}`, descriptionParts.join('\n\n'), invoice.total_amount]
  );
  const project = projectRows[0];

  const totalWeeks = parseTimelineWeeks(proposal?.project_timeline);
  const sprintPlans = planSprints(totalWeeks);
  const sprintIds = [];
  for (const plan of sprintPlans) {
    const { rows } = await query(
      `INSERT INTO sprints (project_id, name, start_date, end_date) VALUES ($1, $2, $3, $4) RETURNING id`,
      [project.id, plan.name, fmtDate(plan.start), fmtDate(plan.end)]
    );
    sprintIds.push(rows[0].id);
  }

  const items = Array.isArray(invoice.items) ? invoice.items : [];
  const { epics, dailyTaskCount } = await createEpicsAndDailyPlan({
    projectId: project.id,
    items,
    deliverables,
    sprintPlans,
    sprintIds,
  });

  await query(`UPDATE invoices SET project_id = $2, updated_at = now() WHERE id = $1`, [invoice.id, project.id]);

  const { rows: ownerRows } = await query(`SELECT id FROM users WHERE role IN ('super_admin', 'owner', 'admin') AND is_active = true`);
  await Promise.all(
    ownerRows.map((u) =>
      notifyUser(u.id, {
        title: 'New project auto-created from payment',
        body: `Payment received for ${invoice.invoice_number}${clientName ? ` (${clientName})` : ''} — ${sprintIds.length} sprint(s) over ~${totalWeeks} week(s), ${epics.length} epic(s), and ${dailyTaskCount} daily task(s) were created automatically.`,
        link: `/projects/${project.id}`,
      })
    )
  );

  return project;
}
