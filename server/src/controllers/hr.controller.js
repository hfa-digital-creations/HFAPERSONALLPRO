import { z } from 'zod';
import { query } from '../config/db.js';
import { generateOfferLetterFiles } from '../services/documents.service.js';
import { streamObjectToResponse } from '../services/storage.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const employeeSchema = z.object({
  name: z.string().min(1).max(150),
  email: z.string().email().optional().or(z.literal('')),
  roleTitle: z.string().max(100).optional(),
  department: z.string().max(100).optional(),
  monthlySalary: z.number().positive().optional(),
  joinedOn: z.string().optional(),
});

export const listEmployees = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM employees ORDER BY created_at DESC');
  res.json({ employees: rows });
});

export const createEmployee = asyncHandler(async (req, res) => {
  const body = employeeSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO employees (name, email, role_title, department, monthly_salary, joined_on)
     VALUES ($1, $2, $3, $4, $5, COALESCE($6, CURRENT_DATE)) RETURNING *`,
    [body.name, body.email || null, body.roleTitle || null, body.department || null, body.monthlySalary || null, body.joinedOn || null]
  );
  res.status(201).json({ employee: rows[0] });
});

export const generateOfferLetter = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM employees WHERE id = $1', [req.params.id]);
  const employee = rows[0];
  if (!employee) throw new ApiError(404, 'Employee not found');

  const { pdfPath } = await generateOfferLetterFiles(employee);
  res.json({ pdfPath });
});

export const downloadOfferLetter = asyncHandler(async (req, res) => {
  await streamObjectToResponse(`hr/offer-${req.params.id}.pdf`, res, {
    filename: `offer-letter-${req.params.id}.pdf`,
    contentType: 'application/pdf',
  });
});

export const checkIn = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `INSERT INTO attendance (employee_id, work_date, check_in)
     VALUES ($1, CURRENT_DATE, now())
     ON CONFLICT (employee_id, work_date) DO UPDATE SET check_in = COALESCE(attendance.check_in, now())
     RETURNING *`,
    [req.params.id]
  );
  res.json({ attendance: rows[0] });
});

export const checkOut = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE attendance SET check_out = now() WHERE employee_id = $1 AND work_date = CURRENT_DATE RETURNING *`,
    [req.params.id]
  );
  if (!rows[0]) throw new ApiError(404, 'No check-in found for today');
  res.json({ attendance: rows[0] });
});

export const listAttendance = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT a.*, e.name AS employee_name FROM attendance a
     JOIN employees e ON e.id = a.employee_id
     WHERE a.work_date = CURRENT_DATE ORDER BY a.check_in DESC NULLS LAST`
  );
  res.json({ attendance: rows });
});

const leaveSchema = z.object({
  employeeId: z.string().uuid(),
  startDate: z.string(),
  endDate: z.string(),
  reason: z.string().optional(),
});

export const requestLeave = asyncHandler(async (req, res) => {
  const body = leaveSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO leaves (employee_id, start_date, end_date, reason) VALUES ($1, $2, $3, $4) RETURNING *`,
    [body.employeeId, body.startDate, body.endDate, body.reason || null]
  );
  res.status(201).json({ leave: rows[0] });
});

export const listLeaves = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT l.*, e.name AS employee_name FROM leaves l
     JOIN employees e ON e.id = l.employee_id
     ORDER BY l.created_at DESC`
  );
  res.json({ leaves: rows });
});

export const updateLeaveStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['pending', 'approved', 'rejected']) }).parse(req.body);
  const { rows } = await query('UPDATE leaves SET status = $2 WHERE id = $1 RETURNING *', [req.params.id, status]);
  if (!rows[0]) throw new ApiError(404, 'Leave request not found');
  res.json({ leave: rows[0] });
});
