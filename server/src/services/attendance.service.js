import { query } from '../config/db.js';

/**
 * Auto-checkout scheduler job's core logic (spec: "if an employee does
 * not manually check out, the system should automatically check them
 * out at the admin-configured time"). shifts.end_time IS that
 * admin-configured checkout time — it already existed (migration 030)
 * but nothing ever acted on it; hr.controller.js#checkOut only ever ran
 * when an employee manually triggered it.
 *
 * Only ever touches today's still-open attendance rows for employees who
 * actually have a shift assigned — an employee with no shift has no
 * admin-configured checkout time to auto-checkout against, so they're
 * left alone (matches the existing late/early-detection query's own
 * "no shift = no judgment" stance in hr.controller.js).
 *
 * Overnight shifts (end_time < start_time, e.g. Night 22:00-07:00) roll
 * their checkout target to the next calendar day; every other shift
 * checks out the same day.
 */
export async function runAutoCheckout() {
  const { rows } = await query(
    `UPDATE attendance a
     SET check_out = now(), auto_checked_out = true
     FROM employees e
     JOIN shifts s ON s.id = e.shift_id
     WHERE a.employee_id = e.id
       AND a.work_date = CURRENT_DATE
       AND a.check_in IS NOT NULL
       AND a.check_out IS NULL
       AND now() > (
         CASE WHEN s.end_time > s.start_time
           THEN (a.work_date + s.end_time)::timestamp
           ELSE ((a.work_date + INTERVAL '1 day')::date + s.end_time)::timestamp
         END
       )
     RETURNING a.employee_id`,
    []
  );
  return rows.length;
}
