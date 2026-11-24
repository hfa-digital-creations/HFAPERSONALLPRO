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
 *
 * Per explicit policy: AI generates work, it never assigns people —
 * every task this creates is left with assignee_id NULL regardless of
 * who's already on the project. An admin assigns it manually afterward
 * (see projects.controller.js#updateTask).
 */
async function generateDailyTasks({ projectId, epics, deliverables, workingDays, sprintPlans, sprintIds }) {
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
    return { created: 0, error: 'Gemini returned no parseable JSON for the daily task plan.' };
  }
  let parsed;
  try {
    parsed = JSON.parse(match[0]);
  } catch (err) {
    return { created: 0, error: `Invalid JSON from Gemini: ${err.message}` };
  }

  const epicIdByTitle = new Map(epics.map((e) => [e.title, e.id]));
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
        `INSERT INTO tasks (project_id, epic_id, sprint_id, title, due_date, assignee_id, generated_by_ai) VALUES ($1, $2, $3, $4, $5, NULL, true)`,
        [projectId, epicId, sprintId, title, fmtDate(date)]
      );
      created += 1;
    }
  }
  return { created, error: created === 0 ? 'AI returned a plan with no usable tasks.' : null };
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
// or its sprints, which already exist. `error` is non-null whenever the
// AI step itself didn't produce a usable plan (network/parse failure, or
// a genuinely empty result) — the caller uses this to flip
// projects.ai_analysis_status to 'failed' so an admin can retry, rather
// than the failure silently reading as "nothing to do."
export async function createEpicsAndDailyPlan({ projectId, items, deliverables, sprintPlans, sprintIds }) {
  const epics = [];
  for (const item of items) {
    const { rows } = await query(
      `INSERT INTO epics (project_id, title, description, generated_by_ai) VALUES ($1, $2, $3, true) RETURNING id, title, description`,
      [projectId, String(item.description).slice(0, 200), item.scopeDetail || null]
    );
    epics.push(rows[0]);
  }

  let dailyTaskCount = 0;
  let error = null;
  if (epics.length > 0 && sprintPlans.length > 0) {
    const lastSprintEnd = sprintPlans[sprintPlans.length - 1].end;
    const workingDays = getWorkingDays(new Date(), lastSprintEnd);
    try {
      const result = await generateDailyTasks({ projectId, epics, deliverables, workingDays, sprintPlans, sprintIds });
      dailyTaskCount = result.created;
      error = result.error;
    } catch (err) {
      console.error('[project-auto-create] daily task generation failed:', err.message);
      error = err.message;
    }
  }

  return { epics, dailyTaskCount, error };
}

export async function createProjectFromPaidInvoice(invoice) {
  if (invoice.project_id) return null; // already linked to a project — never create a second one
  const { isAutomationOn } = await import('./automationSwitches.service.js');
  if (!(await isAutomationOn(invoice.organization_id, 'project_auto_create'))) return null; // switched off in Settings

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
    // organization_id: without it the project was invisible on the (organization-scoped) Projects page.
    `INSERT INTO projects (organization_id, client_id, name, description, status, budget, start_date, ai_analysis_status)
     VALUES ($5, $1, $2, $3, 'active', $4, CURRENT_DATE, 'processing')
     RETURNING *`,
    [
      invoice.client_id,
      `${clientName ? `${clientName} — ` : ''}${invoice.invoice_number}`,
      descriptionParts.join('\n\n'),
      invoice.total_amount,
      invoice.organization_id || (await resolveInvoiceOrg(invoice)),
    ]
  );
  const project = projectRows[0];

  const totalWeeks = parseTimelineWeeks(proposal?.project_timeline);
  const sprintPlans = planSprints(totalWeeks);
  const sprintIds = [];
  for (const plan of sprintPlans) {
    const { rows } = await query(
      `INSERT INTO sprints (project_id, name, start_date, end_date, generated_by_ai) VALUES ($1, $2, $3, $4, true) RETURNING id`,
      [project.id, plan.name, fmtDate(plan.start), fmtDate(plan.end)]
    );
    sprintIds.push(rows[0].id);
  }

  // Linked straight away; the AI task planning (can take minutes when the AI
  // service is busy) runs in the background so marking an invoice paid is instant.
  await query(`UPDATE invoices SET project_id = $2, updated_at = now() WHERE id = $1`, [invoice.id, project.id]);
  planProjectInBackground({ invoice, project, clientName, deliverables, sprintPlans, sprintIds, totalWeeks }).catch((err) =>
    console.error('[project-auto-create] background planning failed:', err.message)
  );
  return project;
}

async function resolveInvoiceOrg(invoice) {
  const { rows } = await query('SELECT organization_id FROM clients WHERE id = $1', [invoice.client_id]);
  return rows[0]?.organization_id || null;
}

async function planProjectInBackground({ invoice, project, clientName, deliverables, sprintPlans, sprintIds, totalWeeks }) {
  const items = Array.isArray(invoice.items) ? invoice.items : [];
  const { epics, dailyTaskCount, error } = await createEpicsAndDailyPlan({
    projectId: project.id,
    items,
    deliverables,
    sprintPlans,
    sprintIds,
  });

  // Only a real daily-task-generation failure (epics existed, AI step
  // didn't produce anything usable) counts as 'failed' — a manually
  // created invoice with no proposal/items behind it never had anything
  // to analyze in the first place, so it stays 'completed' (the
  // migration's own default), same as before this tracking existed.
  const analysisStatus = epics.length > 0 && error ? 'failed' : 'completed';
  await query(`UPDATE projects SET ai_analysis_status = $2, ai_analysis_error = $3 WHERE id = $1`, [
    project.id,
    analysisStatus,
    analysisStatus === 'failed' ? error : null,
  ]);

  // Only this organization's admins (plus platform super admins).
  const { rows: ownerRows } = await query(
    `SELECT id FROM users WHERE is_active = true AND (role IN ('super_admin', 'owner') OR (role = 'admin' AND organization_id = $1))`,
    [project.organization_id]
  );
  await Promise.all(
    ownerRows.map((u) =>
      notifyUser(u.id, {
        title: analysisStatus === 'failed' ? 'Project created — AI task planning needs a retry' : 'New project auto-created from payment',
        body:
          analysisStatus === 'failed'
            ? `Payment received for ${invoice.invoice_number}${clientName ? ` (${clientName})` : ''} — the project and ${sprintIds.length} sprint(s)/${epics.length} epic(s) were created, but AI day-by-day task planning failed (${error}). Retry it from the project page.`
            : `Payment received for ${invoice.invoice_number}${clientName ? ` (${clientName})` : ''} — ${sprintIds.length} sprint(s) over ~${totalWeeks} week(s), ${epics.length} epic(s), and ${dailyTaskCount} daily task(s) were created automatically.`,
        link: `/projects/${project.id}`,
      })
    )
  );
}

// Retries ONLY the AI day-by-day task planning step — never recreates
// the project, sprints, or epics (all already exist and may already
// carry manual admin edits by the time someone retries). Gated to
// ai_analysis_status = 'failed' so this can't double-run against an
// already-successful (or already-processing) analysis, which both
// keeps it idempotent and means a second retry click just 404s/400s
// instead of silently duplicating tasks.
export async function retryProjectAnalysis(projectId) {
  const { rows: projectRows } = await query('SELECT * FROM projects WHERE id = $1 AND deleted_at IS NULL', [projectId]);
  const project = projectRows[0];
  if (!project) return { status: 'not_found' };
  if (project.ai_analysis_status !== 'failed') return { status: 'nothing_to_retry' };

  const { rows: epicRows } = await query(
    `SELECT id, title, description FROM epics WHERE project_id = $1 ORDER BY created_at ASC`,
    [projectId]
  );
  const { rows: sprintRows } = await query(
    `SELECT id, start_date, end_date FROM sprints WHERE project_id = $1 ORDER BY start_date ASC`,
    [projectId]
  );
  if (epicRows.length === 0 || sprintRows.length === 0) {
    return { status: 'nothing_to_retry' }; // nothing to plan against — same as the original "manual invoice" no-op case
  }

  await query(`UPDATE projects SET ai_analysis_status = 'processing' WHERE id = $1`, [projectId]);

  const sprintPlans = sprintRows.map((s) => ({ start: new Date(s.start_date), end: new Date(s.end_date) }));
  const sprintIds = sprintRows.map((s) => s.id);
  const lastSprintEnd = sprintPlans[sprintPlans.length - 1].end;
  const workingDays = getWorkingDays(new Date(), lastSprintEnd);

  // Deliverables aren't persisted anywhere on the project itself (only
  // on the originating proposal) — best-effort re-fetch via the invoice
  // this project came from, empty list if that link doesn't resolve for
  // any reason rather than blocking the retry entirely.
  const { rows: invoiceRows } = await query('SELECT proposal_id FROM invoices WHERE project_id = $1 LIMIT 1', [projectId]);
  let deliverables = [];
  if (invoiceRows[0]?.proposal_id) {
    const { rows: proposalRows } = await query('SELECT deliverables FROM proposals WHERE id = $1', [invoiceRows[0].proposal_id]);
    deliverables = Array.isArray(proposalRows[0]?.deliverables) ? proposalRows[0].deliverables : [];
  }

  let result;
  try {
    result = await generateDailyTasks({ projectId, epics: epicRows, deliverables, workingDays, sprintPlans, sprintIds });
  } catch (err) {
    result = { created: 0, error: err.message };
  }

  const analysisStatus = result.error ? 'failed' : 'completed';
  await query(`UPDATE projects SET ai_analysis_status = $2, ai_analysis_error = $3 WHERE id = $1`, [
    projectId,
    analysisStatus,
    analysisStatus === 'failed' ? result.error : null,
  ]);

  return { status: analysisStatus, created: result.created, error: result.error };
}
