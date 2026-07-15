import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';

async function getDigestData() {
  const [
    thisMonthRevenue,
    lastMonthRevenue,
    pendingQuotations,
    pendingInvoices,
    overdueProjects,
    staleLeads,
  ] = await Promise.all([
    query(
      `SELECT COALESCE(SUM(amount), 0) AS total FROM payments
       WHERE status = 'paid' AND date_trunc('month', paid_at) = date_trunc('month', CURRENT_DATE)`
    ),
    query(
      `SELECT COALESCE(SUM(amount), 0) AS total FROM payments
       WHERE status = 'paid' AND date_trunc('month', paid_at) = date_trunc('month', CURRENT_DATE - INTERVAL '1 month')`
    ),
    query(`SELECT COUNT(*)::int AS count FROM proposals WHERE status IN ('draft', 'sent')`),
    query(`SELECT COUNT(*)::int AS count, COALESCE(SUM(total_amount), 0) AS total FROM invoices WHERE status IN ('unpaid', 'overdue')`),
    query(
      `SELECT p.name, c.name AS client_name FROM projects p
       LEFT JOIN clients c ON c.id = p.client_id
       WHERE p.due_date < CURRENT_DATE AND p.status NOT IN ('completed', 'cancelled')
       ORDER BY p.due_date ASC LIMIT 5`
    ),
    query(
      `SELECT name FROM clients
       WHERE status = 'lead' AND created_at < now() - INTERVAL '3 days'
       ORDER BY created_at ASC LIMIT 5`
    ),
  ]);

  const thisMonth = Number(thisMonthRevenue.rows[0].total);
  const lastMonth = Number(lastMonthRevenue.rows[0].total);
  const revenueChangePct = lastMonth > 0 ? Math.round(((thisMonth - lastMonth) / lastMonth) * 100) : null;

  return {
    thisMonthRevenue: thisMonth,
    lastMonthRevenue: lastMonth,
    revenueChangePct,
    pendingQuotationsCount: pendingQuotations.rows[0].count,
    pendingInvoicesCount: pendingInvoices.rows[0].count,
    pendingInvoicesTotal: Number(pendingInvoices.rows[0].total),
    overdueProjects: overdueProjects.rows,
    staleLeads: staleLeads.rows,
  };
}

function formatDataForPrompt(data) {
  const lines = [
    `Revenue this month: ₹${data.thisMonthRevenue.toLocaleString('en-IN')}`,
    `Revenue last month: ₹${data.lastMonthRevenue.toLocaleString('en-IN')}`,
    data.revenueChangePct !== null
      ? `Month-over-month revenue change: ${data.revenueChangePct}%`
      : 'Month-over-month revenue change: not enough data (no revenue last month)',
    `Pending quotations awaiting response: ${data.pendingQuotationsCount}`,
    `Pending/overdue invoices: ${data.pendingInvoicesCount}, worth ₹${data.pendingInvoicesTotal.toLocaleString('en-IN')}`,
    `Overdue projects: ${data.overdueProjects.length === 0 ? 'none' : data.overdueProjects.map((p) => `"${p.name}"${p.client_name ? ` (${p.client_name})` : ''}`).join(', ')}`,
    `Leads with no activity in 3+ days: ${data.staleLeads.length === 0 ? 'none' : data.staleLeads.map((l) => l.name).join(', ')}`,
  ];
  return lines.join('\n');
}

export async function generateCeoDigest() {
  const data = await getDigestData();
  const dataText = formatDataForPrompt(data);

  const provider = getAiProvider();
  const { content } = await provider.chat({
    messages: [
      {
        role: 'user',
        content: `You are the CEO Agent for HFA Digital Creations. Here is today's real business data snapshot:\n\n${dataText}\n\nWrite a short CEO briefing: 3-5 bullet insights based ONLY on the numbers above (do not invent anything not listed), then a numbered list of 2-4 concrete recommended actions. Keep it tight and direct, like a real executive summary. All amounts are in Indian Rupees — use the ₹ symbol exactly as given above, never $ or USD.`,
      },
    ],
  });

  return { digest: content, data };
}
