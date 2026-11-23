import { query } from '../config/db.js';

// razorpay_payment_id has a UNIQUE constraint — ON CONFLICT DO NOTHING
// makes this idempotent against Razorpay's documented at-least-once
// webhook delivery (the same class of duplicate-delivery guard
// payment_link.paid already relies on elsewhere in this file's sibling
// handler), so a retried webhook can never double-count the same charge.
export async function recordSubscriptionCharge({ organizationId, planId, amountRupees, razorpayPaymentId }) {
  const { rows } = await query(
    `INSERT INTO platform_revenue (organization_id, plan_id, amount, razorpay_payment_id)
     VALUES ($1, $2, $3, $4) ON CONFLICT (razorpay_payment_id) DO NOTHING RETURNING *`,
    [organizationId, planId, amountRupees, razorpayPaymentId || null]
  );
  return rows[0] || null;
}

export async function getRevenueSummary() {
  const [totals, byOrganization, byPlan, monthlyTrend] = await Promise.all([
    query(`SELECT COALESCE(SUM(amount), 0)::float AS total, COUNT(*)::int AS charge_count FROM platform_revenue`),
    query(
      `SELECT o.id, o.name, COALESCE(SUM(r.amount), 0)::float AS total
       FROM organizations o LEFT JOIN platform_revenue r ON r.organization_id = o.id
       GROUP BY o.id, o.name HAVING COALESCE(SUM(r.amount), 0) > 0 ORDER BY total DESC`
    ),
    query(
      `SELECT p.id, p.name, COALESCE(SUM(r.amount), 0)::float AS total
       FROM plans p LEFT JOIN platform_revenue r ON r.plan_id = p.id
       GROUP BY p.id, p.name HAVING COALESCE(SUM(r.amount), 0) > 0 ORDER BY total DESC`
    ),
    query(
      `SELECT to_char(date_trunc('month', occurred_at), 'YYYY-MM') AS month, SUM(amount)::float AS total
       FROM platform_revenue WHERE occurred_at > now() - interval '12 months'
       GROUP BY 1 ORDER BY 1 ASC`
    ),
  ]);
  return {
    total: totals.rows[0].total,
    chargeCount: totals.rows[0].charge_count,
    byOrganization: byOrganization.rows,
    byPlan: byPlan.rows,
    monthlyTrend: monthlyTrend.rows,
  };
}
