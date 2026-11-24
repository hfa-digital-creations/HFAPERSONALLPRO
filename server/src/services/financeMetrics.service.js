import { query } from '../config/db.js';

/**
 * Live, calculated finance numbers from real records (paid invoices,
 * payments, expenses incl. payroll). Shared by the AI Finance Manager, the
 * Finance page and the Dashboard so every screen shows the same figures.
 * Money is in rupees. "Revenue" = invoice totals incl. GST; "net revenue" =
 * excluding GST (what the agency actually earns).
 */

const num = (v) => Number(v || 0);
const round = (v) => Math.round(num(v));
const ymd = (d) => d.toISOString().slice(0, 10);

/** Date an invoice was paid: its payment's paid_at, else when it was marked paid. */
const PAID_AT = `COALESCE((SELECT max(p.paid_at) FROM payments p WHERE p.invoice_id = i.id AND p.status = 'paid'), i.updated_at)`;

// Expenses carry their own organization (migration 100; payroll entries included).
const EXPENSE_SCOPE = `e.organization_id = $1`;

export function monthRange(offset = 0, now = new Date()) {
  const ist = new Date(now.getTime() + 5.5 * 3600e3);
  const start = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + offset, 1));
  const end = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + offset + 1, 0));
  return { from: ymd(start), to: ymd(end) };
}

async function periodTotals(orgId, from, to) {
  const [{ rows: inv }, { rows: exp }] = await Promise.all([
    query(
      `SELECT COALESCE(sum(i.total_amount), 0) AS revenue, COALESCE(sum(i.subtotal), 0) AS net_revenue, COALESCE(sum(i.tax_amount), 0) AS gst, count(*)::int AS invoices_paid
       FROM invoices i WHERE i.organization_id = $1 AND i.deleted_at IS NULL AND i.status = 'paid' AND (${PAID_AT})::date BETWEEN $2 AND $3`,
      [orgId, from, to]
    ),
    query(
      `SELECT e.category, COALESCE(sum(e.amount), 0) AS total FROM expenses e
       WHERE e.deleted_at IS NULL AND e.spent_on BETWEEN $2 AND $3 AND ${EXPENSE_SCOPE} GROUP BY e.category`,
      [orgId, from, to]
    ),
  ]);
  const byCategory = Object.fromEntries(exp.map((r) => [r.category, round(r.total)]));
  const expenses = Object.values(byCategory).reduce((a, b) => a + b, 0);
  const i = inv[0];
  return {
    revenue: round(i.revenue),
    netRevenue: round(i.net_revenue),
    gstCollected: round(i.gst),
    invoicesPaid: i.invoices_paid,
    expenses,
    expensesByCategory: byCategory,
    profit: round(i.net_revenue) - expenses,
    margin: num(i.net_revenue) > 0 ? Math.round(((num(i.net_revenue) - expenses) / num(i.net_revenue)) * 100) : null,
  };
}

/** Everything the Finance panel, the AI and the Dashboard need, computed now. */
export async function computeFinance(orgId) {
  const thisMonth = monthRange(0);
  const lastMonth = monthRange(-1);
  const [current, previous, receivables, topClients, trend, threeMonthExp, pipeline] = await Promise.all([
    periodTotals(orgId, thisMonth.from, thisMonth.to),
    periodTotals(orgId, lastMonth.from, lastMonth.to),
    query(
      `SELECT count(*)::int AS count, COALESCE(sum(total_amount), 0) AS total,
              COALESCE(sum(total_amount) FILTER (WHERE due_date >= current_date), 0) AS not_due,
              COALESCE(sum(total_amount) FILTER (WHERE due_date < current_date AND due_date >= current_date - 30), 0) AS d1_30,
              COALESCE(sum(total_amount) FILTER (WHERE due_date < current_date - 30 AND due_date >= current_date - 60), 0) AS d31_60,
              COALESCE(sum(total_amount) FILTER (WHERE due_date < current_date - 60), 0) AS d60_plus,
              COALESCE(sum(total_amount) FILTER (WHERE due_date <= current_date + 30), 0) AS due_next_30
       FROM invoices WHERE organization_id = $1 AND deleted_at IS NULL AND status IN ('unpaid', 'overdue')`,
      [orgId]
    ),
    query(
      `SELECT c.id, COALESCE(c.company, c.name) AS name, sum(i.subtotal) AS revenue
       FROM invoices i JOIN clients c ON c.id = i.client_id
       WHERE i.organization_id = $1 AND i.deleted_at IS NULL AND i.status = 'paid' AND (${PAID_AT}) > now() - interval '90 days'
       GROUP BY c.id, c.company, c.name ORDER BY revenue DESC LIMIT 5`,
      [orgId]
    ),
    query(
      `WITH months AS (SELECT generate_series(date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') - interval '5 months', date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata'), interval '1 month')::date AS m)
       SELECT to_char(m, 'Mon YY') AS month,
              (SELECT COALESCE(sum(i.subtotal), 0) FROM invoices i WHERE i.organization_id = $1 AND i.deleted_at IS NULL AND i.status = 'paid' AND date_trunc('month', ${PAID_AT})::date = m) AS revenue,
              (SELECT COALESCE(sum(e.amount), 0) FROM expenses e WHERE e.deleted_at IS NULL AND date_trunc('month', e.spent_on)::date = m AND ${EXPENSE_SCOPE}) AS expenses
       FROM months ORDER BY m`,
      [orgId]
    ),
    query(
      `SELECT e.category, COALESCE(sum(e.amount), 0) / 3.0 AS monthly_avg FROM expenses e
       WHERE e.deleted_at IS NULL AND e.spent_on >= (date_trunc('month', now()) - interval '3 months')::date AND e.spent_on < date_trunc('month', now())::date AND ${EXPENSE_SCOPE}
       GROUP BY e.category`,
      [orgId]
    ),
    query(
      `SELECT COALESCE(sum(d.value), 0) AS open_value, count(*)::int AS open_deals,
              COALESCE(sum(d.value * COALESCE(s.probability_pct, 0) / 100.0), 0) AS weighted
       FROM deals d JOIN pipeline_stages s ON s.id = d.stage_id
       WHERE d.organization_id = $1 AND d.deleted_at IS NULL AND NOT s.is_won AND NOT s.is_lost`,
      [orgId]
    ),
  ]);

  const r = receivables.rows[0];
  const avgMonthlyExpenses = Math.round(threeMonthExp.rows.reduce((a, x) => a + num(x.monthly_avg), 0));
  // Expected cash in over 30 days: invoices due soon, discounted by how late they already are.
  const expectedIn = Math.round(num(r.not_due) * 0.9 + num(r.d1_30) * 0.6 + num(r.d31_60) * 0.3 + num(r.d60_plus) * 0.1);
  const anomalies = threeMonthExp.rows
    .map((x) => ({ category: x.category, avg: Math.round(num(x.monthly_avg)), now: current.expensesByCategory[x.category] || 0 }))
    .filter((x) => x.avg > 0 && x.now > x.avg * 1.5 && x.now - x.avg > 2000)
    .map((x) => ({ ...x, message: `${x.category} spend ₹${x.now.toLocaleString('en-IN')} this month vs ₹${x.avg.toLocaleString('en-IN')} usual` }));
  const clients = topClients.rows.map((c) => ({ id: c.id, name: c.name, revenue: round(c.revenue) }));
  const totalTop = clients.reduce((a, c) => a + c.revenue, 0);
  const change = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);

  return {
    asOf: new Date().toISOString(),
    period: thisMonth,
    thisMonth: current,
    lastMonth: previous,
    growth: { revenue: change(current.netRevenue, previous.netRevenue), expenses: change(current.expenses, previous.expenses), profit: change(current.profit, previous.profit) },
    receivables: {
      count: r.count,
      total: round(r.total),
      aging: { notDue: round(r.not_due), days1to30: round(r.d1_30), days31to60: round(r.d31_60), days60plus: round(r.d60_plus) },
    },
    cashForecast30: { expectedIn, expectedOut: avgMonthlyExpenses, net: expectedIn - avgMonthlyExpenses },
    pipeline: { openDeals: pipeline.rows[0].open_deals, openValue: round(pipeline.rows[0].open_value), weightedValue: round(pipeline.rows[0].weighted) },
    topClients: clients,
    concentration: clients[0] && totalTop > 0 ? { client: clients[0].name, sharePct: Math.round((clients[0].revenue / totalTop) * 100) } : null,
    trend: trend.rows.map((t) => ({ month: t.month, revenue: round(t.revenue), expenses: round(t.expenses), profit: round(t.revenue) - round(t.expenses) })),
    anomalies,
  };
}
