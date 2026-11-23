import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { isSuperAdmin, getEffectiveOrganizationId } from '../services/permissions.service.js';

// Every added field below is a real, directly computable query against
// tables this app already has, following the same "one aggregation
// endpoint, no fabricated metrics" discipline as getHrDashboard. No new
// role gate — this endpoint has always returned company-wide revenue
// to every logged-in user regardless of role, so these follow that same
// existing precedent rather than introducing a new one.
export const getDashboardSummary = asyncHandler(async (req, res) => {
  const [
    revenue,
    pendingPayments,
    todaysMeetings,
    activeProjects,
    notifications,
    openDeals,
    pendingLeaves,
    pendingCorrections,
    pendingReimbursements,
    metaLeadsToday,
    metaSpendToday,
    whatsappPendingDrafts,
    whatsappFailedRecent,
    whatsappAccount,
    overdueInvoices,
    overdueProjects,
    overdueTasks,
    pendingQuotations,
    staleLeads,
    openSupportTickets,
    servicePricingPriced,
    servicePricingTotal,
    openJobOpenings,
  ] = await Promise.all([
    query(`SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE status = 'paid'`),
    query(`SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM payments WHERE status = 'pending'`),
    query(`SELECT COUNT(*) AS count FROM meetings WHERE scheduled_at::date = CURRENT_DATE`),
    query(`SELECT COUNT(*) AS count FROM projects WHERE status = 'active'`),
    query(
      `SELECT id, title, body, is_read, created_at FROM notifications
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`,
      [req.user.id]
    ),
    query(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(d.value), 0) AS total_value
       FROM deals d JOIN pipeline_stages s ON s.id = d.stage_id
       WHERE s.is_won = false AND s.is_lost = false`
    ),
    query(`SELECT COUNT(*)::int AS count FROM leaves WHERE status = 'pending'`),
    query(`SELECT COUNT(*)::int AS count FROM attendance_corrections WHERE status = 'pending'`),
    query(`SELECT COUNT(*)::int AS count FROM reimbursements WHERE status = 'pending'`),
    // COALESCE(created_time, synced_at) matches metaReports.service.js's
    // own "today" convention elsewhere, so this number agrees with the
    // Meta Ads tab rather than drifting from it via a different definition.
    query(`SELECT COUNT(*)::int AS count FROM meta_leads WHERE COALESCE(created_time, synced_at)::date = CURRENT_DATE`),
    query(`SELECT COALESCE(SUM(spend), 0) AS total FROM meta_campaign_insights WHERE date = CURRENT_DATE`),
    query(`SELECT COUNT(*)::int AS count FROM whatsapp_web_pending_actions WHERE status = 'pending'`),
    // Surfaced here specifically because of a real incident: a WhatsApp
    // billing/delivery failure sat completely invisible until someone
    // went looking — this is the one place a CEO glancing at the
    // dashboard would now actually see it.
    query(
      `SELECT COUNT(*)::int AS count FROM whatsapp_web_messages WHERE status = 'failed' AND created_at > now() - interval '24 hours'`
    ),
    // Whichever connected account is marked the automation default is
    // the one everything (auto-reply, welcome messages, quotations)
    // actually depends on — if there's no automation-default account,
    // fall back to the most recently connected one so this never comes
    // back empty just because that flag hasn't been set yet.
    query(
      `SELECT label, status, phone_number FROM whatsapp_web_accounts
       ORDER BY is_automation_default DESC, connected_at DESC NULLS LAST LIMIT 1`
    ),
    // Same "unpaid or overdue, not soft-deleted" definition ceoMode
    // .service.js's AI-digest query uses, just also excluding trashed
    // rows (a real gap in that older query — trashed invoices shouldn't
    // count toward an outstanding-money total).
    query(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(total_amount), 0) AS total FROM invoices
       WHERE status IN ('unpaid', 'overdue') AND deleted_at IS NULL`
    ),
    query(
      `SELECT COUNT(*)::int AS count FROM projects
       WHERE due_date < CURRENT_DATE AND status NOT IN ('completed', 'cancelled') AND deleted_at IS NULL`
    ),
    query(
      `SELECT COUNT(*)::int AS count FROM tasks
       WHERE due_date < CURRENT_DATE AND status != 'done' AND deleted_at IS NULL`
    ),
    query(`SELECT COUNT(*)::int AS count FROM proposals WHERE status IN ('draft', 'sent') AND deleted_at IS NULL`),
    query(
      `SELECT COUNT(*)::int AS count FROM clients
       WHERE status = 'lead' AND created_at < now() - interval '3 days' AND deleted_at IS NULL`
    ),
    query(
      `SELECT COUNT(*)::int AS count, COUNT(*) FILTER (WHERE priority = 'urgent')::int AS urgent
       FROM support_tickets WHERE status IN ('open', 'in_progress') AND deleted_at IS NULL`
    ),
    // How many of the AI quotation engine's rate-card entries actually
    // have a real price set — see 061_seed_service_rate_cards.sql, every
    // row starts at price=NULL on purpose. Surfaced because it's a real
    // operational blocker: the WhatsApp AI cannot generate a usable
    // quotation for a service with no price here, no matter how well
    // everything else in that pipeline works.
    query(`SELECT COUNT(*)::int AS priced, COUNT(*) FILTER (WHERE is_active)::int AS active FROM service_rate_cards WHERE price IS NOT NULL`),
    query(`SELECT COUNT(*)::int AS total FROM service_rate_cards`),
    query(`SELECT COUNT(*)::int AS count FROM job_openings WHERE status = 'open'`),
  ]);

  res.json({
    revenue: Number(revenue.rows[0].total),
    pendingPayments: {
      total: Number(pendingPayments.rows[0].total),
      count: Number(pendingPayments.rows[0].count),
    },
    todaysMeetings: Number(todaysMeetings.rows[0].count),
    activeProjects: Number(activeProjects.rows[0].count),
    notifications: notifications.rows,
    openDeals: {
      count: openDeals.rows[0].count,
      totalValue: Number(openDeals.rows[0].total_value),
    },
    pendingApprovals: {
      leaves: pendingLeaves.rows[0].count,
      corrections: pendingCorrections.rows[0].count,
      reimbursements: pendingReimbursements.rows[0].count,
    },
    metaAdsToday: {
      leads: metaLeadsToday.rows[0].count,
      spend: Number(metaSpendToday.rows[0].total),
    },
    whatsapp: {
      pendingDrafts: whatsappPendingDrafts.rows[0].count,
      failedLast24h: whatsappFailedRecent.rows[0].count,
      connected: whatsappAccount.rows[0]?.status === 'connected',
      accountLabel: whatsappAccount.rows[0]?.label || null,
      accountStatus: whatsappAccount.rows[0]?.status || 'none',
    },
    overdueInvoices: {
      count: overdueInvoices.rows[0].count,
      total: Number(overdueInvoices.rows[0].total),
    },
    overdueProjects: overdueProjects.rows[0].count,
    overdueTasks: overdueTasks.rows[0].count,
    pendingQuotations: pendingQuotations.rows[0].count,
    staleLeads: staleLeads.rows[0].count,
    openSupportTickets: {
      count: openSupportTickets.rows[0].count,
      urgent: openSupportTickets.rows[0].urgent,
    },
    servicePricing: {
      priced: servicePricingPriced.rows[0].priced,
      total: servicePricingTotal.rows[0].total,
    },
    openJobOpenings: openJobOpenings.rows[0].count,
  });
});

// HR Dashboard (Phase 43): one aggregation endpoint for the HR Dashboard
// tab. Every number here is a real, directly computable query against
// tables built in Phases 35-42 -- no new tables, no fabricated metrics.
// Notably absent: an "employee satisfaction score" (no survey/pulse-check
// mechanism exists anywhere in this app to source one from) and a rolling
// 12-month attrition rate (would need parsing employee_events descriptions
// for status-change dates, which is fragile) -- attritionRate below is
// deliberately an honest all-time ratio instead.
export const getHrDashboard = asyncHandler(async (req, res) => {
  const [
    headcountResult,
    newJoinersResult,
    onLeaveTodayResult,
    attendanceTodayResult,
    birthdaysResult,
    anniversariesResult,
    holidaysResult,
    openJobOpeningsResult,
    pendingLeavesResult,
    pendingCorrectionsResult,
    pendingReimbursementsResult,
    lastPayrollRunResult,
    departmentDistributionResult,
    genderDistributionResult,
    employeeGrowthResult,
    attritionResult,
    salaryAnalyticsResult,
  ] = await Promise.all([
    query(
      `SELECT COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status = 'active')::int AS active
       FROM employees`
    ),
    query(
      `SELECT COUNT(*)::int AS count FROM employees
       WHERE date_trunc('month', joined_on) = date_trunc('month', CURRENT_DATE)`
    ),
    query(
      `SELECT COUNT(DISTINCT employee_id)::int AS count FROM leaves
       WHERE status = 'approved' AND CURRENT_DATE BETWEEN start_date AND end_date`
    ),
    // is_late computed entirely in SQL (::time extraction), same reasoning
    // as getAttendanceReport in hr.controller.js -- avoids the JS-vs-SQL
    // timezone mismatch already found and fixed in that phase.
    query(
      `SELECT COUNT(*)::int AS checked_in,
         COUNT(*) FILTER (
           WHERE s.start_time < s.end_time AND a.check_in::time > s.start_time
         )::int AS late_count
       FROM attendance a
       LEFT JOIN employees e ON e.id = a.employee_id
       LEFT JOIN shifts s ON s.id = e.shift_id
       WHERE a.work_date = CURRENT_DATE AND a.check_in IS NOT NULL`
    ),
    query(
      `SELECT id, name, dob FROM employees
       WHERE dob IS NOT NULL AND status = 'active'
         AND (EXTRACT(DOY FROM (dob + ((EXTRACT(YEAR FROM CURRENT_DATE) - EXTRACT(YEAR FROM dob)) || ' years')::interval))
              - EXTRACT(DOY FROM CURRENT_DATE)) BETWEEN 0 AND 7
       ORDER BY (EXTRACT(DOY FROM (dob + ((EXTRACT(YEAR FROM CURRENT_DATE) - EXTRACT(YEAR FROM dob)) || ' years')::interval)) - EXTRACT(DOY FROM CURRENT_DATE)) ASC`
    ),
    query(
      `SELECT id, name, joined_on FROM employees
       WHERE joined_on IS NOT NULL AND status = 'active'
         AND EXTRACT(YEAR FROM CURRENT_DATE) - EXTRACT(YEAR FROM joined_on) >= 1
         AND (EXTRACT(DOY FROM (joined_on + ((EXTRACT(YEAR FROM CURRENT_DATE) - EXTRACT(YEAR FROM joined_on)) || ' years')::interval))
              - EXTRACT(DOY FROM CURRENT_DATE)) BETWEEN 0 AND 7
       ORDER BY (EXTRACT(DOY FROM (joined_on + ((EXTRACT(YEAR FROM CURRENT_DATE) - EXTRACT(YEAR FROM joined_on)) || ' years')::interval)) - EXTRACT(DOY FROM CURRENT_DATE)) ASC`
    ),
    query(
      `SELECT id, name, holiday_date FROM holidays
       WHERE holiday_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '30 days'
       ORDER BY holiday_date ASC`
    ),
    query(`SELECT COUNT(*)::int AS count FROM job_openings WHERE status = 'open'`),
    query(`SELECT COUNT(*)::int AS count FROM leaves WHERE status = 'pending'`),
    query(`SELECT COUNT(*)::int AS count FROM attendance_corrections WHERE status = 'pending'`),
    query(`SELECT COUNT(*)::int AS count FROM reimbursements WHERE status = 'pending'`),
    query(
      `SELECT pr.id, pr.period_month, pr.period_year, pr.run_date,
         COUNT(p.id)::int AS employee_count, COALESCE(SUM(p.net_pay), 0) AS total_net_pay
       FROM payroll_runs pr
       LEFT JOIN payslips p ON p.payroll_run_id = pr.id
       GROUP BY pr.id
       ORDER BY pr.period_year DESC, pr.period_month DESC
       LIMIT 1`
    ),
    query(
      `SELECT COALESCE(d.name, 'Unassigned') AS name, COUNT(*)::int AS value
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE e.status = 'active'
       GROUP BY d.name
       ORDER BY value DESC`
    ),
    query(
      `SELECT COALESCE(NULLIF(gender, ''), 'Unspecified') AS name, COUNT(*)::int AS value
       FROM employees
       WHERE status = 'active'
       GROUP BY COALESCE(NULLIF(gender, ''), 'Unspecified')
       ORDER BY value DESC`
    ),
    query(
      `SELECT to_char(gs.month, 'Mon YYYY') AS month, COALESCE(hires.count, 0) AS count
       FROM generate_series(date_trunc('month', CURRENT_DATE) - INTERVAL '5 months', date_trunc('month', CURRENT_DATE), '1 month') AS gs(month)
       LEFT JOIN (
         SELECT date_trunc('month', joined_on) AS month, COUNT(*)::int AS count
         FROM employees
         WHERE joined_on >= date_trunc('month', CURRENT_DATE) - INTERVAL '5 months'
         GROUP BY date_trunc('month', joined_on)
       ) hires ON hires.month = gs.month
       ORDER BY gs.month ASC`
    ),
    query(
      `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'offboarded')::int AS offboarded
       FROM employees`
    ),
    query(
      `SELECT COALESCE(SUM(monthly_salary), 0) AS total, COALESCE(AVG(monthly_salary), 0) AS avg
       FROM employees WHERE status = 'active'`
    ),
  ]);

  const headcount = headcountResult.rows[0];
  const attrition = attritionResult.rows[0];
  const salary = salaryAnalyticsResult.rows[0];

  res.json({
    totalEmployees: headcount.total,
    activeEmployees: headcount.active,
    newJoinersThisMonth: newJoinersResult.rows[0].count,
    onLeaveToday: onLeaveTodayResult.rows[0].count,
    todayAttendance: {
      checkedIn: attendanceTodayResult.rows[0].checked_in,
      lateCount: attendanceTodayResult.rows[0].late_count,
    },
    birthdaysThisWeek: birthdaysResult.rows,
    workAnniversariesThisWeek: anniversariesResult.rows,
    upcomingHolidays: holidaysResult.rows,
    openJobOpenings: openJobOpeningsResult.rows[0].count,
    pendingApprovals: {
      leaves: pendingLeavesResult.rows[0].count,
      corrections: pendingCorrectionsResult.rows[0].count,
      reimbursements: pendingReimbursementsResult.rows[0].count,
    },
    lastPayrollRun: lastPayrollRunResult.rows[0] || null,
    departmentDistribution: departmentDistributionResult.rows,
    genderDistribution: genderDistributionResult.rows,
    employeeGrowth: employeeGrowthResult.rows,
    // All-time ratio (offboarded / all employee records ever created), not
    // a rolling 12-month rate -- see the module-level comment.
    attritionRate: attrition.total > 0 ? Number(((attrition.offboarded / attrition.total) * 100).toFixed(1)) : 0,
    salaryAnalytics: {
      totalMonthlySalary: salary.total,
      avgSalary: Number(salary.avg),
    },
  });
});

// The ADMIN dashboard (spec section 11) — deliberately built only from
// the resources this phase actually organization-scoped (users, clients,
// projects, tasks) rather than reusing getDashboardSummary's much wider
// revenue/marketing/HR aggregation, which isn't org-scoped and would
// either leak cross-org data or need those modules retrofitted too (out
// of this phase's "core modules" scope — see 070_organizations_rbac.sql).
export const getOrgDashboard = asyncHandler(async (req, res) => {
  // A super admin may "switch into" any organization's dashboard; an
  // admin can only ever see their own, regardless of what's in the
  // query string — never trust a client-supplied organizationId for a
  // non-super-admin.
  // A query param (from OrganizationDetailPage's explicit "view this org's
  // dashboard" link) wins if present; otherwise falls back to whatever
  // org the super admin is currently "viewing as" (see permissions
  // .service.js#getEffectiveOrganizationId), so the main Dashboard nav
  // item keeps working while in that mode too.
  const organizationId = isSuperAdmin(req.user.role)
    ? req.query.organizationId || getEffectiveOrganizationId(req)
    : req.user.organizationId;
  if (!organizationId) throw new ApiError(400, 'organizationId is required');

  const { rows: orgRows } = await query('SELECT id, name, status FROM organizations WHERE id = $1', [organizationId]);
  if (!orgRows[0]) throw new ApiError(404, 'Organization not found');

  const [employeeCounts, projectCounts, taskCounts, recentActivity] = await Promise.all([
    query(
      `SELECT
         COUNT(*) FILTER (WHERE role = 'employee') AS total,
         COUNT(*) FILTER (WHERE role = 'employee' AND is_active) AS active,
         COUNT(*) FILTER (WHERE role = 'employee' AND NOT is_active) AS inactive
       FROM users WHERE organization_id = $1`,
      [organizationId]
    ),
    query(
      `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status = 'active') AS active
       FROM projects WHERE organization_id = $1 AND deleted_at IS NULL`,
      [organizationId]
    ),
    query(
      `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status = 'done') AS done
       FROM tasks WHERE organization_id = $1 AND deleted_at IS NULL`,
      [organizationId]
    ),
    query(
      `SELECT a.id, a.type, a.content, a.created_at, c.name AS client_name
       FROM client_activities a
       JOIN clients c ON c.id = a.client_id
       WHERE c.organization_id = $1
       ORDER BY a.created_at DESC LIMIT 10`,
      [organizationId]
    ),
  ]);

  res.json({
    organization: orgRows[0],
    employees: {
      total: Number(employeeCounts.rows[0].total),
      active: Number(employeeCounts.rows[0].active),
      inactive: Number(employeeCounts.rows[0].inactive),
    },
    projects: { total: Number(projectCounts.rows[0].total), active: Number(projectCounts.rows[0].active) },
    tasks: { total: Number(taskCounts.rows[0].total), done: Number(taskCounts.rows[0].done) },
    recentActivity: recentActivity.rows,
  });
});

// The EMPLOYEE dashboard (spec section 11) — "My Tasks / My Projects",
// scoped to the caller by assignee_id / project_members, not by
// organization_id (an employee only ever sees their own work regardless
// of role, so no super-admin "view as" branch is needed here).
export const getMyDashboard = asyncHandler(async (req, res) => {
  const [myTasks, myProjects, recentActivity] = await Promise.all([
    query(
      `SELECT t.id, t.title, t.status, t.priority, t.due_date, p.name AS project_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE t.assignee_id = $1 AND t.deleted_at IS NULL AND t.status <> 'done'
       ORDER BY t.due_date ASC NULLS LAST LIMIT 15`,
      [req.user.id]
    ),
    query(
      `SELECT p.id, p.name, p.status
       FROM project_members pm
       JOIN projects p ON p.id = pm.project_id
       WHERE pm.user_id = $1 AND p.deleted_at IS NULL
       ORDER BY p.created_at DESC`,
      [req.user.id]
    ),
    query(
      `SELECT t.id, t.title, t.status, t.updated_at, p.name AS project_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE t.assignee_id = $1 AND t.deleted_at IS NULL
       ORDER BY t.updated_at DESC LIMIT 10`,
      [req.user.id]
    ),
  ]);

  res.json({
    myTasks: myTasks.rows,
    myProjects: myProjects.rows,
    recentActivity: recentActivity.rows,
  });
});
