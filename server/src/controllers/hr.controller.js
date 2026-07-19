import { z } from 'zod';
import { query, withTransaction } from '../config/db.js';
import { generateOfferLetterFiles, generatePayslipFiles } from '../services/documents.service.js';
import { streamObjectToResponse, deleteObject, uploadBuffer } from '../services/storage.service.js';
import { fireAutomationEvent } from '../services/automationEvents.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// Selects every employee column plus the joined names a profile view/table
// needs — one shared fragment so listEmployees/getEmployee never drift
// out of sync on what "the employee shape" includes.
const EMPLOYEE_SELECT = `
  SELECT e.*,
    d.name AS department_name,
    b.name AS branch_name,
    des.title AS designation_title,
    et.name AS employment_type_name,
    m.name AS reporting_manager_name,
    s.name AS shift_name,
    (SELECT COUNT(*)::int FROM employees r WHERE r.reporting_manager_id = e.id) AS direct_report_count
  FROM employees e
  LEFT JOIN departments d ON d.id = e.department_id
  LEFT JOIN branches b ON b.id = e.branch_id
  LEFT JOIN designations des ON des.id = e.designation_id
  LEFT JOIN employment_types et ON et.id = e.employment_type_id
  LEFT JOIN employees m ON m.id = e.reporting_manager_id
  LEFT JOIN shifts s ON s.id = e.shift_id
`;

const employeeFields = {
  name: z.string().min(1).max(150),
  email: z.string().email().optional().or(z.literal('')),
  departmentId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  designationId: z.string().uuid().optional().nullable(),
  employmentTypeId: z.string().uuid().optional().nullable(),
  reportingManagerId: z.string().uuid().optional().nullable(),
  shiftId: z.string().uuid().optional().nullable(),
  monthlySalary: z.number().positive().optional().nullable(),
  joinedOn: z.string().optional(),
  status: z.enum(['active', 'probation', 'notice_period', 'on_leave', 'offboarded', 'terminated', 'retired']).optional(),
  dob: z.string().optional().nullable(),
  gender: z.string().max(20).optional().nullable(),
  phone: z.string().max(20).optional().nullable(),
  address: z.string().optional().nullable(),
  emergencyContactName: z.string().max(150).optional().nullable(),
  emergencyContactPhone: z.string().max(20).optional().nullable(),
  emergencyContactRelation: z.string().max(50).optional().nullable(),
  bankName: z.string().max(100).optional().nullable(),
  bankAccountNumber: z.string().max(50).optional().nullable(),
  bankIfsc: z.string().max(20).optional().nullable(),
  panNumber: z.string().max(20).optional().nullable(),
  aadhaarNumber: z.string().max(20).optional().nullable(),
  probationEndDate: z.string().optional().nullable(),
  confirmationDate: z.string().optional().nullable(),
};

const createEmployeeSchema = z.object(employeeFields);
const updateEmployeeSchema = z.object(employeeFields).partial();

// camelCase body key -> snake_case column, shared by create/update so a
// field only needs to be added here once.
const EMPLOYEE_COLUMN_MAP = {
  name: 'name',
  email: 'email',
  departmentId: 'department_id',
  branchId: 'branch_id',
  designationId: 'designation_id',
  employmentTypeId: 'employment_type_id',
  reportingManagerId: 'reporting_manager_id',
  shiftId: 'shift_id',
  monthlySalary: 'monthly_salary',
  joinedOn: 'joined_on',
  status: 'status',
  dob: 'dob',
  gender: 'gender',
  phone: 'phone',
  address: 'address',
  emergencyContactName: 'emergency_contact_name',
  emergencyContactPhone: 'emergency_contact_phone',
  emergencyContactRelation: 'emergency_contact_relation',
  bankName: 'bank_name',
  bankAccountNumber: 'bank_account_number',
  bankIfsc: 'bank_ifsc',
  panNumber: 'pan_number',
  aadhaarNumber: 'aadhaar_number',
  probationEndDate: 'probation_end_date',
  confirmationDate: 'confirmation_date',
};

async function logEmployeeEvent(client, employeeId, eventType, description, userId) {
  await client.query(
    `INSERT INTO employee_events (employee_id, event_type, description, created_by) VALUES ($1, $2, $3, $4)`,
    [employeeId, eventType, description, userId || null]
  );
}

export const listEmployees = asyncHandler(async (req, res) => {
  const { rows } = await query(`${EMPLOYEE_SELECT} ORDER BY e.created_at DESC`);
  res.json({ employees: rows });
});

export const getEmployee = asyncHandler(async (req, res) => {
  const { rows } = await query(`${EMPLOYEE_SELECT} WHERE e.id = $1`, [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Employee not found');
  res.json({ employee: rows[0] });
});

export const createEmployee = asyncHandler(async (req, res) => {
  const body = createEmployeeSchema.parse(req.body);

  const employee = await withTransaction(async (client) => {
    // Sequential, zero-padded, DB-generated — not something the client
    // can supply, so two concurrent creates can never collide.
    const { rows: codeRows } = await client.query(
      `SELECT 'EMP-' || LPAD(nextval('employee_code_seq')::text, 4, '0') AS code`
    );

    // Built from whatever the caller actually sent (same column-map-driven
    // approach as updateEmployee) so every field in employeeFields is
    // settable on create, not just the handful the first version of this
    // endpoint happened to hard-code.
    const fields = Object.keys(body).filter((f) => f !== 'joinedOn');
    const columns = ['employee_code', 'joined_on', ...fields.map((f) => EMPLOYEE_COLUMN_MAP[f])];
    const placeholders = ['$1', 'COALESCE($2, CURRENT_DATE)', ...fields.map((_, i) => `$${i + 3}`)];
    const values = [codeRows[0].code, body.joinedOn || null, ...fields.map((f) => body[f])];

    const { rows } = await client.query(
      `INSERT INTO employees (${columns.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`,
      values
    );
    const employee = rows[0];
    await logEmployeeEvent(client, employee.id, 'joined', `${employee.name} joined the company.`, req.user.id);
    return employee;
  });

  const { rows } = await query(`${EMPLOYEE_SELECT} WHERE e.id = $1`, [employee.id]);
  fireAutomationEvent('employee.created', {
    employeeId: employee.id,
    name: employee.name,
    employeeCode: employee.employee_code,
  }).catch((err) => console.error('[automation-events] employee.created failed:', err.message));
  res.status(201).json({ employee: rows[0] });
});

export const updateEmployee = asyncHandler(async (req, res) => {
  const body = updateEmployeeSchema.parse(req.body);
  const fields = Object.keys(body);
  if (fields.length === 0) throw new ApiError(400, 'No fields to update');

  const { rows: beforeRows } = await query(
    'SELECT status, monthly_salary, confirmation_date FROM employees WHERE id = $1',
    [req.params.id]
  );
  if (!beforeRows[0]) throw new ApiError(404, 'Employee not found');
  const before = beforeRows[0];

  const setClause = fields.map((f, i) => `${EMPLOYEE_COLUMN_MAP[f]} = $${i + 2}`).join(', ');
  const values = fields.map((f) => body[f]);

  const employee = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE employees SET ${setClause} WHERE id = $1 RETURNING *`,
      [req.params.id, ...values]
    );
    const employee = rows[0];

    // Timeline entries come from real field transitions, not a fabricated
    // log — only fires when the new value actually differs from before.
    if ('status' in body && employee.status !== before.status) {
      await logEmployeeEvent(
        client, employee.id, 'status_changed',
        `Status changed from ${before.status} to ${employee.status}.`, req.user.id
      );
    }
    if ('monthlySalary' in body && String(employee.monthly_salary) !== String(before.monthly_salary)) {
      await logEmployeeEvent(
        client, employee.id, 'salary_revised',
        `Monthly salary revised to ₹${Number(employee.monthly_salary).toLocaleString('en-IN')}.`, req.user.id
      );
    }
    if ('confirmationDate' in body && employee.confirmation_date && !before.confirmation_date) {
      await logEmployeeEvent(
        client, employee.id, 'confirmed',
        `Employment confirmed on ${new Date(employee.confirmation_date).toLocaleDateString('en-IN')}.`, req.user.id
      );
    }
    return employee;
  });

  const { rows } = await query(`${EMPLOYEE_SELECT} WHERE e.id = $1`, [employee.id]);
  res.json({ employee: rows[0] });
});

export const deleteEmployee = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT id FROM employees WHERE id = $1', [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Employee not found');

  // attendance/leaves/payslips/employee_documents/employee_events all
  // cascade via FK (employee_id ON DELETE CASCADE). Payslip PDFs, the
  // offer letter, and uploaded documents live in MinIO and need explicit
  // cleanup — the DB row disappearing doesn't free the object.
  const { rows: payslips } = await query('SELECT pdf_path FROM payslips WHERE employee_id = $1', [req.params.id]);
  const { rows: docs } = await query('SELECT object_key FROM employee_documents WHERE employee_id = $1', [req.params.id]);

  await query('DELETE FROM employees WHERE id = $1', [req.params.id]);
  await Promise.all([
    deleteObject(`hr/offer-${req.params.id}.pdf`),
    ...payslips.map((p) => deleteObject(p.pdf_path)),
    ...docs.map((d) => deleteObject(d.object_key)),
  ]);

  res.status(204).send();
});

export const generateOfferLetter = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT e.*, des.title AS role_title, d.name AS department
     FROM employees e
     LEFT JOIN designations des ON des.id = e.designation_id
     LEFT JOIN departments d ON d.id = e.department_id
     WHERE e.id = $1`,
    [req.params.id]
  );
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

const geoSchema = z.object({ lat: z.number().optional(), lng: z.number().optional() });

export const checkIn = asyncHandler(async (req, res) => {
  const { lat, lng } = geoSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO attendance (employee_id, work_date, check_in, check_in_lat, check_in_lng)
     VALUES ($1, CURRENT_DATE, now(), $2, $3)
     ON CONFLICT (employee_id, work_date) DO UPDATE SET
       check_in = COALESCE(attendance.check_in, now()),
       check_in_lat = COALESCE(attendance.check_in_lat, $2),
       check_in_lng = COALESCE(attendance.check_in_lng, $3)
     RETURNING *`,
    [req.params.id, lat ?? null, lng ?? null]
  );
  fireAutomationEvent('attendance.created', {
    employeeId: req.params.id,
    attendanceId: rows[0].id,
    workDate: rows[0].work_date,
  }).catch((err) => console.error('[automation-events] attendance.created failed:', err.message));
  res.json({ attendance: rows[0] });
});

export const checkOut = asyncHandler(async (req, res) => {
  const { lat, lng } = geoSchema.parse(req.body);
  const { rows } = await query(
    `UPDATE attendance SET check_out = now(), check_out_lat = $2, check_out_lng = $3
     WHERE employee_id = $1 AND work_date = CURRENT_DATE RETURNING *`,
    [req.params.id, lat ?? null, lng ?? null]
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
  leaveTypeId: z.string().uuid(),
  startDate: z.string(),
  endDate: z.string(),
  reason: z.string().optional(),
  isHalfDay: z.boolean().optional(),
});

export const requestLeave = asyncHandler(async (req, res) => {
  const body = leaveSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO leaves (employee_id, leave_type_id, start_date, end_date, reason, is_half_day)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [body.employeeId, body.leaveTypeId, body.startDate, body.endDate, body.reason || null, body.isHalfDay || false]
  );
  res.status(201).json({ leave: rows[0] });
});

export const listLeaves = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT l.*, e.name AS employee_name, lt.name AS leave_type_name FROM leaves l
     JOIN employees e ON e.id = l.employee_id
     LEFT JOIN leave_types lt ON lt.id = l.leave_type_id
     ORDER BY l.created_at DESC`
  );
  res.json({ leaves: rows });
});

export const updateLeaveStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['pending', 'approved', 'rejected']) }).parse(req.body);
  const { rows } = await query('UPDATE leaves SET status = $2 WHERE id = $1 RETURNING *', [req.params.id, status]);
  if (!rows[0]) throw new ApiError(404, 'Leave request not found');
  if (status === 'approved') {
    fireAutomationEvent('leave.approved', {
      leaveId: rows[0].id,
      employeeId: rows[0].employee_id,
      startDate: rows[0].start_date,
      endDate: rows[0].end_date,
    }).catch((err) => console.error('[automation-events] leave.approved failed:', err.message));
  }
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
    `SELECT p.*, e.name AS employee_name, d.title AS role_title
     FROM payslips p
     JOIN employees e ON e.id = p.employee_id
     LEFT JOIN designations d ON d.id = e.designation_id
     WHERE p.payroll_run_id = $1 ORDER BY e.name ASC`,
    [req.params.id]
  );
  res.json({ run, payslips });
});

const payrollRunSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
});

// Computes {gross, deductions, net, items[]} for one employee. Employees
// with a configured employee_salary_structure get it applied component by
// component (percent_of_basic resolved against their own Basic amount, 0
// if they have no Basic component); employees with no structure at all
// fall back to the pre-Phase-38 behavior exactly (flat monthly_salary,
// zero deductions, no line items) — a deliberate backward-compatible
// default so existing simple usage isn't broken by this phase.
function computePayslip(employee, structureRows) {
  if (structureRows.length === 0) {
    const gross = Number(employee.monthly_salary);
    return { gross, deductions: 0, net: gross, items: [] };
  }

  const basicRow = structureRows.find((r) => r.component_name === 'Basic');
  const basic = basicRow ? Number(basicRow.amount) : 0;

  const items = structureRows.map((r) => {
    const amount = r.calculation === 'percent_of_basic' ? (basic * Number(r.amount)) / 100 : Number(r.amount);
    return { salary_component_id: r.salary_component_id, component_name: r.component_name, component_type: r.component_type, amount };
  });

  const gross = items.filter((i) => i.component_type === 'earning').reduce((sum, i) => sum + i.amount, 0);
  const deductions = items.filter((i) => i.component_type === 'deduction').reduce((sum, i) => sum + i.amount, 0);
  return { gross, deductions, net: gross - deductions, items };
}

export const createPayrollRun = asyncHandler(async (req, res) => {
  const { month, year } = payrollRunSchema.parse(req.body);

  const { rows: existing } = await query(
    'SELECT id FROM payroll_runs WHERE period_month = $1 AND period_year = $2',
    [month, year]
  );
  if (existing[0]) throw new ApiError(409, `Payroll for ${MONTH_NAMES[month - 1]} ${year} has already been run.`);

  // Joined with designations/departments — createPayrollRun previously
  // fetched employees with a plain SELECT *, and generatePayslipFiles
  // reads employee.role_title/.department, both dropped from the
  // employees table in Phase 35 (028_hr_drop_legacy_text_columns.sql).
  // Payslip PDFs have been silently rendering "Team Member" with no
  // department for every run since — this join fixes it.
  const { rows: employees } = await query(
    `SELECT e.*, des.title AS role_title, d.name AS department
     FROM employees e
     LEFT JOIN designations des ON des.id = e.designation_id
     LEFT JOIN departments d ON d.id = e.department_id
     WHERE e.status = 'active' AND e.monthly_salary IS NOT NULL AND e.monthly_salary > 0`
  );
  if (employees.length === 0) {
    throw new ApiError(400, 'No active employees with a monthly salary set — nothing to pay.');
  }

  const { rows: structureRows } = await query(
    `SELECT ess.employee_id, ess.salary_component_id, ess.amount, sc.name AS component_name, sc.component_type, sc.calculation
     FROM employee_salary_structure ess
     JOIN salary_components sc ON sc.id = ess.salary_component_id
     WHERE ess.employee_id = ANY($1::uuid[])`,
    [employees.map((e) => e.id)]
  );
  const structureByEmployee = new Map();
  for (const row of structureRows) {
    if (!structureByEmployee.has(row.employee_id)) structureByEmployee.set(row.employee_id, []);
    structureByEmployee.get(row.employee_id).push(row);
  }

  const computed = employees.map((employee) => ({
    employee,
    ...computePayslip(employee, structureByEmployee.get(employee.id) || []),
  }));

  const periodLabel = `${MONTH_NAMES[month - 1]} ${year}`;

  const run = await withTransaction(async (client) => {
    const { rows: runRows } = await client.query(
      `INSERT INTO payroll_runs (period_month, period_year, created_by) VALUES ($1, $2, $3) RETURNING *`,
      [month, year, req.user.id]
    );
    const run = runRows[0];

    const totalGross = computed.reduce((sum, c) => sum + c.gross, 0);
    const { rows: expenseRows } = await client.query(
      `INSERT INTO expenses (category, description, amount, spent_on, created_by)
       VALUES ('salary', $1, $2, CURRENT_DATE, $3) RETURNING id`,
      [`Payroll — ${periodLabel} (${employees.length} employee${employees.length === 1 ? '' : 's'})`, totalGross, req.user.id]
    );
    const { rows: updatedRunRows } = await client.query(
      'UPDATE payroll_runs SET expense_id = $2 WHERE id = $1 RETURNING *',
      [run.id, expenseRows[0].id]
    );

    for (const c of computed) {
      const { rows: payslipRows } = await client.query(
        `INSERT INTO payslips (payroll_run_id, employee_id, gross_pay, deductions, net_pay)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [run.id, c.employee.id, c.gross, c.deductions, c.net]
      );
      const payslipId = payslipRows[0].id;
      for (const item of c.items) {
        await client.query(
          `INSERT INTO payslip_items (payslip_id, salary_component_id, component_name, component_type, amount)
           VALUES ($1, $2, $3, $4, $5)`,
          [payslipId, item.salary_component_id, item.component_name, item.component_type, item.amount]
        );
      }
    }

    return updatedRunRows[0];
  });

  // Generate PDFs after the transaction commits — file generation shouldn't
  // hold a DB transaction open, and a slow render shouldn't roll back
  // otherwise-successful payslip records.
  const { rows: payslips } = await query('SELECT * FROM payslips WHERE payroll_run_id = $1', [run.id]);
  for (const payslip of payslips) {
    const employee = employees.find((e) => e.id === payslip.employee_id);
    const { rows: items } = await query(
      'SELECT * FROM payslip_items WHERE payslip_id = $1 ORDER BY component_type ASC, component_name ASC',
      [payslip.id]
    );
    const { pdfPath } = await generatePayslipFiles(payslip, employee, periodLabel, items);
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

// --- Org structure: departments/branches/designations/employment types ---
// Deliberately list+create only — these are small admin setup lists (a
// handful of rows), not high-churn records needing update/delete in v1.

export const listDepartments = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM departments ORDER BY name ASC');
  res.json({ departments: rows });
});

export const createDepartment = asyncHandler(async (req, res) => {
  const { name, description } = z.object({ name: z.string().min(1).max(100), description: z.string().optional() }).parse(req.body);
  const { rows } = await query(
    'INSERT INTO departments (name, description) VALUES ($1, $2) RETURNING *',
    [name, description || null]
  );
  res.status(201).json({ department: rows[0] });
});

export const listBranches = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM branches ORDER BY name ASC');
  res.json({ branches: rows });
});

export const createBranch = asyncHandler(async (req, res) => {
  const { name, address, city } = z
    .object({ name: z.string().min(1).max(100), address: z.string().optional(), city: z.string().max(100).optional() })
    .parse(req.body);
  const { rows } = await query(
    'INSERT INTO branches (name, address, city) VALUES ($1, $2, $3) RETURNING *',
    [name, address || null, city || null]
  );
  res.status(201).json({ branch: rows[0] });
});

export const listDesignations = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT des.*, d.name AS department_name FROM designations des
     LEFT JOIN departments d ON d.id = des.department_id ORDER BY des.title ASC`
  );
  res.json({ designations: rows });
});

export const createDesignation = asyncHandler(async (req, res) => {
  const { title, departmentId } = z.object({ title: z.string().min(1).max(100), departmentId: z.string().uuid().optional() }).parse(req.body);
  const { rows } = await query(
    'INSERT INTO designations (title, department_id) VALUES ($1, $2) RETURNING *',
    [title, departmentId || null]
  );
  res.status(201).json({ designation: rows[0] });
});

export const listEmploymentTypes = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM employment_types ORDER BY name ASC');
  res.json({ employmentTypes: rows });
});

// --- Employee documents (MinIO-backed, mirrors uploadTaskAttachment in
// projects.controller.js) ---

export const listEmployeeDocuments = asyncHandler(async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM employee_documents WHERE employee_id = $1 ORDER BY uploaded_at DESC',
    [req.params.id]
  );
  res.json({ documents: rows });
});

export const uploadEmployeeDocument = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No file uploaded');
  const { docType } = z.object({ docType: z.string().max(50).optional() }).parse(req.body);

  const objectKey = `hr/employees/${req.params.id}/${Date.now()}-${req.file.originalname}`;
  await uploadBuffer(objectKey, req.file.buffer, req.file.mimetype);

  const { rows } = await query(
    `INSERT INTO employee_documents (employee_id, doc_type, file_name, object_key, mime_type, file_size, uploaded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [req.params.id, docType || 'other', req.file.originalname, objectKey, req.file.mimetype, req.file.size, req.user.id]
  );
  res.status(201).json({ document: rows[0] });
});

export const downloadEmployeeDocument = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM employee_documents WHERE id = $1', [req.params.docId]);
  const doc = rows[0];
  if (!doc) throw new ApiError(404, 'Document not found');

  await streamObjectToResponse(doc.object_key, res, {
    filename: doc.file_name,
    contentType: doc.mime_type || 'application/octet-stream',
  });
});

export const deleteEmployeeDocument = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT object_key FROM employee_documents WHERE id = $1', [req.params.docId]);
  if (!rows[0]) throw new ApiError(404, 'Document not found');

  await query('DELETE FROM employee_documents WHERE id = $1', [req.params.docId]);
  await deleteObject(rows[0].object_key);
  res.status(204).send();
});

// --- Employee timeline ---

export const listEmployeeEvents = asyncHandler(async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM employee_events WHERE employee_id = $1 ORDER BY event_date DESC, created_at DESC',
    [req.params.id]
  );
  res.json({ events: rows });
});

// --- Org chart ---
// Flat list of active-ish employees with just enough shape for the client
// to build a reporting-hierarchy tree itself (grouping by
// reporting_manager_id) — no graph library on either side.

export const getOrgChart = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT e.id, e.name, e.reporting_manager_id, e.status, des.title AS designation_title, d.name AS department_name
     FROM employees e
     LEFT JOIN designations des ON des.id = e.designation_id
     LEFT JOIN departments d ON d.id = e.department_id
     WHERE e.status NOT IN ('offboarded', 'terminated', 'retired')
     ORDER BY e.name ASC`
  );
  res.json({ employees: rows });
});

// --- Leave types / holidays / balances ---

export const listLeaveTypes = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM leave_types ORDER BY name ASC');
  res.json({ leaveTypes: rows });
});

export const createLeaveType = asyncHandler(async (req, res) => {
  const body = z
    .object({
      name: z.string().min(1).max(50),
      annualQuotaDays: z.number().nonnegative().optional().nullable(),
      isPaid: z.boolean().optional(),
      countsTowardsBalance: z.boolean().optional(),
    })
    .parse(req.body);
  const { rows } = await query(
    `INSERT INTO leave_types (name, annual_quota_days, is_paid, counts_towards_balance)
     VALUES ($1, $2, COALESCE($3, true), COALESCE($4, true)) RETURNING *`,
    [body.name, body.annualQuotaDays ?? null, body.isPaid, body.countsTowardsBalance]
  );
  res.status(201).json({ leaveType: rows[0] });
});

export const listHolidays = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM holidays ORDER BY holiday_date ASC');
  res.json({ holidays: rows });
});

export const createHoliday = asyncHandler(async (req, res) => {
  const body = z
    .object({ name: z.string().min(1).max(150), holidayDate: z.string(), region: z.string().max(100).optional() })
    .parse(req.body);
  const { rows } = await query(
    'INSERT INTO holidays (name, holiday_date, region) VALUES ($1, $2, $3) RETURNING *',
    [body.name, body.holidayDate, body.region || null]
  );
  res.status(201).json({ holiday: rows[0] });
});

export const deleteHoliday = asyncHandler(async (req, res) => {
  const { rowCount } = await query('DELETE FROM holidays WHERE id = $1', [req.params.id]);
  if (!rowCount) throw new ApiError(404, 'Holiday not found');
  res.status(204).send();
});

// Computed from approved leaves at read time rather than a stored/accrued
// balance table — see 029_hr_leave_management.sql's comment. A leave
// counts against the current calendar year it starts in; half-day
// requests count as 0.5 days, full requests as their inclusive day-span.
export const getEmployeeLeaveBalance = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT lt.id, lt.name, lt.annual_quota_days, lt.is_paid, lt.counts_towards_balance,
       COALESCE((
         SELECT SUM(CASE WHEN l.is_half_day THEN 0.5 ELSE (l.end_date - l.start_date + 1) END)
         FROM leaves l
         WHERE l.employee_id = $1 AND l.leave_type_id = lt.id AND l.status = 'approved'
           AND EXTRACT(YEAR FROM l.start_date) = EXTRACT(YEAR FROM CURRENT_DATE)
       ), 0) AS used_days
     FROM leave_types lt
     WHERE lt.counts_towards_balance = true
     ORDER BY lt.name ASC`,
    [req.params.id]
  );
  const balances = rows.map((r) => ({
    leaveTypeId: r.id,
    name: r.name,
    allocated: r.annual_quota_days === null ? null : Number(r.annual_quota_days),
    used: Number(r.used_days),
    remaining: r.annual_quota_days === null ? null : Number(r.annual_quota_days) - Number(r.used_days),
    isPaid: r.is_paid,
    countsTowardsBalance: r.counts_towards_balance,
  }));
  res.json({ balances });
});

// --- Shifts ---

export const listShifts = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM shifts ORDER BY name ASC');
  res.json({ shifts: rows });
});

export const createShift = asyncHandler(async (req, res) => {
  const body = z
    .object({ name: z.string().min(1).max(50), startTime: z.string(), endTime: z.string() })
    .parse(req.body);
  const { rows } = await query(
    'INSERT INTO shifts (name, start_time, end_time) VALUES ($1, $2, $3) RETURNING *',
    [body.name, body.startTime, body.endTime]
  );
  res.status(201).json({ shift: rows[0] });
});

// --- Attendance corrections ---
// Same request -> pending -> approve/reject shape as leaves (029), kept
// symmetric across HR sub-modules rather than inventing a different flow.

const correctionSchema = z.object({
  employeeId: z.string().uuid(),
  workDate: z.string(),
  requestedCheckIn: z.string().optional(),
  requestedCheckOut: z.string().optional(),
  reason: z.string().min(1),
});

export const requestAttendanceCorrection = asyncHandler(async (req, res) => {
  const body = correctionSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO attendance_corrections (employee_id, work_date, requested_check_in, requested_check_out, reason, created_by)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [
      body.employeeId,
      body.workDate,
      body.requestedCheckIn || null,
      body.requestedCheckOut || null,
      body.reason,
      req.user.id,
    ]
  );
  res.status(201).json({ correction: rows[0] });
});

export const listAttendanceCorrections = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT c.*, e.name AS employee_name FROM attendance_corrections c
     JOIN employees e ON e.id = c.employee_id
     ORDER BY c.created_at DESC`
  );
  res.json({ corrections: rows });
});

export const updateAttendanceCorrectionStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['approved', 'rejected']) }).parse(req.body);

  const { rows: existing } = await query('SELECT * FROM attendance_corrections WHERE id = $1', [req.params.id]);
  const correction = existing[0];
  if (!correction) throw new ApiError(404, 'Correction request not found');
  if (correction.status !== 'pending') throw new ApiError(409, 'This request has already been resolved.');

  const updated = await withTransaction(async (client) => {
    const { rows } = await client.query(
      'UPDATE attendance_corrections SET status = $2, resolved_at = now() WHERE id = $1 RETURNING *',
      [req.params.id, status]
    );
    const updated = rows[0];

    if (status === 'approved') {
      // Same ON CONFLICT upsert shape checkIn uses — a correction can
      // create the day's attendance row if none exists yet (the point of
      // "manual entry" for a missed punch), not just adjust an existing one.
      await client.query(
        `INSERT INTO attendance (employee_id, work_date, check_in, check_out)
         VALUES ($1, $2, $3::date + $4::time, $3::date + $5::time)
         ON CONFLICT (employee_id, work_date) DO UPDATE SET
           check_in = COALESCE($3::date + $4::time, attendance.check_in),
           check_out = COALESCE($3::date + $5::time, attendance.check_out)`,
        [updated.employee_id, updated.work_date, updated.work_date, updated.requested_check_in, updated.requested_check_out]
      );
    }
    return updated;
  });

  res.json({ correction: updated });
});

// --- Attendance report ---
// Returns day-level rows (not just aggregates) so the same endpoint can
// feed Phase 43's heatmap chart later without changing shape. Lateness is
// only computed for shifts where start_time < end_time — the seeded Night
// shift wraps past midnight, and getting that wraparound math wrong would
// be worse than just not flagging it (documented limitation).

export const getAttendanceReport = asyncHandler(async (req, res) => {
  const { startDate, endDate, employeeId } = z
    .object({ startDate: z.string(), endDate: z.string(), employeeId: z.string().uuid().optional() })
    .parse(req.query);

  // is_late/is_early computed entirely in SQL (::time extraction), not by
  // pulling check_in/check_out into JS and calling .getHours() — that
  // reinterprets the same instant using the Node process's local
  // timezone instead of Postgres's, and the two can disagree (caught live:
  // a 17:00 checkout against an 18:00 shift end came back "not early"
  // because the server's local zone shifted the extracted hour). Keeping
  // the comparison inside the same Postgres session as the data avoids
  // that entirely, regardless of what timezone either side runs in.
  const { rows } = await query(
    `SELECT a.id, a.employee_id, e.name AS employee_name, a.work_date, a.check_in, a.check_out,
       s.name AS shift_name,
       CASE WHEN s.start_time < s.end_time AND a.check_in IS NOT NULL
            THEN (a.check_in::time > s.start_time) END AS is_late,
       CASE WHEN s.start_time < s.end_time AND a.check_out IS NOT NULL
            THEN (a.check_out::time < s.end_time) END AS is_early
     FROM attendance a
     JOIN employees e ON e.id = a.employee_id
     LEFT JOIN shifts s ON s.id = e.shift_id
     WHERE a.work_date BETWEEN $1 AND $2 AND ($3::uuid IS NULL OR a.employee_id = $3)
     ORDER BY a.work_date DESC, e.name ASC`,
    [startDate, endDate, employeeId || null]
  );

  const days = rows.map((r) => ({
    id: r.id,
    employeeId: r.employee_id,
    employeeName: r.employee_name,
    workDate: r.work_date,
    checkIn: r.check_in,
    checkOut: r.check_out,
    shiftName: r.shift_name,
    isLate: r.is_late,
    isEarly: r.is_early,
  }));

  const summaryByEmployee = new Map();
  for (const d of days) {
    if (!summaryByEmployee.has(d.employeeId)) {
      summaryByEmployee.set(d.employeeId, { employeeId: d.employeeId, employeeName: d.employeeName, present: 0, late: 0, early: 0 });
    }
    const s = summaryByEmployee.get(d.employeeId);
    if (d.checkIn) s.present += 1;
    if (d.isLate) s.late += 1;
    if (d.isEarly) s.early += 1;
  }

  res.json({ days, summary: Array.from(summaryByEmployee.values()) });
});

// --- Salary components & per-employee structure ---

export const listSalaryComponents = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM salary_components ORDER BY component_type ASC, name ASC');
  res.json({ salaryComponents: rows });
});

export const createSalaryComponent = asyncHandler(async (req, res) => {
  const body = z
    .object({
      name: z.string().min(1).max(100),
      componentType: z.enum(['earning', 'deduction']),
      calculation: z.enum(['fixed', 'percent_of_basic']).optional(),
    })
    .parse(req.body);
  const { rows } = await query(
    'INSERT INTO salary_components (name, component_type, calculation) VALUES ($1, $2, COALESCE($3, \'fixed\')) RETURNING *',
    [body.name, body.componentType, body.calculation]
  );
  res.status(201).json({ salaryComponent: rows[0] });
});

export const getEmployeeSalaryStructure = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT ess.*, sc.name AS component_name, sc.component_type, sc.calculation
     FROM employee_salary_structure ess
     JOIN salary_components sc ON sc.id = ess.salary_component_id
     WHERE ess.employee_id = $1
     ORDER BY sc.component_type ASC, sc.name ASC`,
    [req.params.id]
  );
  res.json({ structure: rows });
});

// Replace-all semantics — a salary structure is edited as a complete set,
// not incrementally, so the client always sends the full list it wants.
export const setEmployeeSalaryStructure = asyncHandler(async (req, res) => {
  const { components } = z
    .object({
      components: z.array(z.object({ salaryComponentId: z.string().uuid(), amount: z.number() })),
    })
    .parse(req.body);

  await withTransaction(async (client) => {
    await client.query('DELETE FROM employee_salary_structure WHERE employee_id = $1', [req.params.id]);
    for (const c of components) {
      await client.query(
        'INSERT INTO employee_salary_structure (employee_id, salary_component_id, amount) VALUES ($1, $2, $3)',
        [req.params.id, c.salaryComponentId, c.amount]
      );
    }
  });

  const { rows } = await query(
    `SELECT ess.*, sc.name AS component_name, sc.component_type, sc.calculation
     FROM employee_salary_structure ess
     JOIN salary_components sc ON sc.id = ess.salary_component_id
     WHERE ess.employee_id = $1
     ORDER BY sc.component_type ASC, sc.name ASC`,
    [req.params.id]
  );
  res.json({ structure: rows });
});

// --- Reimbursements ---
// Same request -> pending -> approve/reject shape as leaves/corrections.

// amount uses z.coerce.number() rather than z.number() — this endpoint is
// posted as multipart/form-data (to carry the optional receipt file), and
// multer always delivers non-file fields as strings, so a plain z.number()
// rejects every request with an uncaught ZodError (surfaced to the client
// as an unhelpful generic 500 — see errorHandler.js, which only special-
// cases ApiError).
const reimbursementSchema = z.object({
  employeeId: z.string().uuid(),
  category: z.enum(['travel', 'food', 'fuel', 'medical', 'internet', 'other']).optional(),
  description: z.string().min(1).max(200),
  amount: z.coerce.number().positive(),
  spentOn: z.string().optional(),
});

export const requestReimbursement = asyncHandler(async (req, res) => {
  const body = reimbursementSchema.parse(req.body);
  let receiptObjectKey = null;
  if (req.file) {
    receiptObjectKey = `hr/reimbursements/${Date.now()}-${req.file.originalname}`;
    await uploadBuffer(receiptObjectKey, req.file.buffer, req.file.mimetype);
  }

  const { rows } = await query(
    `INSERT INTO reimbursements (employee_id, category, description, amount, receipt_object_key, spent_on, created_by)
     VALUES ($1, $2, $3, $4, $5, COALESCE($6, CURRENT_DATE), $7) RETURNING *`,
    [body.employeeId, body.category || 'other', body.description, body.amount, receiptObjectKey, body.spentOn || null, req.user.id]
  );
  res.status(201).json({ reimbursement: rows[0] });
});

export const listReimbursements = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT r.*, e.name AS employee_name FROM reimbursements r
     JOIN employees e ON e.id = r.employee_id
     ORDER BY r.created_at DESC`
  );
  res.json({ reimbursements: rows });
});

export const downloadReimbursementReceipt = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM reimbursements WHERE id = $1', [req.params.id]);
  const reimbursement = rows[0];
  if (!reimbursement || !reimbursement.receipt_object_key) throw new ApiError(404, 'No receipt on file for this claim');

  await streamObjectToResponse(reimbursement.receipt_object_key, res, {
    filename: `receipt-${reimbursement.id.slice(0, 8)}`,
    contentType: 'application/octet-stream',
  });
});

export const updateReimbursementStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['approved', 'rejected']) }).parse(req.body);

  const { rows: existing } = await query(
    `SELECT r.*, e.name AS employee_name FROM reimbursements r JOIN employees e ON e.id = r.employee_id WHERE r.id = $1`,
    [req.params.id]
  );
  const reimbursement = existing[0];
  if (!reimbursement) throw new ApiError(404, 'Reimbursement not found');
  if (reimbursement.status !== 'pending') throw new ApiError(409, 'This claim has already been resolved.');

  const updated = await withTransaction(async (client) => {
    if (status === 'approved') {
      const { rows: expenseRows } = await client.query(
        `INSERT INTO expenses (category, description, amount, spent_on, created_by)
         VALUES ('other', $1, $2, $3, $4) RETURNING id`,
        [
          `Reimbursement — ${reimbursement.employee_name}: ${reimbursement.description}`,
          reimbursement.amount,
          reimbursement.spent_on,
          req.user.id,
        ]
      );
      const { rows } = await client.query(
        'UPDATE reimbursements SET status = $2, expense_id = $3 WHERE id = $1 RETURNING *',
        [req.params.id, status, expenseRows[0].id]
      );
      return rows[0];
    }
    const { rows } = await client.query('UPDATE reimbursements SET status = $2 WHERE id = $1 RETURNING *', [
      req.params.id,
      status,
    ]);
    return rows[0];
  });

  res.json({ reimbursement: updated });
});

// --- Bank transfer export ---

function csvField(value) {
  const str = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export const exportPayrollBankTransfer = asyncHandler(async (req, res) => {
  const { rows: runRows } = await query('SELECT * FROM payroll_runs WHERE id = $1', [req.params.id]);
  const run = runRows[0];
  if (!run) throw new ApiError(404, 'Payroll run not found');

  const { rows } = await query(
    `SELECT e.name, e.employee_code, e.bank_name, e.bank_account_number, e.bank_ifsc, p.net_pay
     FROM payslips p JOIN employees e ON e.id = p.employee_id
     WHERE p.payroll_run_id = $1 ORDER BY e.name ASC`,
    [req.params.id]
  );

  const header = ['Employee Code', 'Name', 'Bank Name', 'Account Number', 'IFSC', 'Net Pay'];
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push(
      [csvField(r.employee_code), csvField(r.name), csvField(r.bank_name), csvField(r.bank_account_number), csvField(r.bank_ifsc), csvField(r.net_pay)].join(
        ','
      )
    );
  }

  const filename = `bank-transfer-${MONTH_NAMES[run.period_month - 1]}-${run.period_year}.csv`;
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(lines.join('\n'));
});
