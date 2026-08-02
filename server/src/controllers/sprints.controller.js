import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';

export const listEpics = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT e.*,
       COUNT(t.id)::int AS task_count,
       COUNT(t.id) FILTER (WHERE t.status = 'done')::int AS done_task_count
     FROM epics e
     LEFT JOIN tasks t ON t.epic_id = e.id AND t.parent_task_id IS NULL AND t.deleted_at IS NULL
     WHERE e.project_id = $1 AND e.deleted_at IS NULL
     GROUP BY e.id
     ORDER BY e.created_at DESC`,
    [req.params.projectId]
  );
  res.json({ epics: rows });
});

const epicSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  color: z.string().max(20).optional(),
});

export const createEpic = asyncHandler(async (req, res) => {
  const body = epicSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO epics (project_id, title, description, color) VALUES ($1, $2, $3, $4) RETURNING *`,
    [req.params.projectId, body.title, body.description || null, body.color || 'accent']
  );
  res.status(201).json({ epic: rows[0] });
});

export const updateEpic = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['active', 'completed', 'archived']) }).parse(req.body);
  const { rows } = await query('UPDATE epics SET status = $2 WHERE id = $1 RETURNING *', [req.params.epicId, status]);
  if (!rows[0]) throw new ApiError(404, 'Epic not found');
  res.json({ epic: rows[0] });
});

export const deleteEpic = asyncHandler(async (req, res) => {
  const deleted = await softDelete('epic', req.params.epicId);
  if (!deleted) throw new ApiError(404, 'Epic not found');
  res.status(204).send();
});

export const listSprints = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT s.*,
       COUNT(t.id)::int AS task_count,
       COUNT(t.id) FILTER (WHERE t.status = 'done')::int AS done_task_count,
       COALESCE(SUM(t.story_points), 0)::int AS total_points,
       COALESCE(SUM(t.story_points) FILTER (WHERE t.status = 'done'), 0)::int AS done_points
     FROM sprints s
     LEFT JOIN tasks t ON t.sprint_id = s.id AND t.parent_task_id IS NULL AND t.deleted_at IS NULL
     WHERE s.project_id = $1 AND s.deleted_at IS NULL
     GROUP BY s.id
     ORDER BY s.start_date DESC`,
    [req.params.projectId]
  );
  res.json({ sprints: rows });
});

const sprintSchema = z.object({
  name: z.string().min(1).max(200),
  startDate: z.string(),
  endDate: z.string(),
});

export const createSprint = asyncHandler(async (req, res) => {
  const body = sprintSchema.parse(req.body);
  if (new Date(body.endDate) < new Date(body.startDate)) {
    throw new ApiError(400, 'End date must be on or after the start date.');
  }
  const { rows } = await query(
    `INSERT INTO sprints (project_id, name, start_date, end_date) VALUES ($1, $2, $3, $4) RETURNING *`,
    [req.params.projectId, body.name, body.startDate, body.endDate]
  );
  res.status(201).json({ sprint: rows[0] });
});

export const updateSprintStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['planning', 'active', 'completed']) }).parse(req.body);
  const { rows } = await query('UPDATE sprints SET status = $2 WHERE id = $1 RETURNING *', [
    req.params.sprintId,
    status,
  ]);
  if (!rows[0]) throw new ApiError(404, 'Sprint not found');
  res.json({ sprint: rows[0] });
});

export const deleteSprint = asyncHandler(async (req, res) => {
  const deleted = await softDelete('sprint', req.params.sprintId);
  if (!deleted) throw new ApiError(404, 'Sprint not found');
  res.status(204).send();
});

export const getSprintBoard = asyncHandler(async (req, res) => {
  const { rows: sprintRows } = await query('SELECT * FROM sprints WHERE id = $1', [req.params.sprintId]);
  if (!sprintRows[0]) throw new ApiError(404, 'Sprint not found');

  const { rows: tasks } = await query(
    `SELECT t.*, u.name AS assignee_name FROM tasks t
     LEFT JOIN users u ON u.id = t.assignee_id
     WHERE t.sprint_id = $1 AND t.parent_task_id IS NULL
     ORDER BY t.created_at ASC`,
    [req.params.sprintId]
  );
  res.json({ sprint: sprintRows[0], tasks });
});

export const getBacklog = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT t.*, u.name AS assignee_name FROM tasks t
     LEFT JOIN users u ON u.id = t.assignee_id
     WHERE t.project_id = $1 AND t.sprint_id IS NULL AND t.parent_task_id IS NULL AND t.status != 'done'
     ORDER BY t.created_at DESC`,
    [req.params.projectId]
  );
  res.json({ tasks: rows });
});

/**
 * A genuinely computed burndown, using task_status_history (migration 022)
 * rather than tasks.updated_at — the honest version of what Phase 20
 * deliberately deferred. For a task with multiple done/not-done cycles,
 * "done" is taken as the *earliest* time it first reached done; a task
 * reopened after that still counts as done from that first date for this
 * chart. That's a real simplification, not a fabrication — flagged here
 * for whoever revisits this.
 */
export const getSprintBurndown = asyncHandler(async (req, res) => {
  const { rows: sprintRows } = await query('SELECT * FROM sprints WHERE id = $1', [req.params.sprintId]);
  const sprint = sprintRows[0];
  if (!sprint) throw new ApiError(404, 'Sprint not found');

  const { rows: tasks } = await query(
    `SELECT t.id, COALESCE(t.story_points, 0) AS points,
       (SELECT MIN(h.changed_at) FROM task_status_history h WHERE h.task_id = t.id AND h.to_status = 'done') AS done_at
     FROM tasks t
     WHERE t.sprint_id = $1 AND t.parent_task_id IS NULL`,
    [req.params.sprintId]
  );

  const totalPoints = tasks.reduce((sum, t) => sum + Number(t.points), 0);
  const start = new Date(sprint.start_date);
  const end = new Date(sprint.end_date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const chartEnd = end < today ? end : today < start ? start : today;
  const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));

  // node-postgres parses DATE columns as local-midnight Date objects, so
  // formatting must use local getters too — toISOString() converts to UTC
  // first, which silently shifts every date back a day in any timezone
  // ahead of UTC (caught here before shipping: a sprint starting "July 10"
  // was rendering its first burndown point as "July 9").
  const formatLocalDate = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const series = [];
  for (let d = new Date(start); d <= chartEnd; d.setDate(d.getDate() + 1)) {
    const dayEnd = new Date(d);
    dayEnd.setHours(23, 59, 59, 999);
    const doneByThen = tasks.reduce(
      (sum, t) => (t.done_at && new Date(t.done_at) <= dayEnd ? sum + Number(t.points) : sum),
      0
    );
    const dayIndex = Math.round((d.getTime() - start.getTime()) / 86400000);
    const idealRemaining = Math.max(0, Math.round((totalPoints * (1 - dayIndex / totalDays)) * 100) / 100);
    series.push({
      date: formatLocalDate(d),
      idealRemaining,
      actualRemaining: totalPoints - doneByThen,
    });
  }

  res.json({ totalPoints, series });
});
