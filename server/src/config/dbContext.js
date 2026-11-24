import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * The organization the current request (or AI tool call) acts for, so the
 * database layer can enforce row-level security on the organization-isolated
 * tables (HR, recruitment, assets, expenses — see migration 100). Set by
 * requireAuth for every authenticated request and by runWithToolContext for
 * the assistant's tools. No organization = unscoped, as before (super admin
 * platform view, background jobs).
 */
const storage = new AsyncLocalStorage();

export function runWithDbOrg(orgId, fn) {
  return storage.run({ orgId: orgId || null }, fn);
}

export function currentDbOrg() {
  return storage.getStore()?.orgId || null;
}

/** Tables protected by row-level security (migration 100). */
export const ISOLATED_TABLES = [
  'employees', 'departments', 'branches', 'designations', 'employment_types', 'shifts', 'leave_types', 'salary_components', 'holidays',
  'attendance', 'attendance_corrections', 'leaves', 'payroll_runs', 'payslips', 'payslip_items', 'reimbursements', 'employee_documents',
  'employee_events', 'employee_salary_structure', 'employee_goals', 'performance_reviews', 'onboarding_tasks', 'job_openings', 'candidates',
  'interviews', 'interview_feedback', 'company_assets', 'asset_allocations', 'expenses',
];
export const TOUCHES_ISOLATED = new RegExp(`\\b(${ISOLATED_TABLES.join('|')})\\b`, 'i');
