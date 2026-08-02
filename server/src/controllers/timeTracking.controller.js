import { z } from 'zod';
import { query } from '../config/db.js';
import { generateTimesheetPdfBuffer } from '../services/documents.service.js';
import { createInvoiceRecord } from './invoices.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { csvField } from '../utils/csv.js';
import { softDelete } from '../services/trash.service.js';

export const getRunningTimer = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT te.*, t.title AS task_title, p.name AS project_name
     FROM time_entries te
     JOIN tasks t ON t.id = te.task_id
     JOIN projects p ON p.id = te.project_id
     WHERE te.user_id = $1 AND te.ended_at IS NULL`,
    [req.user.id]
  );
  res.json({ timer: rows[0] || null });
});

export const startTimer = asyncHandler(async (req, res) => {
  const { rows: taskRows } = await query('SELECT * FROM tasks WHERE id = $1', [req.params.id]);
  const task = taskRows[0];
  if (!task) throw new ApiError(404, 'Task not found');

  const { rows: runningRows } = await query('SELECT id FROM time_entries WHERE user_id = $1 AND ended_at IS NULL', [
    req.user.id,
  ]);
  if (runningRows[0]) {
    throw new ApiError(409, 'You already have a timer running on another task. Stop it before starting a new one.');
  }

  const { rows } = await query(
    `INSERT INTO time_entries (task_id, project_id, user_id, started_at) VALUES ($1, $2, $3, now()) RETURNING *`,
    [task.id, task.project_id, req.user.id]
  );
  res.status(201).json({ entry: rows[0] });
});

export const stopTimer = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE time_entries
     SET ended_at = now(), duration_minutes = GREATEST(1, ROUND(EXTRACT(EPOCH FROM (now() - started_at)) / 60))
     WHERE task_id = $1 AND user_id = $2 AND ended_at IS NULL
     RETURNING *`,
    [req.params.id, req.user.id]
  );
  if (!rows[0]) throw new ApiError(404, 'No running timer found for this task.');
  res.json({ entry: rows[0] });
});

const manualEntrySchema = z.object({
  durationMinutes: z.number().int().positive(),
  note: z.string().optional(),
  isBillable: z.boolean().optional().default(true),
  date: z.string().optional(),
});

export const addManualEntry = asyncHandler(async (req, res) => {
  const body = manualEntrySchema.parse(req.body);
  const { rows: taskRows } = await query('SELECT * FROM tasks WHERE id = $1', [req.params.id]);
  const task = taskRows[0];
  if (!task) throw new ApiError(404, 'Task not found');

  // Manual entries don't have a real start/end clock range — started_at is
  // just a date marker (defaults to today) and ended_at mirrors it so the
  // "ended_at IS NOT NULL" completed-entry filter still applies uniformly.
  const startedAt = body.date ? `${body.date}T00:00:00Z` : new Date().toISOString();

  const { rows } = await query(
    `INSERT INTO time_entries (task_id, project_id, user_id, started_at, ended_at, duration_minutes, is_billable, note)
     VALUES ($1, $2, $3, $4, $4, $5, $6, $7) RETURNING *`,
    [task.id, task.project_id, req.user.id, startedAt, body.durationMinutes, body.isBillable, body.note || null]
  );
  res.status(201).json({ entry: rows[0] });
});

export const listTaskTimeEntries = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT te.*, u.name AS user_name FROM time_entries te
     LEFT JOIN users u ON u.id = te.user_id
     WHERE te.task_id = $1 AND te.deleted_at IS NULL
     ORDER BY te.started_at DESC`,
    [req.params.id]
  );
  res.json({ entries: rows });
});

export const deleteTimeEntry = asyncHandler(async (req, res) => {
  const deleted = await softDelete('time_entry', req.params.entryId);
  if (!deleted) throw new ApiError(404, 'Time entry not found');
  res.status(204).send();
});

export const getProjectTimesheet = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT u.id AS user_id, u.name AS user_name,
       COALESCE(SUM(te.duration_minutes), 0)::int AS total_minutes,
       COALESCE(SUM(te.duration_minutes) FILTER (WHERE te.is_billable), 0)::int AS billable_minutes,
       COUNT(te.id)::int AS entry_count
     FROM time_entries te
     JOIN users u ON u.id = te.user_id
     WHERE te.project_id = $1 AND te.ended_at IS NOT NULL AND te.deleted_at IS NULL
     GROUP BY u.id, u.name
     ORDER BY total_minutes DESC`,
    [req.params.projectId]
  );
  res.json({ timesheet: rows });
});

export const exportTimesheetCsv = asyncHandler(async (req, res) => {
  const { rows: project } = await query('SELECT name FROM projects WHERE id = $1', [req.params.projectId]);
  const { rows } = await query(
    `SELECT t.title AS task_title, u.name AS user_name, te.started_at, te.duration_minutes, te.is_billable, te.note
     FROM time_entries te
     JOIN tasks t ON t.id = te.task_id
     JOIN users u ON u.id = te.user_id
     WHERE te.project_id = $1 AND te.ended_at IS NOT NULL AND te.deleted_at IS NULL
     ORDER BY te.started_at ASC`,
    [req.params.projectId]
  );

  const header = ['Date', 'Task', 'Team Member', 'Minutes', 'Billable', 'Note'];
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push(
      [
        csvField(new Date(r.started_at).toISOString().slice(0, 10)),
        csvField(r.task_title),
        csvField(r.user_name),
        csvField(r.duration_minutes),
        csvField(r.is_billable ? 'yes' : 'no'),
        csvField(r.note),
      ].join(',')
    );
  }

  const filename = `timesheet-${(project[0]?.name || 'project').replace(/[^a-z0-9]+/gi, '-')}.csv`;
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(lines.join('\n'));
});

export const getBillableSummary = asyncHandler(async (req, res) => {
  const { rows: project } = await query('SELECT client_id, hourly_rate FROM projects WHERE id = $1', [
    req.params.projectId,
  ]);
  if (!project[0]) throw new ApiError(404, 'Project not found');

  const { rows } = await query(
    `SELECT t.id AS task_id, t.title AS task_title, SUM(te.duration_minutes)::int AS minutes
     FROM time_entries te
     JOIN tasks t ON t.id = te.task_id
     WHERE te.project_id = $1 AND te.is_billable = true AND te.ended_at IS NOT NULL AND te.deleted_at IS NULL AND te.invoice_id IS NULL
     GROUP BY t.id, t.title
     ORDER BY t.title ASC`,
    [req.params.projectId]
  );

  res.json({
    hasClient: !!project[0].client_id,
    hourlyRate: project[0].hourly_rate,
    tasks: rows,
    totalMinutes: rows.reduce((sum, r) => sum + r.minutes, 0),
  });
});

const convertSchema = z.object({
  hourlyRate: z.number().positive(),
  dueDate: z.string().optional().nullable(),
});

export const convertBillableTimeToInvoice = asyncHandler(async (req, res) => {
  const body = convertSchema.parse(req.body);

  const { rows: projectRows } = await query('SELECT * FROM projects WHERE id = $1', [req.params.projectId]);
  const project = projectRows[0];
  if (!project) throw new ApiError(404, 'Project not found');
  if (!project.client_id) throw new ApiError(400, 'This project has no client linked — link one before invoicing.');

  // Capture the exact entry IDs being billed now, rather than re-running
  // the same WHERE clause after invoice creation — a new billable entry
  // logged in between would otherwise get silently marked invoiced
  // without ever being included in the invoice total.
  const { rows: entryRows } = await query(
    `SELECT te.id, t.id AS task_id, t.title AS task_title, te.duration_minutes
     FROM time_entries te
     JOIN tasks t ON t.id = te.task_id
     WHERE te.project_id = $1 AND te.is_billable = true AND te.ended_at IS NOT NULL AND te.deleted_at IS NULL AND te.invoice_id IS NULL`,
    [req.params.projectId]
  );
  if (entryRows.length === 0) throw new ApiError(400, 'No uninvoiced billable time to convert.');

  const byTask = new Map();
  for (const e of entryRows) {
    byTask.set(e.task_id, {
      title: e.task_title,
      minutes: (byTask.get(e.task_id)?.minutes || 0) + e.duration_minutes,
    });
  }
  const items = [...byTask.values()].map((t) => ({
    description: t.title,
    quantity: Math.round((t.minutes / 60) * 100) / 100,
    unitPrice: body.hourlyRate,
  }));

  const invoice = await createInvoiceRecord({
    clientId: project.client_id,
    projectId: project.id,
    items,
    taxRate: 0,
    dueDate: body.dueDate || null,
    createdBy: req.user.id,
  });

  await query('UPDATE time_entries SET invoice_id = $2 WHERE id = ANY($1)', [
    entryRows.map((e) => e.id),
    invoice.id,
  ]);

  res.status(201).json({ invoice });
});

export const exportTimesheetPdf = asyncHandler(async (req, res) => {
  const { rows: projectRows } = await query('SELECT name FROM projects WHERE id = $1', [req.params.projectId]);
  const project = projectRows[0];
  if (!project) throw new ApiError(404, 'Project not found');

  const { rows: summary } = await query(
    `SELECT u.name AS user_name,
       COALESCE(SUM(te.duration_minutes), 0)::int AS total_minutes,
       COALESCE(SUM(te.duration_minutes) FILTER (WHERE te.is_billable), 0)::int AS billable_minutes
     FROM time_entries te
     JOIN users u ON u.id = te.user_id
     WHERE te.project_id = $1 AND te.ended_at IS NOT NULL AND te.deleted_at IS NULL
     GROUP BY u.id, u.name
     ORDER BY total_minutes DESC`,
    [req.params.projectId]
  );

  const pdfBuffer = await generateTimesheetPdfBuffer(project.name, summary);
  const filename = `timesheet-${project.name.replace(/[^a-z0-9]+/gi, '-')}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(pdfBuffer);
});
