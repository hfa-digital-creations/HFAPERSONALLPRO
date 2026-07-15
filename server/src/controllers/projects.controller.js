import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const projectSchema = z.object({
  clientId: z.string().uuid().optional().nullable(),
  name: z.string().min(1).max(200),
  description: z.string().optional(),
  status: z.enum(['planning', 'active', 'on_hold', 'completed', 'cancelled']).optional(),
  budget: z.number().optional(),
  startDate: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
});

export const listProjects = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT p.*, c.name AS client_name,
       (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS task_count,
       (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'done') AS done_task_count
     FROM projects p
     LEFT JOIN clients c ON c.id = p.client_id
     ORDER BY p.created_at DESC`
  );
  res.json({ projects: rows });
});

export const getProject = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT p.*, c.name AS client_name FROM projects p
     LEFT JOIN clients c ON c.id = p.client_id
     WHERE p.id = $1`,
    [req.params.id]
  );
  if (!rows[0]) throw new ApiError(404, 'Project not found');
  res.json({ project: rows[0] });
});

export const createProject = asyncHandler(async (req, res) => {
  const body = projectSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO projects (client_id, name, description, status, budget, start_date, due_date)
     VALUES ($1, $2, $3, COALESCE($4, 'planning'), $5, $6, $7)
     RETURNING *`,
    [body.clientId || null, body.name, body.description || null, body.status || null, body.budget || null, body.startDate || null, body.dueDate || null]
  );
  res.status(201).json({ project: rows[0] });
});

export const updateProject = asyncHandler(async (req, res) => {
  const body = projectSchema.partial().parse(req.body);
  const columnMap = {
    clientId: 'client_id',
    name: 'name',
    description: 'description',
    status: 'status',
    budget: 'budget',
    startDate: 'start_date',
    dueDate: 'due_date',
  };
  const fields = Object.keys(body);
  if (fields.length === 0) throw new ApiError(400, 'No fields to update');

  const setClause = fields.map((f, i) => `${columnMap[f]} = $${i + 2}`).join(', ');
  const values = fields.map((f) => body[f]);

  const { rows } = await query(
    `UPDATE projects SET ${setClause}, updated_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id, ...values]
  );
  if (!rows[0]) throw new ApiError(404, 'Project not found');
  res.json({ project: rows[0] });
});

export const deleteProject = asyncHandler(async (req, res) => {
  const { rowCount } = await query('DELETE FROM projects WHERE id = $1', [req.params.id]);
  if (!rowCount) throw new ApiError(404, 'Project not found');
  res.status(204).send();
});

const taskSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  status: z.enum(['todo', 'in_progress', 'review', 'done']).optional(),
  assigneeId: z.string().uuid().optional().nullable(),
  dueDate: z.string().optional().nullable(),
});

export const listTasks = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT t.*, u.name AS assignee_name
     FROM tasks t
     LEFT JOIN users u ON u.id = t.assignee_id
     WHERE t.project_id = $1
     ORDER BY t.created_at DESC`,
    [req.params.projectId]
  );
  res.json({ tasks: rows });
});

export const createTask = asyncHandler(async (req, res) => {
  const body = taskSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO tasks (project_id, title, description, status, assignee_id, due_date)
     VALUES ($1, $2, $3, COALESCE($4, 'todo'), $5, $6)
     RETURNING *`,
    [req.params.projectId, body.title, body.description || null, body.status || null, body.assigneeId || null, body.dueDate || null]
  );
  res.status(201).json({ task: rows[0] });
});

export const updateTask = asyncHandler(async (req, res) => {
  const body = taskSchema.partial().parse(req.body);
  const columnMap = {
    title: 'title',
    description: 'description',
    status: 'status',
    assigneeId: 'assignee_id',
    dueDate: 'due_date',
  };
  const fields = Object.keys(body);
  if (fields.length === 0) throw new ApiError(400, 'No fields to update');

  const setClause = fields.map((f, i) => `${columnMap[f]} = $${i + 2}`).join(', ');
  const values = fields.map((f) => body[f]);

  const { rows } = await query(
    `UPDATE tasks SET ${setClause}, updated_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id, ...values]
  );
  if (!rows[0]) throw new ApiError(404, 'Task not found');
  res.json({ task: rows[0] });
});
