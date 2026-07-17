import { query } from '../../config/db.js';

async function findEmployeeByName(name) {
  const { rows } = await query(
    `SELECT e.*, des.title AS designation_title, d.name AS department_name, m.name AS reporting_manager_name
     FROM employees e
     LEFT JOIN designations des ON des.id = e.designation_id
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN employees m ON m.id = e.reporting_manager_id
     WHERE e.name ILIKE $1 ORDER BY e.created_at DESC LIMIT 1`,
    [`%${name}%`]
  );
  return rows[0];
}

/** @type {import('./types.js').ToolDefinition[]} */
export const hrTools = [
  {
    name: 'get_employee_profile',
    module: 'hr',
    description: 'Look up an employee\'s profile by name — role, department, manager, status, and join date.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: 'Employee name or partial name' } },
      required: ['name'],
    },
    handler: async (args) => {
      const employee = await findEmployeeByName(args.name);
      if (!employee) return { content: `I couldn't find an employee matching "${args.name}".` };
      const parts = [
        `${employee.name} (${employee.employee_code || 'no code'})`,
        employee.designation_title ? `${employee.designation_title}` : null,
        employee.department_name ? `in ${employee.department_name}` : null,
        employee.reporting_manager_name ? `reporting to ${employee.reporting_manager_name}` : null,
      ].filter(Boolean);
      return {
        content: `${parts.join(', ')}. Status: ${employee.status}. Joined ${new Date(employee.joined_on).toLocaleDateString('en-IN')}.`,
        meta: { kind: 'employee_profile', navigate: '/hr', employee },
      };
    },
  },
  {
    name: 'list_employees_by_department',
    module: 'hr',
    description: 'List all employees in a given department.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: { department: { type: 'string', description: 'Department name or partial name' } },
      required: ['department'],
    },
    handler: async (args) => {
      const { rows } = await query(
        `SELECT e.name, des.title AS designation_title FROM employees e
         JOIN departments d ON d.id = e.department_id
         LEFT JOIN designations des ON des.id = e.designation_id
         WHERE d.name ILIKE $1 AND e.status NOT IN ('offboarded', 'terminated', 'retired')
         ORDER BY e.name ASC`,
        [`%${args.department}%`]
      );
      if (rows.length === 0) return { content: `No employees found in a department matching "${args.department}".` };
      const lines = rows.map((r) => `- ${r.name}${r.designation_title ? ` (${r.designation_title})` : ''}`).join('\n');
      return { content: `${rows.length} employee(s):\n${lines}`, meta: { kind: 'employee_list', employees: rows } };
    },
  },
  {
    name: 'list_employees_on_probation_ending',
    module: 'hr',
    description: 'List employees whose probation period ends within a given number of days (defaults to 30, i.e. "this month").',
    destructive: false,
    parameters: {
      type: 'object',
      properties: { withinDays: { type: 'number', description: 'Look-ahead window in days, default 30' } },
    },
    handler: async (args) => {
      const days = args.withinDays || 30;
      const { rows } = await query(
        `SELECT name, probation_end_date FROM employees
         WHERE probation_end_date IS NOT NULL
           AND probation_end_date BETWEEN CURRENT_DATE AND CURRENT_DATE + $1::int
           AND status = 'probation'
         ORDER BY probation_end_date ASC`,
        [days]
      );
      if (rows.length === 0) return { content: `No employees have probation ending in the next ${days} days.` };
      const lines = rows
        .map((r) => `- ${r.name} (ends ${new Date(r.probation_end_date).toLocaleDateString('en-IN')})`)
        .join('\n');
      return { content: `${rows.length} employee(s) with probation ending soon:\n${lines}`, meta: { kind: 'employee_list', employees: rows } };
    },
  },
  {
    name: 'list_employees_on_leave_today',
    module: 'hr',
    description: 'List employees who are on approved leave today.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async () => {
      const { rows } = await query(
        `SELECT e.name, l.start_date, l.end_date, l.reason FROM leaves l
         JOIN employees e ON e.id = l.employee_id
         WHERE l.status = 'approved' AND CURRENT_DATE BETWEEN l.start_date AND l.end_date
         ORDER BY e.name ASC`
      );
      if (rows.length === 0) return { content: 'No employees are on leave today.' };
      const lines = rows.map((r) => `- ${r.name}${r.reason ? ` (${r.reason})` : ''}`).join('\n');
      return { content: `${rows.length} employee(s) on leave today:\n${lines}`, meta: { kind: 'employee_list', employees: rows } };
    },
  },
  {
    name: 'get_employee_leave_balance',
    module: 'hr',
    description: "Look up an employee's leave balance (allocated, used, and remaining days) by leave type for the current year.",
    destructive: false,
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: 'Employee name or partial name' } },
      required: ['name'],
    },
    handler: async (args) => {
      const employee = await findEmployeeByName(args.name);
      if (!employee) return { content: `I couldn't find an employee matching "${args.name}".` };

      const { rows } = await query(
        `SELECT lt.name, lt.annual_quota_days,
           COALESCE((
             SELECT SUM(CASE WHEN l.is_half_day THEN 0.5 ELSE (l.end_date - l.start_date + 1) END)
             FROM leaves l
             WHERE l.employee_id = $1 AND l.leave_type_id = lt.id AND l.status = 'approved'
               AND EXTRACT(YEAR FROM l.start_date) = EXTRACT(YEAR FROM CURRENT_DATE)
           ), 0) AS used_days
         FROM leave_types lt
         WHERE lt.counts_towards_balance = true
         ORDER BY lt.name ASC`,
        [employee.id]
      );
      if (rows.length === 0) return { content: `${employee.name} has no trackable leave types configured.` };

      const lines = rows.map((r) => {
        const allocated = r.annual_quota_days === null ? null : Number(r.annual_quota_days);
        const used = Number(r.used_days);
        const remaining = allocated === null ? null : allocated - used;
        return `- ${r.name}: ${allocated === null ? `${used} used (no fixed quota)` : `${remaining} of ${allocated} days remaining`}`;
      });
      return {
        content: `${employee.name}'s leave balance this year:\n${lines.join('\n')}`,
        meta: { kind: 'leave_balance', employeeId: employee.id, balances: rows },
      };
    },
  },
  {
    name: 'get_employee_attendance_summary',
    module: 'hr',
    description: "Report an employee's attendance: how many days present and how many late check-ins over a recent window.",
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Employee name or partial name' },
        days: { type: 'number', description: 'Look-back window in days, default 30' },
      },
      required: ['name'],
    },
    handler: async (args) => {
      const employee = await findEmployeeByName(args.name);
      if (!employee) return { content: `I couldn't find an employee matching "${args.name}".` };

      const days = args.days || 30;
      // is_late computed in SQL (::time), not JS Date.getHours() — the
      // latter reinterprets the timestamp using Node's local timezone
      // rather than Postgres's, which can silently disagree with the
      // timezone the check-in was stored under (see getAttendanceReport's
      // comment in hr.controller.js for the live bug this avoids).
      const { rows } = await query(
        `SELECT a.check_in,
           CASE WHEN s.start_time < s.end_time AND a.check_in IS NOT NULL
                THEN (a.check_in::time > s.start_time) END AS is_late
         FROM attendance a
         LEFT JOIN shifts s ON s.id = $2
         WHERE a.employee_id = $1 AND a.work_date >= CURRENT_DATE - $3::int`,
        [employee.id, employee.shift_id, days]
      );

      const present = rows.filter((r) => r.check_in).length;
      const late = rows.filter((r) => r.is_late).length;

      return {
        content: `${employee.name} was present ${present} of the last ${days} days, with ${late} late check-in(s).`,
        meta: { kind: 'attendance_summary', employeeId: employee.id, present, late, days },
      };
    },
  },
  {
    name: 'get_employee_salary_breakdown',
    module: 'hr',
    description: "Look up an employee's configured salary structure (earning/deduction components), or report they're on a flat monthly salary if none is configured.",
    destructive: false,
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: 'Employee name or partial name' } },
      required: ['name'],
    },
    handler: async (args) => {
      const employee = await findEmployeeByName(args.name);
      if (!employee) return { content: `I couldn't find an employee matching "${args.name}".` };

      const { rows } = await query(
        `SELECT sc.name, sc.component_type, sc.calculation, ess.amount
         FROM employee_salary_structure ess
         JOIN salary_components sc ON sc.id = ess.salary_component_id
         WHERE ess.employee_id = $1
         ORDER BY sc.component_type ASC, sc.name ASC`,
        [employee.id]
      );

      if (rows.length === 0) {
        return {
          content: `${employee.name} has no salary structure configured — paid a flat monthly salary of ₹${Number(employee.monthly_salary || 0).toLocaleString('en-IN')}.`,
          meta: { kind: 'salary_breakdown', employeeId: employee.id, components: [] },
        };
      }

      const lines = rows.map((r) => {
        const suffix = r.calculation === 'percent_of_basic' ? `${r.amount}% of Basic` : `₹${Number(r.amount).toLocaleString('en-IN')}`;
        return `- ${r.name} (${r.component_type}): ${suffix}`;
      });
      return {
        content: `${employee.name}'s salary structure:\n${lines.join('\n')}`,
        meta: { kind: 'salary_breakdown', employeeId: employee.id, components: rows },
      };
    },
  },
  {
    name: 'list_open_job_openings',
    module: 'hr',
    description: 'List currently open job openings, with candidate counts.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async () => {
      const { rows } = await query(
        `SELECT jo.title, jo.openings_count, d.name AS department_name,
           (SELECT COUNT(*)::int FROM candidates c WHERE c.job_opening_id = jo.id) AS candidate_count
         FROM job_openings jo
         LEFT JOIN departments d ON d.id = jo.department_id
         WHERE jo.status = 'open'
         ORDER BY jo.created_at DESC`
      );
      if (rows.length === 0) return { content: 'No open job openings right now.' };
      const lines = rows.map(
        (r) => `- ${r.title}${r.department_name ? ` (${r.department_name})` : ''}: ${r.candidate_count} candidate(s), ${r.openings_count} opening(s)`
      );
      return { content: `${rows.length} open job opening(s):\n${lines.join('\n')}`, meta: { kind: 'job_openings', openings: rows } };
    },
  },
  {
    name: 'get_candidate_pipeline_summary',
    module: 'hr',
    description: 'Report how many candidates are at each pipeline stage (applied/screening/interview/offer/hired/rejected), optionally for one job opening.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: { jobOpeningTitle: { type: 'string', description: 'Optional job opening title or partial title to filter to' } },
    },
    handler: async (args) => {
      const { rows } = await query(
        `SELECT c.status, COUNT(*)::int AS count
         FROM candidates c
         JOIN job_openings jo ON jo.id = c.job_opening_id
         WHERE ($1::text IS NULL OR jo.title ILIKE $1)
         GROUP BY c.status`,
        [args.jobOpeningTitle ? `%${args.jobOpeningTitle}%` : null]
      );
      if (rows.length === 0) return { content: 'No candidates found.' };
      const lines = rows.map((r) => `- ${r.status}: ${r.count}`);
      return { content: `Candidate pipeline:\n${lines.join('\n')}`, meta: { kind: 'pipeline_summary', stages: rows } };
    },
  },
  {
    name: 'get_employee_performance_summary',
    module: 'hr',
    description: "Report an employee's latest finalized performance review (rating, recommendation) and how many open goals they have.",
    destructive: false,
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: 'Employee name or partial name' } },
      required: ['name'],
    },
    handler: async (args) => {
      const employee = await findEmployeeByName(args.name);
      if (!employee) return { content: `I couldn't find an employee matching "${args.name}".` };

      const { rows: reviewRows } = await query(
        `SELECT review_period, review_type, rating, recommendation FROM performance_reviews
         WHERE employee_id = $1 AND status = 'finalized'
         ORDER BY created_at DESC LIMIT 1`,
        [employee.id]
      );
      const { rows: goalRows } = await query(
        `SELECT COUNT(*)::int AS open_count FROM employee_goals
         WHERE employee_id = $1 AND status IN ('not_started', 'in_progress', 'at_risk')`,
        [employee.id]
      );

      const latest = reviewRows[0];
      const reviewLine = latest
        ? `Latest finalized review (${latest.review_period}, ${latest.review_type}): ${latest.rating || 'unrated'}/5, recommendation: ${latest.recommendation}.`
        : 'No finalized performance review on record.';
      const goalLine = `${goalRows[0].open_count} open goal(s).`;

      return {
        content: `${employee.name} — ${reviewLine} ${goalLine}`,
        meta: { kind: 'performance_summary', employeeId: employee.id, latestReview: latest || null, openGoals: goalRows[0].open_count },
      };
    },
  },
  {
    name: 'get_employee_assets',
    module: 'hr',
    description: "List the company assets (laptop, ID card, etc.) currently assigned to an employee.",
    destructive: false,
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: 'Employee name or partial name' } },
      required: ['name'],
    },
    handler: async (args) => {
      const employee = await findEmployeeByName(args.name);
      if (!employee) return { content: `I couldn't find an employee matching "${args.name}".` };

      const { rows } = await query(
        `SELECT a.asset_tag, a.category, a.name
         FROM asset_allocations alloc
         JOIN company_assets a ON a.id = alloc.asset_id
         WHERE alloc.employee_id = $1 AND alloc.returned_date IS NULL
         ORDER BY alloc.assigned_date DESC`,
        [employee.id]
      );
      if (rows.length === 0) return { content: `${employee.name} has no company assets currently assigned.` };
      const lines = rows.map((r) => `- ${r.asset_tag}: ${r.name} (${r.category})`);
      return { content: `${employee.name}'s assigned assets:\n${lines.join('\n')}`, meta: { kind: 'employee_assets', employeeId: employee.id, assets: rows } };
    },
  },
  {
    name: 'list_open_hr_tickets',
    module: 'hr',
    description: 'List open or in-progress HR help desk tickets (policy questions, IT requests, payroll queries, asset requests, complaints), grouped by category.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async () => {
      const { rows } = await query(
        `SELECT t.category, COUNT(*)::int AS count
         FROM support_tickets t
         WHERE t.category != 'general' AND t.status IN ('open', 'in_progress')
         GROUP BY t.category
         ORDER BY count DESC`
      );
      if (rows.length === 0) return { content: 'No open HR help desk tickets right now.' };
      const lines = rows.map((r) => `- ${r.category.replace('hr_', '')}: ${r.count}`);
      return { content: `Open HR tickets by category:\n${lines.join('\n')}`, meta: { kind: 'hr_ticket_summary', categories: rows } };
    },
  },
];
