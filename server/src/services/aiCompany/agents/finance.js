import { query } from '../../../config/db.js';
import { ai, orgName, notifyOwners, whatsappOwner } from '../helpers.js';
import { computeFinance, monthRange } from '../../financeMetrics.service.js';

/**
 * AI Finance Manager (CFO). Never moves money. Daily it keeps the books
 * straight (overdue status, payment ↔ invoice reconciliation, expense
 * categories), snapshots the numbers and raises alarms; Mondays and on the
 * 1st it writes the weekly / monthly CFO report.
 */

const CATEGORIES = ['salary', 'software', 'marketing', 'rent', 'equipment', 'travel', 'other'];
const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

async function keepBooks(orgId, dryRun) {
  const done = {};
  // 1) Unpaid invoices past their due date → "overdue".
  const overdue = await query(
    `SELECT id, invoice_number FROM invoices WHERE organization_id = $1 AND deleted_at IS NULL AND status = 'unpaid' AND due_date < current_date`,
    [orgId]
  );
  if (!dryRun && overdue.rows.length) await query(`UPDATE invoices SET status = 'overdue', updated_at = now() WHERE id = ANY($1)`, [overdue.rows.map((r) => r.id)]);
  done.markedOverdue = overdue.rows.map((r) => r.invoice_number);

  // 2) A payment was received but its invoice still says unpaid/overdue → mark paid.
  const unreconciled = await query(
    `SELECT DISTINCT i.id, i.invoice_number, i.total_amount, p.amount FROM invoices i JOIN payments p ON p.invoice_id = i.id AND p.status = 'paid'
     WHERE i.organization_id = $1 AND i.deleted_at IS NULL AND i.status IN ('unpaid', 'overdue')`,
    [orgId]
  );
  const fullyPaid = unreconciled.rows.filter((r) => Number(r.amount) >= Number(r.total_amount) - 1);
  if (!dryRun && fullyPaid.length) await query(`UPDATE invoices SET status = 'paid', updated_at = now() WHERE id = ANY($1)`, [fullyPaid.map((r) => r.id)]);
  done.reconciled = fullyPaid.map((r) => r.invoice_number);
  done.partPaid = unreconciled.rows.filter((r) => !fullyPaid.includes(r)).map((r) => `${r.invoice_number} (${inr(r.amount)} of ${inr(r.total_amount)})`);

  // 3) Expenses filed as "other" → the right category, by their description.
  const { rows: other } = await query(
    `SELECT e.id, e.description, e.amount FROM expenses e WHERE e.deleted_at IS NULL AND e.category = 'other' AND NOT e.ai_categorized
       AND e.organization_id = $1 LIMIT 40`,
    [orgId]
  );
  done.recategorized = [];
  if (other.length) {
    const out = await ai(
      `Categorise these business expenses of a digital marketing agency into one of: ${CATEGORIES.join(', ')}. Keep "other" if none fits.
${JSON.stringify(other.map((e) => ({ id: e.id, description: e.description, amount: Number(e.amount) })))}
Return ONLY JSON: [{"id": "...", "category": "..."}]`,
      { json: true }
    ).catch(() => []);
    for (const x of Array.isArray(out) ? out : []) {
      if (!other.some((e) => e.id === x.id) || !CATEGORIES.includes(x.category)) continue;
      if (!dryRun) await query(`UPDATE expenses SET category = $2, ai_categorized = true WHERE id = $1`, [x.id, x.category]);
      if (x.category !== 'other') done.recategorized.push(`${other.find((e) => e.id === x.id).description} → ${x.category}`);
    }
    if (!dryRun) await query(`UPDATE expenses SET ai_categorized = true WHERE id = ANY($1)`, [other.map((e) => e.id)]);
  }
  return done;
}

function alarms(m) {
  const a = [];
  if (m.cashForecast30.net < 0) a.push(`Cash forecast for the next 30 days is negative (${inr(m.cashForecast30.net)}): expected in ${inr(m.cashForecast30.expectedIn)}, usual spend ${inr(m.cashForecast30.expectedOut)}.`);
  if (m.receivables.aging.days60plus > 0) a.push(`${inr(m.receivables.aging.days60plus)} has been unpaid for more than 60 days.`);
  for (const x of m.anomalies) a.push(`Unusual spend: ${x.message}.`);
  if (m.concentration && m.concentration.sharePct >= 50 && m.topClients.length > 1) a.push(`${m.concentration.client} is ${m.concentration.sharePct}% of recent revenue — risky if they leave.`);
  return a;
}

async function financeDaily(_input, ctx) {
  const books = await keepBooks(ctx.organizationId, ctx.dryRun);
  const m = await computeFinance(ctx.organizationId);
  const warn = alarms(m);
  if (!ctx.dryRun) {
    const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
    await query(`INSERT INTO finance_reports (organization_id, kind, period_start, period_end, metrics, commentary) VALUES ($1, 'daily', $2, $2, $3, $4)`, [
      ctx.organizationId,
      today,
      JSON.stringify({ ...m, books }),
      warn.join('\n') || null,
    ]);
    if (warn.length) await notifyOwners(ctx.organizationId, 'Finance alert', warn.join(' '), '/finance');
  }
  const did = [
    books.markedOverdue.length && `${books.markedOverdue.length} invoice(s) marked overdue`,
    books.reconciled.length && `${books.reconciled.length} paid invoice(s) reconciled`,
    books.recategorized.length && `${books.recategorized.length} expense(s) categorised`,
  ].filter(Boolean);
  return {
    summary: `${ctx.dryRun ? 'Dry run: ' : ''}Books checked${did.length ? ` — ${did.join(', ')}` : ', nothing to fix'}. This month: revenue ${inr(m.thisMonth.netRevenue)}, spend ${inr(m.thisMonth.expenses)}, profit ${inr(m.thisMonth.profit)}.${warn.length ? ` ⚠ ${warn.length} alert(s).` : ''}`,
    output: { books, alarms: warn, metrics: m },
  };
}

async function financeReport(input, ctx) {
  const kind = input.kind === 'monthly' ? 'monthly' : 'weekly';
  const m = await computeFinance(ctx.organizationId);
  const company = await orgName(ctx.organizationId);
  const commentary = await ai(
    `You are the CFO of ${company}, a digital marketing agency in Salem, Tamil Nadu. Write the ${kind} finance report for the owner from these REAL numbers (₹, net revenue excludes GST). Never invent figures; if data is empty, say so plainly and say what to record.
NUMBERS: ${JSON.stringify(m)}
ALERTS: ${JSON.stringify(alarms(m))}
Format (plain text, short lines):
1. Headline (1 line)
2. Profit & loss this month vs last month (revenue, spend by biggest categories, profit, margin)
3. GST collected this month (to set aside for filing)
4. Money owed to us (receivables aging) and who to chase
5. Cash outlook for the next 30 days
6. Pipeline (open deals, weighted value)
7. 3 concrete actions for this week
Keep it under 220 words.`
  );
  const range = kind === 'monthly' ? monthRange(-1) : { from: new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10) };
  if (!ctx.dryRun) {
    await query(`INSERT INTO finance_reports (organization_id, kind, period_start, period_end, metrics, commentary) VALUES ($1, $2, $3, $4, $5, $6)`, [
      ctx.organizationId,
      kind,
      range.from,
      range.to,
      JSON.stringify(m),
      commentary,
    ]);
    await notifyOwners(ctx.organizationId, `${kind === 'monthly' ? 'Monthly' : 'Weekly'} finance report`, commentary, '/finance');
    await whatsappOwner(ctx, `*${kind === 'monthly' ? 'Monthly' : 'Weekly'} finance report*\n\n${commentary}`).catch(() => {});
  }
  return { summary: `${kind === 'monthly' ? 'Monthly' : 'Weekly'} finance report ${ctx.dryRun ? 'drafted (dry run)' : 'sent'}.`, output: { commentary, metrics: m } };
}

export const finance = {
  name: 'AI Finance Manager',
  role: 'Keeps the books, reconciles payments, forecasts cash, GST & profit reports',
  tasks: { finance_daily: financeDaily, finance_report: financeReport },
};

/** Latest stored reports + live numbers, for the Finance page. */
export async function financeOverview(orgId) {
  const [metrics, { rows: reports }] = await Promise.all([
    computeFinance(orgId),
    query(`SELECT id, kind, period_start, period_end, commentary, created_at FROM finance_reports WHERE organization_id = $1 AND kind <> 'daily' ORDER BY created_at DESC LIMIT 6`, [orgId]),
  ]);
  const { rows: last } = await query(`SELECT metrics->'books' AS books, commentary AS alerts, created_at FROM finance_reports WHERE organization_id = $1 AND kind = 'daily' ORDER BY created_at DESC LIMIT 1`, [orgId]);
  return { metrics, alerts: alarms(metrics), reports, lastCheck: last[0] || null };
}
