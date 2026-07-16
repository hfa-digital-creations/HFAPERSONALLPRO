import { z } from 'zod';
import { query, withTransaction } from '../config/db.js';
import { generateOfferLetterFiles, generatePayslipFiles } from '../services/documents.service.js';
import { streamObjectToResponse, deleteObject } from '../services/storage.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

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

export const deleteEmployee = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT id FROM employees WHERE id = $1', [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Employee not found');

  // attendance/leaves/payslips all cascade via FK (employee_id ON DELETE
  // CASCADE, 009_finance_hr.sql / 014_payroll.sql). Payslip PDFs and the
  // offer letter live in MinIO and need explicit cleanup.
  const { rows: payslips } = await query('SELECT pdf_path FROM payslips WHERE employee_id = $1', [req.params.id]);

  await query('DELETE FROM employees WHERE id = $1', [req.params.id]);
  await Promise.all([
    deleteObject(`hr/offer-${req.params.id}.pdf`),
    ...payslips.map((p) => deleteObject(p.pdf_path)),
  ]);

  res.status(204).send();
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

export const deleteLeave = asyncHandler(async (req, res) => {
  const { rowCount } = await query('DELETE FROM leaves WHERE id = $1', [req.params.id]);
  if (!rowCount) throw new ApiError(404, 'Leave request not found');
  res.status(204).send();
});

export const listPayrollRuns = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT r.*, COUNT(p.id)::int AS employee_count, COALESCE(SUM(p.net_pay), 0) AS total_net_pay
     FROM payroll_runs r
     LEFT JOIN payslips p ON p.payroll_run_id = r.id
     GROUP BY r.id
     ORDER BY r.period_year DESC, r.period_month DESC`
  );
  res.json({ runs: rows });
});

export const getPayrollRun = asyncHandler(async (req, res) => {
  const { rows: runRows } = await query('SELECT * FROM payroll_runs WHERE id = $1', [req.params.id]);
  const run = runRows[0];
  if (!run) throw new ApiError(404, 'Payroll run not found');

  const { rows: payslips } = await query(
    `SELECT p.*, e.name AS employee_name, e.role_title
     FROM payslips p JOIN employees e ON e.id = p.employee_id
     WHERE p.payroll_run_id = $1 ORDER BY e.name ASC`,
    [req.params.id]
  );
  res.json({ run, payslips });
});

const payrollRunSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
});

export const createPayrollRun = asyncHandler(async (req, res) => {
  const { month, year } = payrollRunSchema.parse(req.body);

  const { rows: existing } = await query(
    'SELECT id FROM payroll_runs WHERE period_month = $1 AND period_year = $2',
    [month, year]
  );
  if (existing[0]) throw new ApiError(409, `Payroll for ${MONTH_NAMES[month - 1]} ${year} has already been run.`);

  const { rows: employees } = await query(
    `SELECT * FROM employees WHERE status = 'active' AND monthly_salary IS NOT NULL AND monthly_salary > 0`
  );
  if (employees.length === 0) {
    throw new ApiError(400, 'No active employees with a monthly salary set — nothing to pay.');
  }

  const periodLabel = `${MONTH_NAMES[month - 1]} ${year}`;

  const run = await withTransaction(async (client) => {
    const { rows: runRows } = await client.query(
      `INSERT INTO payroll_runs (period_month, period_year, created_by) VALUES ($1, $2, $3) RETURNING *`,
      [month, year, req.user.id]
    );
    const run = runRows[0];

    const totalGross = employees.reduce((sum, e) => sum + Number(e.monthly_salary), 0);
    const { rows: expenseRows } = await client.query(
      `INSERT INTO expenses (category, description, amount, spent_on, created_by)
       VALUES ('salary', $1, $2, CURRENT_DATE, $3) RETURNING id`,
      [`Payroll — ${periodLabel} (${employees.length} employee${employees.length === 1 ? '' : 's'})`, totalGross, req.user.id]
    );
    const { rows: updatedRunRows } = await client.query(
      'UPDATE payroll_runs SET expense_id = $2 WHERE id = $1 RETURNING *',
      [run.id, expenseRows[0].id]
    );

    for (const employee of employees) {
      const gross = Number(employee.monthly_salary);
      await client.query(
        `INSERT INTO payslips (payroll_run_id, employee_id, gross_pay, deductions, net_pay)
         VALUES ($1, $2, $3, 0, $3)`,
        [run.id, employee.id, gross]
      );
    }

    return updatedRunRows[0];
  });

  // Generate PDFs after the transaction commits — file generation shouldn't
  // hold a DB transaction open, and a slow render shouldn't roll back
  // otherwise-successful payslip records.
  const { rows: payslips } = await query('SELECT * FROM payslips WHERE payroll_run_id = $1', [run.id]);
  for (const payslip of payslips) {
    const employee = employees.find((e) => e.id === payslip.employee_id);
    const { pdfPath } = await generatePayslipFiles(payslip, employee, periodLabel);
    await query('UPDATE payslips SET pdf_path = $2 WHERE id = $1', [payslip.id, pdfPath]);
  }

  const { rows: finalPayslips } = await query(
    `SELECT p.*, e.name AS employee_name FROM payslips p JOIN employees e ON e.id = p.employee_id WHERE p.payroll_run_id = $1`,
    [run.id]
  );
  res.status(201).json({ run, payslips: finalPayslips });
});

export const deletePayrollRun = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT id FROM payroll_runs WHERE id = $1', [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Payroll run not found');

  // payslips.payroll_run_id cascades (014_payroll.sql); the linked salary
  // expense row (payroll_runs.expense_id) SET NULLs rather than cascading,
  // so the money already logged in Finance isn't erased by undoing the run.
  const { rows: payslips } = await query('SELECT pdf_path FROM payslips WHERE payroll_run_id = $1', [req.params.id]);

  await query('DELETE FROM payroll_runs WHERE id = $1', [req.params.id]);
  await Promise.all(payslips.map((p) => deleteObject(p.pdf_path)));

  res.status(204).send();
});

export const downloadPayslip = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT p.*, e.name AS employee_name FROM payslips p JOIN employees e ON e.id = p.employee_id WHERE p.id = $1`,
    [req.params.id]
  );
  const payslip = rows[0];
  if (!payslip) throw new ApiError(404, 'Payslip not found');
  if (!payslip.pdf_path) throw new ApiError(404, 'No PDF generated for this payslip');

  await streamObjectToResponse(payslip.pdf_path, res, {
    filename: `payslip-${payslip.employee_name}-${payslip.id.slice(0, 8)}.pdf`,
    contentType: 'application/pdf',
  });
});
