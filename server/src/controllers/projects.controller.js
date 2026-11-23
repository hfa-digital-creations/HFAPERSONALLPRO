import { z } from 'zod';
import { query } from '../config/db.js';
import { uploadBuffer, streamObjectToResponse } from '../services/storage.service.js';
import {
  runTaskCreatedAutomations,
  runStatusChangedAutomations,
  runPriorityChangedAutomations,
} from '../services/automation.service.js';
import { fireAutomationEvent } from '../services/automationEvents.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';
import { isSuperAdmin, assertResourceOrgAccess, orgScopeSql, getEffectiveOrganizationId } from '../services/permissions.service.js';
import { retryProjectAnalysis } from '../services/projectAutoCreate.service.js';

// Never trust an organizationId from the request body for a non-super-admin
// — always derive it from the authenticated user's own organization.
function resolveCreateOrgId(req) {
  if (isSuperAdmin(req.user.role)) {
    // "View as Organization" mode takes priority over an explicit body
    // field — see clients.controller.js's identical helper.
    const orgId = getEffectiveOrganizationId(req) || req.body.organizationId;
    if (!orgId) throw new ApiError(400, 'organizationId is required (super admin has no default organization)');
    return orgId;
  }
  if (!req.user.organizationId) {
    throw new ApiError(403, 'Your account is not assigned to an organization yet — ask a super admin to assign one.');
  }
  return req.user.organizationId;
}

async function assertProjectOrgAccess(req, idParam = 'id') {
  const { rows } = await query('SELECT organization_id FROM projects WHERE id = $1 AND deleted_at IS NULL', [req.params[idParam]]);
  if (!rows[0]) throw new ApiError(404, 'Project not found');
  assertResourceOrgAccess(req, rows[0].organization_id);
  return rows[0].organization_id;
}

async function assertTaskOrgAccess(req, idParam = 'id') {
  const { rows } = await query('SELECT organization_id, project_id FROM tasks WHERE id = $1 AND deleted_at IS NULL', [req.params[idParam]]);
  if (!rows[0]) throw new ApiError(404, 'Task not found');
  assertResourceOrgAccess(req, rows[0].organization_id);
  return rows[0];
}

const projectSchema = z.object({
  clientId: z.string().uuid().optional().nullable(),
  name: z.string().min(1).max(200),
  description: z.string().optional(),
  status: z.enum(['planning', 'active', 'on_hold', 'completed', 'cancelled']).optional(),
  budget: z.number().optional(),
  startDate: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  hourlyRate: z.number().positive().optional().nullable(),
});

export const listProjects = asyncHandler(async (req, res) => {
  const scope = orgScopeSql(req, 1, 'p.organization_id');
  const { rows } = await query(
    `SELECT p.*, c.name AS client_name,
       (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL) AS task_count,
       (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'done' AND t.deleted_at IS NULL) AS done_task_count
     FROM projects p
     LEFT JOIN clients c ON c.id = p.client_id
     WHERE p.deleted_at IS NULL ${scope.clause}
     ORDER BY p.created_at DESC`,
    scope.params
  );
  res.json({ projects: rows });
});

export const getProject = asyncHandler(async (req, res) => {
  await assertProjectOrgAccess(req);
  const { rows } = await query(
    `SELECT p.*, c.name AS client_name FROM projects p
     LEFT JOIN clients c ON c.id = p.client_id
     WHERE p.id = $1 AND p.deleted_at IS NULL`,
    [req.params.id]
  );
  if (!rows[0]) throw new ApiError(404, 'Project not found');
  res.json({ project: rows[0] });
});

export const createProject = asyncHandler(async (req, res) => {
  const body = projectSchema.parse(req.body);
  const organizationId = resolveCreateOrgId(req);
  const { rows } = await query(
    `INSERT INTO projects (client_id, name, description, status, budget, start_date, due_date, hourly_rate, organization_id)
     VALUES ($1, $2, $3, COALESCE($4, 'planning'), $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      body.clientId || null,
      body.name,
      body.description || null,
      body.status || null,
      body.budget || null,
      body.startDate || null,
      body.dueDate || null,
      body.hourlyRate || null,
      organizationId,
    ]
  );
  res.status(201).json({ project: rows[0] });
});

export const updateProject = asyncHandler(async (req, res) => {
  await assertProjectOrgAccess(req);
  const body = projectSchema.partial().parse(req.body);
  const columnMap = {
    clientId: 'client_id',
    name: 'name',
    description: 'description',
    status: 'status',
    budget: 'budget',
    startDate: 'start_date',
    dueDate: 'due_date',
    hourlyRate: 'hourly_rate',
  };
  const fields = Object.keys(body);
  if (fields.length === 0) throw new ApiError(400, 'No fields to update');

  // No before/after diff existed here at all before this — unlike tasks/
  // employees, updateProject was a plain UPDATE with no way to tell
  // whether a status write actually changed anything, needed to fire
  // project.completed exactly once per real transition rather than on
  // every save that happens to include status: 'completed' again.
  const previousStatus = fields.includes('status')
    ? (await query('SELECT status FROM projects WHERE id = $1', [req.params.id])).rows[0]?.status
    : null;

  const setClause = fields.map((f, i) => `${columnMap[f]} = $${i + 2}`).join(', ');
  const values = fields.map((f) => body[f]);

  const { rows } = await query(
    `UPDATE projects SET ${setClause}, updated_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id, ...values]
  );
  if (!rows[0]) throw new ApiError(404, 'Project not found');
  const project = rows[0];

  if (fields.includes('status') && previousStatus !== 'completed' && project.status === 'completed') {
    fireAutomationEvent('project.completed', {
      projectId: project.id,
      name: project.name,
      clientId: project.client_id,
    }).catch((err) => console.error('[automation-events] project.completed failed:', err.message));
  }

  res.json({ project });
});

export const deleteProject = asyncHandler(async (req, res) => {
  await assertProjectOrgAccess(req);
  const deleted = await softDelete('project', req.params.id);
  if (!deleted) throw new ApiError(404, 'Project not found');
  res.status(204).send();
});

// Retries ONLY the AI day-by-day task planning step for a project whose
// ai_analysis_status is 'failed' — never recreates the project, sprints,
// or epics. See retryProjectAnalysis's own comment for the exact
// idempotency guarantee.
export const retryAnalysisHandler = asyncHandler(async (req, res) => {
  await assertProjectOrgAccess(req);
  const result = await retryProjectAnalysis(req.params.id);
  if (result.status === 'not_found') throw new ApiError(404, 'Project not found');
  if (result.status === 'nothing_to_retry') {
    throw new ApiError(400, 'This project has no failed AI analysis to retry.');
  }
  res.json(result);
});

const taskSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  status: z.enum(['todo', 'in_progress', 'review', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  assigneeId: z.string().uuid().optional().nullable(),
  parentTaskId: z.string().uuid().optional().nullable(),
  startDate: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  timeEstimateMinutes: z.number().int().positive().optional().nullable(),
  epicId: z.string().uuid().optional().nullable(),
  sprintId: z.string().uuid().optional().nullable(),
  storyPoints: z.number().int().nonnegative().optional().nullable(),
});

// ?assigned=unassigned|assigned filters the list — used by the project's
// task board/list views to power an "Unassigned" toggle (spec: admin
// must be able to identify work that hasn't been assigned yet).
export const listTasks = asyncHandler(async (req, res) => {
  await assertProjectOrgAccess(req, 'projectId');
  const { assigned } = z.object({ assigned: z.enum(['assigned', 'unassigned']).optional() }).parse(req.query);
  const assignedClause = assigned === 'unassigned' ? 'AND t.assignee_id IS NULL' : assigned === 'assigned' ? 'AND t.assignee_id IS NOT NULL' : '';
  const { rows } = await query(
    `SELECT t.*, u.name AS assignee_name,
       (SELECT COUNT(*)::int FROM tasks st WHERE st.parent_task_id = t.id AND st.deleted_at IS NULL) AS subtask_count,
       (SELECT COUNT(*)::int FROM tasks st WHERE st.parent_task_id = t.id AND st.status = 'done' AND st.deleted_at IS NULL) AS subtask_done_count
     FROM tasks t
     LEFT JOIN users u ON u.id = t.assignee_id
     WHERE t.project_id = $1 AND t.parent_task_id IS NULL AND t.deleted_at IS NULL ${assignedClause}
     ORDER BY t.created_at DESC`,
    [req.params.projectId]
  );
  res.json({ tasks: rows });
});

// Org-wide (not scoped to one project) — backs the admin's "Unassigned
// Tasks" dashboard widget so unassigned work across every project is
// visible in one place, not just per-project. Excludes 'done' tasks —
// nothing to assign on work that's already finished. Employees never
// reach this: routed behind requirePermission('tasks', 'view') same as
// listTasks, but this endpoint is additionally admin/super_admin-only at
// the route level since unassigned work isn't part of any employee's
// own dashboard (spec: unassigned tasks stay visible only to admins).
export const listUnassignedTasks = asyncHandler(async (req, res) => {
  const scope = orgScopeSql(req, 1, 't.organization_id');
  const { rows } = await query(
    `SELECT t.id, t.title, t.priority, t.status, t.due_date, t.project_id, p.name AS project_name, t.sprint_id, s.name AS sprint_name
     FROM tasks t
     JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL
     LEFT JOIN sprints s ON s.id = t.sprint_id
     WHERE t.assignee_id IS NULL AND t.status != 'done' AND t.parent_task_id IS NULL AND t.deleted_at IS NULL ${scope.clause}
     ORDER BY t.due_date ASC NULLS LAST, t.created_at DESC`,
    scope.params
  );
  res.json({ tasks: rows });
});

export const createTask = asyncHandler(async (req, res) => {
  const organizationId = await assertProjectOrgAccess(req, 'projectId');
  const body = taskSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO tasks (project_id, title, description, status, priority, assignee_id, parent_task_id, start_date, due_date, time_estimate_minutes, epic_id, sprint_id, story_points, organization_id)
     VALUES ($1, $2, $3, COALESCE($4, 'todo'), COALESCE($5, 'medium'), $6, $7, $8, $9, $10, $11, $12, $13, $14)
     RETURNING *`,
    [
      req.params.projectId,
      body.title,
      body.description || null,
      body.status || null,
      body.priority || null,
      body.assigneeId || null,
      body.parentTaskId || null,
      body.startDate || null,
      body.dueDate || null,
      body.timeEstimateMinutes || null,
      body.epicId || null,
      body.sprintId || null,
      body.storyPoints ?? null,
      organizationId,
    ]
  );
  const task = rows[0];

  query('INSERT INTO task_status_history (task_id, from_status, to_status) VALUES ($1, NULL, $2)', [
    task.id,
    task.status,
  ]).catch((err) => console.error('[status-history] failed to log initial status:', err.message));

  runTaskCreatedAutomations(task).catch((err) => console.error('[automation] task_created failed:', err.message));
  fireAutomationEvent('task.created', {
    taskId: task.id,
    projectId: task.project_id,
    title: task.title,
    assigneeId: task.assignee_id,
  }).catch((err) => console.error('[automation-events] task.created failed:', err.message));

  res.status(201).json({ task });
});

export const updateTask = asyncHandler(async (req, res) => {
  await assertTaskOrgAccess(req);
  const body = taskSchema.partial().parse(req.body);
  const columnMap = {
    title: 'title',
    description: 'description',
    status: 'status',
    priority: 'priority',
    assigneeId: 'assignee_id',
    parentTaskId: 'parent_task_id',
    startDate: 'start_date',
    dueDate: 'due_date',
    timeEstimateMinutes: 'time_estimate_minutes',
    epicId: 'epic_id',
    sprintId: 'sprint_id',
    storyPoints: 'story_points',
  };
  const fields = Object.keys(body);
  if (fields.length === 0) throw new ApiError(400, 'No fields to update');

  const { rows: beforeRows } = await query('SELECT status, priority FROM tasks WHERE id = $1', [req.params.id]);
  if (!beforeRows[0]) throw new ApiError(404, 'Task not found');
  const before = beforeRows[0];

  const setClause = fields.map((f, i) => `${columnMap[f]} = $${i + 2}`).join(', ');
  const values = fields.map((f) => body[f]);

  // This endpoint is exclusively the human-editable path — AI-generated
  // tasks are INSERTed directly by projectAutoCreate.service.js, never
  // routed through here — so any PATCH reaching this point is by
  // definition a manual admin edit. Stamped so a future AI retry
  // (retryProjectAnalysis) can be extended to skip rows an admin has
  // already touched, matching the spec's "manual changes take priority."
  const { rows } = await query(
    `UPDATE tasks SET ${setClause}, updated_at = now(), manually_modified_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id, ...values]
  );
  const task = rows[0];

  if ('status' in body && task.status !== before.status) {
    query('INSERT INTO task_status_history (task_id, from_status, to_status) VALUES ($1, $2, $3)', [
      task.id,
      before.status,
      task.status,
    ]).catch((err) => console.error('[status-history] failed to log transition:', err.message));
    runStatusChangedAutomations(task, before.status).catch((err) => console.error('[automation] status_changed failed:', err.message));
    if (task.status === 'done') {
      fireAutomationEvent('task.completed', {
        taskId: task.id,
        projectId: task.project_id,
        title: task.title,
        assigneeId: task.assignee_id,
      }).catch((err) => console.error('[automation-events] task.completed failed:', err.message));
    }
  }
  if ('priority' in body) {
    runPriorityChangedAutomations(task, before.priority).catch((err) => console.error('[automation] priority_changed failed:', err.message));
  }

  res.json({ task });
});

export const getTaskDetail = asyncHandler(async (req, res) => {
  await assertTaskOrgAccess(req);
  const { rows: taskRows } = await query(
    `SELECT t.*, u.name AS assignee_name, p.name AS project_name
     FROM tasks t
     LEFT JOIN users u ON u.id = t.assignee_id
     LEFT JOIN projects p ON p.id = t.project_id
     WHERE t.id = $1 AND t.deleted_at IS NULL`,
    [req.params.id]
  );
  const task = taskRows[0];
  if (!task) throw new ApiError(404, 'Task not found');

  const [subtasks, checklists, checklistItems, comments, attachments, blockedBy, blocking] = await Promise.all([
    query(
      `SELECT t.*, u.name AS assignee_name FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.parent_task_id = $1 AND t.deleted_at IS NULL ORDER BY t.created_at ASC`,
      [req.params.id]
    ),
    query('SELECT * FROM checklists WHERE task_id = $1 ORDER BY sort_order ASC, created_at ASC', [req.params.id]),
    query(
      `SELECT ci.* FROM checklist_items ci
       JOIN checklists c ON c.id = ci.checklist_id
       WHERE c.task_id = $1 ORDER BY ci.sort_order ASC, ci.created_at ASC`,
      [req.params.id]
    ),
    query(
      `SELECT tc.*, u.name AS author_name FROM task_comments tc
       LEFT JOIN users u ON u.id = tc.author_id
       WHERE tc.task_id = $1 ORDER BY tc.created_at ASC`,
      [req.params.id]
    ),
    query('SELECT * FROM task_attachments WHERE task_id = $1 ORDER BY created_at DESC', [req.params.id]),
    query(
      `SELECT td.id, t.id AS task_id, t.title, t.status FROM task_dependencies td
       JOIN tasks t ON t.id = td.depends_on_task_id
       WHERE td.task_id = $1`,
      [req.params.id]
    ),
    query(
      `SELECT td.id, t.id AS task_id, t.title, t.status FROM task_dependencies td
       JOIN tasks t ON t.id = td.task_id
       WHERE td.depends_on_task_id = $1`,
      [req.params.id]
    ),
  ]);

  res.json({
    task,
    subtasks: subtasks.rows,
    checklists: checklists.rows.map((c) => ({
      ...c,
      items: checklistItems.rows.filter((i) => i.checklist_id === c.id),
    })),
    comments: comments.rows,
    attachments: attachments.rows,
    blockedBy: blockedBy.rows,
    blocking: blocking.rows,
  });
});

/**
 * Shared by the REST delete endpoint and the AI tool registry's
 * `delete_task` tool — both need the same cascade-aware delete + MinIO
 * attachment cleanup.
 */
export async function deleteTaskRecord(taskId) {
  // Soft delete only — subtasks aren't cascade-soft-deleted (no FK fires
  // on an UPDATE), but they're only ever reached through this task's own
  // detail view, which disappears from the task list the moment this
  // row's deleted_at is set. Attachment files stay in MinIO until a
  // PERMANENT delete (trash.service.js's 'task' entry), so restoring
  // this task from Trash brings its attachments back too.
  const deleted = await softDelete('task', taskId);
  if (!deleted) throw new ApiError(404, 'Task not found');
}

export const deleteTask = asyncHandler(async (req, res) => {
  await assertTaskOrgAccess(req);
  await deleteTaskRecord(req.params.id);
  res.status(204).send();
});

export const createChecklist = asyncHandler(async (req, res) => {
  const { title } = z.object({ title: z.string().min(1).max(200) }).parse(req.body);
  const { rows } = await query(
    `INSERT INTO checklists (task_id, title) VALUES ($1, $2) RETURNING *`,
    [req.params.id, title]
  );
  res.status(201).json({ checklist: { ...rows[0], items: [] } });
});

export const addChecklistItem = asyncHandler(async (req, res) => {
  const { text } = z.object({ text: z.string().min(1).max(500) }).parse(req.body);
  const { rows } = await query(
    `INSERT INTO checklist_items (checklist_id, text) VALUES ($1, $2) RETURNING *`,
    [req.params.checklistId, text]
  );
  res.status(201).json({ item: rows[0] });
});

export const toggleChecklistItem = asyncHandler(async (req, res) => {
  const { isDone } = z.object({ isDone: z.boolean() }).parse(req.body);
  const { rows } = await query(
    `UPDATE checklist_items SET is_done = $2 WHERE id = $1 RETURNING *`,
    [req.params.itemId, isDone]
  );
  if (!rows[0]) throw new ApiError(404, 'Checklist item not found');
  res.json({ item: rows[0] });
});

export const addTaskComment = asyncHandler(async (req, res) => {
  const { body } = z.object({ body: z.string().min(1) }).parse(req.body);
  const { rows } = await query(
    `INSERT INTO task_comments (task_id, author_id, body) VALUES ($1, $2, $3) RETURNING *`,
    [req.params.id, req.user.id, body]
  );
  const { rows: withAuthor } = await query(
    `SELECT tc.*, u.name AS author_name FROM task_comments tc LEFT JOIN users u ON u.id = tc.author_id WHERE tc.id = $1`,
    [rows[0].id]
  );
  res.status(201).json({ comment: withAuthor[0] });
});

export const uploadTaskAttachment = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No file uploaded');

  const objectKey = `tasks/${req.params.id}/${Date.now()}-${req.file.originalname}`;
  await uploadBuffer(objectKey, req.file.buffer, req.file.mimetype);

  const { rows } = await query(
    `INSERT INTO task_attachments (task_id, file_name, object_key, mime_type, file_size, uploaded_by)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [req.params.id, req.file.originalname, objectKey, req.file.mimetype, req.file.size, req.user.id]
  );
  res.status(201).json({ attachment: rows[0] });
});

export const downloadTaskAttachment = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM task_attachments WHERE id = $1', [req.params.attachmentId]);
  const attachment = rows[0];
  if (!attachment) throw new ApiError(404, 'Attachment not found');

  await streamObjectToResponse(attachment.object_key, res, {
    filename: attachment.file_name,
    contentType: attachment.mime_type || 'application/octet-stream',
  });
});

export const addTaskDependency = asyncHandler(async (req, res) => {
  const { dependsOnTaskId } = z.object({ dependsOnTaskId: z.string().uuid() }).parse(req.body);
  if (dependsOnTaskId === req.params.id) throw new ApiError(400, 'A task cannot depend on itself');

  const { rows } = await query(
    `INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES ($1, $2)
     ON CONFLICT (task_id, depends_on_task_id) DO NOTHING RETURNING *`,
    [req.params.id, dependsOnTaskId]
  );
  res.status(201).json({ dependency: rows[0] || null });
});

export const removeTaskDependency = asyncHandler(async (req, res) => {
  const { rowCount } = await query('DELETE FROM task_dependencies WHERE id = $1', [req.params.dependencyId]);
  if (!rowCount) throw new ApiError(404, 'Dependency not found');
  res.status(204).send();
});

export const listAutomationRules = asyncHandler(async (req, res) => {
  await assertProjectOrgAccess(req, 'projectId');
  const { rows } = await query(
    `SELECT * FROM automation_rules WHERE (project_id = $1 OR project_id IS NULL) AND deleted_at IS NULL ORDER BY created_at DESC`,
    [req.params.projectId]
  );
  res.json({ rules: rows });
});

const automationRuleSchema = z.object({
  name: z.string().min(1).max(200),
  triggerType: z.enum(['task_created', 'status_changed', 'priority_changed']),
  triggerValue: z.string().optional().nullable(),
  actionType: z.enum(['notify_assignee', 'set_priority', 'set_status', 'add_checklist_item']),
  actionValue: z.string().optional().nullable(),
});

export const createAutomationRule = asyncHandler(async (req, res) => {
  await assertProjectOrgAccess(req, 'projectId');
  const body = automationRuleSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO automation_rules (project_id, name, trigger_type, trigger_value, action_type, action_value, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [
      req.params.projectId,
      body.name,
      body.triggerType,
      body.triggerValue || null,
      body.actionType,
      body.actionValue || null,
      req.user.id,
    ]
  );
  res.status(201).json({ rule: rows[0] });
});

export const toggleAutomationRule = asyncHandler(async (req, res) => {
  const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
  const { rows } = await query('UPDATE automation_rules SET is_active = $2 WHERE id = $1 RETURNING *', [
    req.params.ruleId,
    isActive,
  ]);
  if (!rows[0]) throw new ApiError(404, 'Rule not found');
  res.json({ rule: rows[0] });
});

export const deleteAutomationRule = asyncHandler(async (req, res) => {
  const deleted = await softDelete('automation_rule', req.params.ruleId);
  if (!deleted) throw new ApiError(404, 'Rule not found');
  res.status(204).send();
});

export const listAutomationRuns = asyncHandler(async (req, res) => {
  await assertProjectOrgAccess(req, 'projectId');
  // Scoped by the triggering task's actual project, not the rule's
  // project_id — a global (project_id IS NULL) rule that fired for a task
  // in a different project shouldn't show up in this project's run log.
  const { rows } = await query(
    `SELECT ar.*, r.name AS rule_name, t.title AS task_title
     FROM automation_runs ar
     JOIN automation_rules r ON r.id = ar.rule_id
     JOIN tasks t ON t.id = ar.task_id
     WHERE t.project_id = $1
     ORDER BY ar.ran_at DESC LIMIT 30`,
    [req.params.projectId]
  );
  res.json({ runs: rows });
});

export const getProjectTimeline = asyncHandler(async (req, res) => {
  await assertProjectOrgAccess(req, 'projectId');
  const [tasks, dependencies] = await Promise.all([
    query(
      `SELECT t.id, t.title, t.status, t.priority, t.start_date, t.due_date, u.name AS assignee_name
       FROM tasks t
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.project_id = $1 AND t.parent_task_id IS NULL
       ORDER BY t.start_date ASC NULLS LAST, t.due_date ASC NULLS LAST`,
      [req.params.projectId]
    ),
    query(
      `SELECT td.task_id, td.depends_on_task_id
       FROM task_dependencies td
       JOIN tasks t ON t.id = td.task_id
       WHERE t.project_id = $1`,
      [req.params.projectId]
    ),
  ]);

  res.json({ tasks: tasks.rows, dependencies: dependencies.rows });
});
