import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const listEpics = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT e.*,
       COUNT(t.id)::int AS task_count,
       COUNT(t.id) FILTER (WHERE t.status = 'done')::int AS done_task_count
     FROM epics e
     LEFT JOIN tasks t ON t.epic_id = e.id AND t.parent_task_id IS NULL
     WHERE e.project_id = $1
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
  const { rowCount } = await query('DELETE FROM epics WHERE id = $1', [req.params.epicId]);
  if (!rowCount) throw new ApiError(404, 'Epic not found');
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
     LEFT JOIN tasks t ON t.sprint_id = s.id AND t.parent_task_id IS NULL
     WHERE s.project_id = $1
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
  const { rowCount } = await query('DELETE FROM sprints WHERE id = $1', [req.params.sprintId]);
  if (!rowCount) throw new ApiError(404, 'Sprint not found');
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
