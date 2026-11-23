import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';

async function getDigestData(organizationId = null) {
  // Scoped to one organization when given (an org admin, or a super admin
  // viewing as an org); platform-wide only for an unscoped super admin.
  const P = organizationId ? [organizationId] : [];
  const org = (col) => (organizationId ? ` AND ${col} = $1` : '');
  const [
    thisMonthRevenue,
    lastMonthRevenue,
    pendingQuotations,
    pendingInvoices,
    overdueProjects,
    staleLeads,
  ] = await Promise.all([
    query(
      `SELECT COALESCE(SUM(pm.amount), 0) AS total FROM payments pm LEFT JOIN invoices i ON i.id = pm.invoice_id
       WHERE pm.status = 'paid' AND date_trunc('month', pm.paid_at) = date_trunc('month', CURRENT_DATE)${org('i.organization_id')}`,
      P
    ),
    query(
      `SELECT COALESCE(SUM(pm.amount), 0) AS total FROM payments pm LEFT JOIN invoices i ON i.id = pm.invoice_id
       WHERE pm.status = 'paid' AND date_trunc('month', pm.paid_at) = date_trunc('month', CURRENT_DATE - INTERVAL '1 month')${org('i.organization_id')}`,
      P
    ),
    query(`SELECT COUNT(*)::int AS count FROM proposals WHERE status IN ('draft', 'sent') AND deleted_at IS NULL${org('organization_id')}`, P),
    query(`SELECT COUNT(*)::int AS count, COALESCE(SUM(total_amount), 0) AS total FROM invoices WHERE status IN ('unpaid', 'overdue') AND deleted_at IS NULL${org('organization_id')}`, P),
    query(
      `SELECT p.name, c.name AS client_name FROM projects p
       LEFT JOIN clients c ON c.id = p.client_id
       WHERE p.due_date < CURRENT_DATE AND p.status NOT IN ('completed', 'cancelled') AND p.deleted_at IS NULL${org('p.organization_id')}
       ORDER BY p.due_date ASC LIMIT 5`,
      P
    ),
    query(
      `SELECT name FROM clients
       WHERE status = 'lead' AND created_at < now() - INTERVAL '3 days' AND deleted_at IS NULL${org('organization_id')}
       ORDER BY created_at ASC LIMIT 5`,
      P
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

// The AI write-up takes a few seconds; reuse it for 10 minutes unless the
// underlying numbers changed.
const digestCache = new Map();
const DIGEST_TTL_MS = 10 * 60e3;

export async function generateCeoDigest(organizationId = null) {
  const data = await getDigestData(organizationId);
  const dataText = formatDataForPrompt(data);
  const cacheKey = organizationId || 'platform';
  const cached = digestCache.get(cacheKey);
  if (cached && cached.dataText === dataText && Date.now() - cached.at < DIGEST_TTL_MS) return { digest: cached.digest, data };

  const provider = getAiProvider();
  const { content } = await provider.chat({
    messages: [
      {
        role: 'user',
        content: `You are the CEO Agent for HFA Digital Creations. Here is today's real business data snapshot:\n\n${dataText}\n\nWrite a short CEO briefing: 3-5 bullet insights based ONLY on the numbers above (do not invent anything not listed), then a numbered list of 2-4 concrete recommended actions. Keep it tight and direct, like a real executive summary. All amounts are in Indian Rupees — use the ₹ symbol exactly as given above, never $ or USD.`,
      },
    ],
  });

  digestCache.set(cacheKey, { digest: content, dataText, at: Date.now() });
  return { digest: content, data };
}
