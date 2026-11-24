import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { getEffectiveOrganizationId } from '../services/permissions.service.js';
import {
  TRIGGER_EVENTS,
  STEP_TYPES,
  CONDITION_OPS,
  startRun,
  buildSampleContext,
  addBusinessSnapshot,
  buildContext,
} from '../services/workflowEngine.service.js';
import { WORKFLOW_TEMPLATES } from '../services/workflowTemplates.js';

function requireOrg(req) {
  const organizationId = getEffectiveOrganizationId(req);
  if (!organizationId) throw new ApiError(400, 'Pick an organization first (View as Organization).');
  return organizationId;
}

const conditionSchema = z.object({
  field: z.string().min(1).max(100),
  op: z.enum(CONDITION_OPS),
  value: z.union([z.string(), z.number()]).optional().transform((v) => (v == null ? '' : String(v))),
});

const stepSchema = z.object({
  type: z.enum(Object.keys(STEP_TYPES)),
  config: z.record(z.any()).default({}),
  continueOnError: z.boolean().optional(),
});

const workflowSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().max(2000).optional().nullable(),
    trigger_type: z.enum(['event', 'schedule', 'manual']),
    trigger_event: z.string().optional().nullable(),
    schedule: z
      .object({
        frequency: z.enum(['hourly', 'daily', 'weekly']),
        time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        weekday: z.coerce.number().min(0).max(6).optional(),
      })
      .optional()
      .nullable(),
    conditions: z.array(conditionSchema).max(20).default([]),
    steps: z.array(stepSchema).min(1, 'Add at least one step').max(30),
    is_active: z.boolean().optional(),
  })
  .superRefine((w, ctx) => {
    if (w.trigger_type === 'event' && !TRIGGER_EVENTS[w.trigger_event]) ctx.addIssue({ code: 'custom', message: 'Choose a trigger event' });
    if (w.trigger_type === 'schedule' && !w.schedule) ctx.addIssue({ code: 'custom', message: 'Set a schedule' });
  });

async function getOwned(req, id) {
  const orgId = requireOrg(req);
  const { rows } = await query('SELECT * FROM workflows WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL', [id, orgId]);
  if (!rows[0]) throw new ApiError(404, 'Not found');
  return rows[0];
}

export const getCatalog = asyncHandler(async (req, res) => {
  res.json({ triggers: TRIGGER_EVENTS, steps: STEP_TYPES, operators: CONDITION_OPS, templates: WORKFLOW_TEMPLATES });
});

export const listWorkflows = asyncHandler(async (req, res) => {
  const orgId = requireOrg(req);
  const { rows } = await query(
    `SELECT w.*, (SELECT status FROM workflow_runs r WHERE r.workflow_id = w.id AND NOT r.is_test ORDER BY started_at DESC LIMIT 1) AS last_status,
            (SELECT count(*)::int FROM workflow_runs r WHERE r.workflow_id = w.id AND r.status = 'waiting') AS waiting_count
     FROM workflows w WHERE w.organization_id = $1 AND w.deleted_at IS NULL ORDER BY w.created_at DESC`,
    [orgId]
  );
  res.json({ workflows: rows });
});

export const createWorkflow = asyncHandler(async (req, res) => {
  const orgId = requireOrg(req);
  const w = workflowSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO workflows (organization_id, name, description, trigger_type, trigger_event, schedule, conditions, steps, is_active, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [
      orgId,
      w.name,
      w.description || null,
      w.trigger_type,
      w.trigger_type === 'event' ? w.trigger_event : null,
      w.trigger_type === 'schedule' ? JSON.stringify(w.schedule) : null,
      JSON.stringify(w.conditions),
      JSON.stringify(w.steps),
      w.is_active ?? true,
      req.user.id,
    ]
  );
  res.status(201).json({ workflow: rows[0] });
});

export const updateWorkflow = asyncHandler(async (req, res) => {
  const existing = await getOwned(req, req.params.id);
  // Toggling on/off sends only is_active.
  if (Object.keys(req.body).length === 1 && typeof req.body.is_active === 'boolean') {
    const { rows } = await query('UPDATE workflows SET is_active = $2, updated_at = now() WHERE id = $1 RETURNING *', [existing.id, req.body.is_active]);
    return res.json({ workflow: rows[0] });
  }
  const w = workflowSchema.parse(req.body);
  const { rows } = await query(
    `UPDATE workflows SET name = $2, description = $3, trigger_type = $4, trigger_event = $5, schedule = $6, conditions = $7, steps = $8,
       is_active = COALESCE($9, is_active), updated_at = now() WHERE id = $1 RETURNING *`,
    [
      existing.id,
      w.name,
      w.description || null,
      w.trigger_type,
      w.trigger_type === 'event' ? w.trigger_event : null,
      w.trigger_type === 'schedule' ? JSON.stringify(w.schedule) : null,
      JSON.stringify(w.conditions),
      JSON.stringify(w.steps),
      w.is_active ?? null,
    ]
  );
  res.json({ workflow: rows[0] });
});

export const deleteWorkflow = asyncHandler(async (req, res) => {
  const existing = await getOwned(req, req.params.id);
  await query('UPDATE workflows SET deleted_at = now(), is_active = false WHERE id = $1', [existing.id]);
  await query(`UPDATE workflow_runs SET status = 'skipped', finished_at = now() WHERE workflow_id = $1 AND status = 'waiting'`, [existing.id]);
  res.status(204).end();
});

/**
 * Dry run against the org's latest real record (or the unsaved draft in
 * the body): shows exactly what each step would do, sends nothing.
 */
export const testWorkflow = asyncHandler(async (req, res) => {
  const orgId = requireOrg(req);
  let workflow;
  if (req.params.id === 'draft') {
    const w = workflowSchema.parse(req.body);
    // A draft has no row yet; test runs need one for the run log, so use a temporary hidden workflow.
    const { rows } = await query(
      `INSERT INTO workflows (organization_id, name, trigger_type, trigger_event, schedule, conditions, steps, is_active, created_by, deleted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, false, $8, now()) RETURNING *`,
      [orgId, w.name, w.trigger_type, w.trigger_event || null, w.schedule ? JSON.stringify(w.schedule) : null, JSON.stringify(w.conditions), JSON.stringify(w.steps), req.user.id]
    );
    workflow = rows[0];
  } else {
    workflow = await getOwned(req, req.params.id);
  }
  const ctx = await buildSampleContext(workflow);
  const run = await startRun(workflow, ctx, { test: true });
  res.json({ run: { status: run.status, log: run.log, error: run.error }, sample: { event: ctx.event, client: ctx.client?.name || null } });
});

/** "Run now" for manual (and any) workflows — real, not a test. */
export const runWorkflowNow = asyncHandler(async (req, res) => {
  const workflow = await getOwned(req, req.params.id);
  const data = { organizationId: workflow.organization_id, ...(req.body?.clientId ? { clientId: req.body.clientId } : {}) };
  const ctx = await buildContext(workflow.trigger_type === 'event' ? workflow.trigger_event : 'manual', data);
  if (ctx.client && ctx.client.organization_id !== workflow.organization_id) throw new ApiError(404, 'Client not found');
  await addBusinessSnapshot(ctx, workflow.organization_id);
  const run = await startRun(workflow, ctx);
  res.json({ run: { id: run.id, status: run.status, log: run.log, error: run.error } });
});

export const listRuns = asyncHandler(async (req, res) => {
  const orgId = requireOrg(req);
  const params = [orgId];
  let where = 'r.organization_id = $1 AND NOT r.is_test';
  if (req.query.workflowId) {
    params.push(req.query.workflowId);
    where += ` AND r.workflow_id = $2`;
  }
  const { rows } = await query(
    `SELECT r.id, r.workflow_id, r.status, r.log, r.error, r.current_step, r.resume_at, r.started_at, r.finished_at,
            w.name AS workflow_name, r.context->'client'->>'name' AS client_name
     FROM workflow_runs r JOIN workflows w ON w.id = r.workflow_id
     WHERE ${where} ORDER BY r.started_at DESC LIMIT 100`,
    params
  );
  res.json({ runs: rows });
});

export const cancelRun = asyncHandler(async (req, res) => {
  const orgId = requireOrg(req);
  const { rows } = await query(
    `UPDATE workflow_runs SET status = 'skipped', finished_at = now(),
       log = log || jsonb_build_array(jsonb_build_object('label', 'Cancelled', 'status', 'stopped', 'message', 'Cancelled by a user', 'at', now()))
     WHERE id = $1 AND organization_id = $2 AND status = 'waiting' RETURNING id`,
    [req.params.runId, orgId]
  );
  if (!rows[0]) throw new ApiError(404, 'No waiting run to cancel');
  res.json({ ok: true });
});

/** Plain-language (Tamil or English) description -> a draft workflow for the builder to review. Never saved automatically. */
export const draftWithAi = asyncHandler(async (req, res) => {
  requireOrg(req);
  const { description } = z.object({ description: z.string().trim().min(5).max(2000) }).parse(req.body);
  res.json({ draft: await draftWorkflow(description) });
});

/** Shared by the builder, the AI Automation agent and voice: plain words → a validated workflow draft. */
export async function draftWorkflow(description) {
  const { getAiProvider } = await import('../ai-engine/index.js');
  const prompt = `You design business automation workflows for a digital agency's CRM. Convert the user's request (may be Tamil, Tanglish or English) into ONE workflow JSON.

TRIGGER EVENTS (trigger_type "event", trigger_event = key) and their {{variables}}:
${Object.entries(TRIGGER_EVENTS).map(([k, v]) => `- ${k}: ${v.label}. Vars: ${v.vars.join(', ')}`).join('\n')}
Or trigger_type "schedule" with schedule {"frequency":"daily"|"weekly"|"hourly","time":"HH:MM" (IST),"weekday":0-6 (0=Sunday, weekly only)} — schedule runs can use {{business.snapshot}} (clients, deals, unpaid invoices, open tasks).
Or trigger_type "manual".

STEP TYPES (each step = {"type": ..., "config": {...}}):
- send_whatsapp: {"to":"client"|"phone","phone":"only if to=phone","message":"..."}
- notify: {"recipients":"admins"|"client_owner"|"assignee"|"creator","title":"...","body":"...","link":"/crm"}
- send_email: {"to":"client" or an email/variable,"subject":"...","body":"..."}
- create_task: {"title":"...","description":"...","priority":"low|medium|high|urgent","dueInDays":2}  (needs a project/task trigger)
- update_client: {"status":"lead|active|paused|churned","addTag":"..."}
- add_note: {"content":"..."}
- ai_generate: {"prompt":"..."}  -> its text is {{last.output}} (or {{steps.N.output}}, N = 1-based step number) in later steps
- delay: {"amount":3,"unit":"minutes|hours|days"}
- filter: {"conditions":[...]} stops the run if not met (use after a delay to re-check, e.g. invoice.status not_equals paid)
- webhook: {"url":"https://..."}
- send_call_link: {"objective":"...","message":"... {{call.link}} ..."} sends the AI sales caller link on WhatsApp
CONDITIONS: [{"field":"client.status","op":"${CONDITION_OPS.join('|')}","value":"..."}]. Other useful fields: client.source, client.city, client.status, invoice.status, invoice.total_amount, deal.value, task.priority, event.outcome.

Rules: client-facing messages in the language the user asked for (default warm colloquial Tamil with English business words). Never invent discounts or prices. Keep it as simple as the request allows.
Return ONLY JSON: {"name","description","trigger_type","trigger_event","schedule","conditions","steps"}.

REQUEST: ${description}`;
  const { content } = await getAiProvider().chat({ messages: [{ role: 'user', content: prompt }] });
  let parsed;
  try {
    parsed = JSON.parse(content.match(/\{[\s\S]*\}/)?.[0] || '');
  } catch {
    throw new ApiError(422, "Couldn't turn that into a workflow — try describing the trigger and what should happen.");
  }
  const result = workflowSchema.safeParse({ conditions: [], ...parsed, trigger_event: parsed.trigger_event || null, schedule: parsed.schedule || null });
  if (!result.success) {
    throw new ApiError(422, `The AI draft wasn't valid (${result.error.issues[0]?.message}). Try rephrasing.`);
  }
  return result.data;
}

/** Saves a workflow (used by the AI Automation agent and Approvals). */
export async function saveWorkflow(orgId, w, userId, isActive = true) {
  const { rows } = await query(
    `INSERT INTO workflows (organization_id, name, description, trigger_type, trigger_event, schedule, conditions, steps, is_active, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [orgId, w.name, w.description || null, w.trigger_type, w.trigger_type === 'event' ? w.trigger_event : null, w.trigger_type === 'schedule' ? JSON.stringify(w.schedule) : null, JSON.stringify(w.conditions || []), JSON.stringify(w.steps), isActive, userId]
  );
  return rows[0];
}
