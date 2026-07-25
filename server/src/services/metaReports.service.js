import { query } from '../config/db.js';
import { fetchCampaignAnalytics } from '../controllers/metaCampaigns.controller.js';
import { ApiError } from '../utils/apiError.js';

const MS_PER_DAY = 86400000;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

// A separate, deliberately non-shared date-range resolver — mirrors the
// shape of metaCampaigns.controller.js's own local resolveAnalyticsRange
// (no cap; this is a read, not an API-bound sync) rather than refactoring
// that already-verified Phase 48 code just to save a few lines.
export function resolveDateRange({ since, until }) {
  const resolvedUntil = until || todayIso();
  const resolvedSince =
    since || new Date(new Date(`${resolvedUntil}T00:00:00Z`).getTime() - 29 * MS_PER_DAY).toISOString().slice(0, 10);
  if (new Date(resolvedUntil) < new Date(resolvedSince)) throw new ApiError(400, '`until` must not be before `since`.');
  return { since: resolvedSince, until: resolvedUntil };
}

function pct(numerator, denominator) {
  return denominator > 0 ? (numerator / denominator) * 100 : null;
}

// Bucket-start keys matching Postgres's date_trunc semantics, generated
// in JS so every bucket in range appears even when a bucket has zero
// leads (same zero-fill convention Phase 48's daily timeseries uses).
function generatePeriods(since, until, groupBy) {
  const periods = [];
  const untilDate = new Date(`${until}T00:00:00Z`);
  if (groupBy === 'month') {
    let d = new Date(`${since}T00:00:00Z`);
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    while (d <= untilDate) {
      periods.push(d.toISOString().slice(0, 10));
      d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
    }
  } else if (groupBy === 'week') {
    let d = new Date(`${since}T00:00:00Z`);
    const isoDow = d.getUTCDay() === 0 ? 7 : d.getUTCDay(); // Monday=1..Sunday=7, matching Postgres ISO weeks
    d.setUTCDate(d.getUTCDate() - (isoDow - 1));
    while (d <= untilDate) {
      periods.push(d.toISOString().slice(0, 10));
      d = new Date(d.getTime() + 7 * MS_PER_DAY);
    }
  } else {
    for (let d = new Date(`${since}T00:00:00Z`); d <= untilDate; d = new Date(d.getTime() + MS_PER_DAY)) {
      periods.push(d.toISOString().slice(0, 10));
    }
  }
  return periods;
}

export async function getLeadsOverTimeReport({ since, until, groupBy = 'day' } = {}) {
  const range = resolveDateRange({ since, until });
  const { rows } = await query(
    `SELECT date_trunc($3, COALESCE(l.created_time, l.synced_at))::date::text AS period,
            COUNT(*)::int AS leads,
            COUNT(*) FILTER (WHERE cl.owner_id IS NOT NULL)::int AS assigned,
            COUNT(*) FILTER (WHERE cl.status IS DISTINCT FROM 'lead')::int AS converted
     FROM meta_leads l
     LEFT JOIN clients cl ON cl.id = l.client_id
     WHERE COALESCE(l.created_time, l.synced_at)::date BETWEEN $1 AND $2
     GROUP BY 1`,
    [range.since, range.until, groupBy]
  );
  const byPeriod = new Map(rows.map((r) => [r.period, r]));
  const periods = generatePeriods(range.since, range.until, groupBy);
  const reportRows = periods.map((period) => {
    const r = byPeriod.get(period);
    const leads = r?.leads || 0;
    const assigned = r?.assigned || 0;
    const converted = r?.converted || 0;
    return { period, leads, assigned, converted, conversionRate: pct(converted, leads) };
  });
  return {
    range,
    columns: [
      { key: 'period', label: 'Period', width: 90 },
      { key: 'leads', label: 'Leads', width: 60 },
      { key: 'assigned', label: 'Assigned', width: 70 },
      { key: 'converted', label: 'Converted', width: 70 },
      { key: 'conversionRate', label: 'Conv %', width: 60 },
    ],
    rows: reportRows,
  };
}

export async function getCampaignPerformanceReport({ since, until, adAccountId, campaignId, search } = {}) {
  const range = resolveDateRange({ since, until });
  const data = await fetchCampaignAnalytics({ ...range, adAccountId, campaignId, search });
  return {
    range: data.range,
    columns: [
      { key: 'name', label: 'Campaign', width: 140 },
      { key: 'status', label: 'Status', width: 55 },
      { key: 'spend', label: 'Spend', width: 55 },
      { key: 'impressions', label: 'Impr.', width: 55 },
      { key: 'clicks', label: 'Clicks', width: 45 },
      { key: 'ctr', label: 'CTR%', width: 40 },
      { key: 'cpc', label: 'CPC', width: 40 },
      { key: 'leads', label: 'Leads', width: 40 },
      { key: 'cpl', label: 'CPL', width: 40 },
      { key: 'conversionRate', label: 'Conv%', width: 40 },
    ],
    rows: data.campaigns,
    summary: { name: 'Total', ...data.totals },
  };
}

export async function getEmployeePerformanceReport({ since, until } = {}) {
  const range = resolveDateRange({ since, until });
  const { rows } = await query(
    `SELECT u.id AS user_id, u.name,
            COUNT(l.id)::int AS leads_handled,
            COUNT(l.id) FILTER (WHERE cl.status IS DISTINCT FROM 'lead')::int AS converted
     FROM users u
     JOIN clients cl ON cl.owner_id = u.id
     JOIN meta_leads l ON l.client_id = cl.id
     WHERE COALESCE(l.created_time, l.synced_at)::date BETWEEN $1 AND $2
     GROUP BY u.id, u.name
     ORDER BY leads_handled DESC`,
    [range.since, range.until]
  );
  const reportRows = rows.map((r) => ({
    name: r.name,
    leadsHandled: r.leads_handled,
    converted: r.converted,
    conversionRate: pct(r.converted, r.leads_handled),
  }));
  return {
    range,
    columns: [
      { key: 'name', label: 'Salesperson', width: 150 },
      { key: 'leadsHandled', label: 'Leads Handled', width: 90 },
      { key: 'converted', label: 'Converted', width: 80 },
      { key: 'conversionRate', label: 'Conv %', width: 70 },
    ],
    rows: reportRows,
  };
}

// Stages map to real, already-tracked signals only — Total (every Meta
// lead in range), Assigned (Phase 49 routing set an owner), Contacted
// (a human logged a real call/meeting/email — deliberately excludes
// 'note', since ingestLead()/Phase 50 auto-write a 'note' on every
// lead, which would make "Contacted" trivially 100%), Converted (this
// app's one existing real definition — clients.status moved off
// 'lead').
export async function getConversionFunnelReport({ since, until } = {}) {
  const range = resolveDateRange({ since, until });
  const { rows } = await query(
    `WITH base AS (
       SELECT l.id, l.client_id
       FROM meta_leads l
       WHERE COALESCE(l.created_time, l.synced_at)::date BETWEEN $1 AND $2
     )
     SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE cl.owner_id IS NOT NULL)::int AS assigned,
       COUNT(*) FILTER (WHERE EXISTS (
         SELECT 1 FROM client_activities ca
         WHERE ca.client_id = b.client_id AND ca.type IN ('call','meeting','email')
       ))::int AS contacted,
       COUNT(*) FILTER (WHERE cl.status IS DISTINCT FROM 'lead')::int AS converted
     FROM base b
     LEFT JOIN clients cl ON cl.id = b.client_id`,
    [range.since, range.until]
  );
  const agg = rows[0];
  const stages = [
    { stage: 'Total Leads', count: agg.total },
    { stage: 'Assigned', count: agg.assigned },
    { stage: 'Contacted', count: agg.contacted },
    { stage: 'Converted', count: agg.converted },
  ];
  let previous = null;
  const reportRows = stages.map((s) => {
    const row = {
      stage: s.stage,
      count: s.count,
      pctOfTotal: pct(s.count, agg.total),
      dropOffFromPrevious: previous === null ? null : pct(previous - s.count, previous),
    };
    previous = s.count;
    return row;
  });
  return {
    range,
    columns: [
      { key: 'stage', label: 'Stage', width: 120 },
      { key: 'count', label: 'Count', width: 70 },
      { key: 'pctOfTotal', label: '% of Total', width: 80 },
      { key: 'dropOffFromPrevious', label: 'Drop-off %', width: 80 },
    ],
    rows: reportRows,
  };
}

// A real but simple last-touch-style join, not a multi-touch
// attribution engine: revenue = paid invoices for the client a lead
// eventually became, grouped by the lead's own campaign_name. Filtered
// by the LEAD's date being in range (not the invoice's) — an invoice
// can legitimately be paid well after the lead first arrived, and that
// lag is expected, not a bug.
export async function getRevenueByCampaignReport({ since, until } = {}) {
  const range = resolveDateRange({ since, until });
  const { rows } = await query(
    `SELECT COALESCE(l.campaign_name, '(unknown campaign)') AS campaign_name,
            COUNT(DISTINCT l.id)::int AS leads,
            COUNT(DISTINCT i.id) FILTER (WHERE i.status = 'paid')::int AS paid_invoices,
            COALESCE(SUM(i.total_amount) FILTER (WHERE i.status = 'paid'), 0) AS revenue
     FROM meta_leads l
     LEFT JOIN invoices i ON i.client_id = l.client_id
     WHERE COALESCE(l.created_time, l.synced_at)::date BETWEEN $1 AND $2
     GROUP BY COALESCE(l.campaign_name, '(unknown campaign)')
     ORDER BY revenue DESC`,
    [range.since, range.until]
  );
  const reportRows = rows.map((r) => {
    const revenue = Number(r.revenue);
    return {
      campaignName: r.campaign_name,
      leads: r.leads,
      paidInvoices: r.paid_invoices,
      revenue,
      revenuePerLead: r.leads > 0 ? revenue / r.leads : null,
    };
  });
  return {
    range,
    columns: [
      { key: 'campaignName', label: 'Campaign', width: 150 },
      { key: 'leads', label: 'Leads', width: 60 },
      { key: 'paidInvoices', label: 'Paid Invoices', width: 80 },
      { key: 'revenue', label: 'Revenue', width: 80 },
      { key: 'revenuePerLead', label: 'Rev/Lead', width: 80 },
    ],
    rows: reportRows,
  };
}

const SOURCE_EXPR = {
  campaign: `COALESCE(l.campaign_name, '(unknown)')`,
  page: `COALESCE(p.name, '(unknown page)')`,
  form: `COALESCE(f.name, '(unknown form)')`,
};

export async function getLeadSourceAnalysisReport({ since, until, sourceDimension = 'campaign' } = {}) {
  const range = resolveDateRange({ since, until });
  const sourceExpr = SOURCE_EXPR[sourceDimension] || SOURCE_EXPR.campaign;
  const { rows } = await query(
    `SELECT ${sourceExpr} AS source,
            COUNT(*)::int AS leads,
            COUNT(*) FILTER (WHERE cl.status IS DISTINCT FROM 'lead')::int AS converted
     FROM meta_leads l
     LEFT JOIN meta_pages p ON p.id = l.page_id
     LEFT JOIN meta_lead_forms f ON f.id = l.form_id
     LEFT JOIN clients cl ON cl.id = l.client_id
     WHERE COALESCE(l.created_time, l.synced_at)::date BETWEEN $1 AND $2
     GROUP BY 1
     ORDER BY leads DESC`,
    [range.since, range.until]
  );
  const reportRows = rows.map((r) => ({
    source: r.source,
    leads: r.leads,
    converted: r.converted,
    conversionRate: pct(r.converted, r.leads),
  }));
  return {
    range,
    columns: [
      { key: 'source', label: 'Source', width: 150 },
      { key: 'leads', label: 'Leads', width: 70 },
      { key: 'converted', label: 'Converted', width: 80 },
      { key: 'conversionRate', label: 'Conv %', width: 70 },
    ],
    rows: reportRows,
  };
}

// Every other report here is an aggregate/count — this is the one that
// surfaces the actual individual form submission, field by field.
// custom_fields (the form's own custom questions, e.g. "budget range")
// is flattened into one readable "key: value; key2: value2" string per
// row rather than getting its own dynamic column-per-question, since
// different forms ask different custom questions and the generic
// column-driven CSV/PDF export (documents.service.js#generateReportPdfBuffer)
// has no notion of a per-row-varying column set.
function flattenCustomFields(customFields) {
  const entries = Object.entries(customFields || {});
  if (entries.length === 0) return null;
  return entries.map(([k, v]) => `${k}: ${v}`).join('; ');
}

export async function getLeadSubmissionsReport({ since, until, search } = {}) {
  const range = resolveDateRange({ since, until });
  const params = [range.since, range.until];
  let searchClause = '';
  if (search) {
    params.push(`%${search}%`);
    searchClause = ` AND (l.full_name ILIKE $${params.length} OR l.email ILIKE $${params.length} OR l.phone ILIKE $${params.length} OR l.campaign_name ILIKE $${params.length})`;
  }
  const { rows } = await query(
    `SELECT l.full_name, l.email, l.phone, l.city, l.company, l.campaign_name,
            COALESCE(f.name, '(unknown form)') AS form_name, l.custom_fields,
            COALESCE(l.created_time, l.synced_at) AS submitted_at
     FROM meta_leads l
     LEFT JOIN meta_lead_forms f ON f.id = l.form_id
     WHERE COALESCE(l.created_time, l.synced_at)::date BETWEEN $1 AND $2${searchClause}
     ORDER BY submitted_at DESC`,
    params
  );
  const reportRows = rows.map((r) => ({
    fullName: r.full_name || '(no name given)',
    email: r.email,
    phone: r.phone,
    city: r.city,
    company: r.company,
    campaignName: r.campaign_name || '(unknown campaign)',
    formName: r.form_name,
    customAnswers: flattenCustomFields(r.custom_fields),
    submittedAt: r.submitted_at,
  }));
  return {
    range,
    columns: [
      { key: 'fullName', label: 'Name', width: 120 },
      { key: 'email', label: 'Email', width: 140 },
      { key: 'phone', label: 'Phone', width: 90 },
      { key: 'city', label: 'City', width: 80 },
      { key: 'company', label: 'Company', width: 100 },
      { key: 'campaignName', label: 'Campaign', width: 130 },
      { key: 'formName', label: 'Form', width: 110 },
      { key: 'customAnswers', label: 'Other Answers', width: 200 },
      { key: 'submittedAt', label: 'Submitted', width: 100 },
    ],
    rows: reportRows,
  };
}

export const REPORT_TYPES = [
  'leads-over-time',
  'campaign-performance',
  'employee-performance',
  'conversion-funnel',
  'revenue-by-campaign',
  'lead-source-analysis',
  'lead-submissions',
];

const REPORT_FNS = {
  'leads-over-time': getLeadsOverTimeReport,
  'campaign-performance': getCampaignPerformanceReport,
  'employee-performance': getEmployeePerformanceReport,
  'conversion-funnel': getConversionFunnelReport,
  'revenue-by-campaign': getRevenueByCampaignReport,
  'lead-source-analysis': getLeadSourceAnalysisReport,
  'lead-submissions': getLeadSubmissionsReport,
};

export async function generateReport(type, params) {
  const fn = REPORT_FNS[type];
  if (!fn) throw new ApiError(400, `Unknown report type "${type}".`);
  return fn(params);
}
