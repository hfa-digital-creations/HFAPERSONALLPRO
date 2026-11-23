import { query } from '../../config/db.js';
import { orgClause } from '../toolContext.js';
import { fetchMetaLeadsDashboard } from '../../controllers/metaLeads.controller.js';
import { fetchCampaignAnalytics } from '../../controllers/metaCampaigns.controller.js';
import { getEmployeePerformanceReport } from '../../services/metaReports.service.js';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoIso(days) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}
function timeAgo(iso) {
  if (!iso) return 'unknown time';
  const diffMs = Date.now() - new Date(iso).getTime();
  const hours = Math.floor(diffMs / 3600000);
  if (hours < 1) return 'less than an hour ago';
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
function money(n) {
  return `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

/** @type {import('./types.js').ToolDefinition[]} */
export const metaTools = [
  {
    name: 'get_meta_leads_summary',
    module: 'meta_ads',
    description: 'Report how many Meta Ads (Facebook/Instagram) leads have come in today, this week, this month, and in total.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async () => {
      const d = await fetchMetaLeadsDashboard();
      if (d.totalLeads === 0) {
        return { content: 'No Meta Ads leads have come in yet — connect a Meta account and page to start capturing leads.' };
      }
      return {
        content: `You have ${d.totalLeads} Meta Ads lead(s) total — ${d.todayLeads} today, ${d.thisWeekLeads} this week, ${d.thisMonthLeads} this month, across ${d.connectedPages} connected page(s).`,
        meta: { kind: 'meta_leads_summary', navigate: '/crm?tab=meta', ...d },
      };
    },
  },
  {
    name: 'search_meta_leads',
    module: 'meta_ads',
    description: 'List recent Meta Ads leads, optionally filtered by campaign name — for questions like "show me leads from campaign X".',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        campaignName: { type: 'string', description: 'Meta campaign name (or partial name) to filter by' },
        limit: { type: 'number', description: 'Max leads to return (default 10, max 10)' },
      },
    },
    handler: async (args) => {
      const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 10);
      const params = [args.campaignName || null, limit];
      // meta_leads has no organization column — scope through the linked client.
      const scope = orgClause('c.organization_id', params);
      const { rows } = await query(
        `SELECT l.full_name, l.email, l.phone, l.campaign_name, c.status AS client_status, COALESCE(l.created_time, l.synced_at) AS occurred_at
         FROM meta_leads l
         LEFT JOIN clients c ON c.id = l.client_id
         WHERE ($1::text IS NULL OR l.campaign_name ILIKE '%' || $1 || '%')${scope}
         ORDER BY COALESCE(l.created_time, l.synced_at) DESC
         LIMIT $2`,
        params
      );
      if (rows.length === 0) {
        return {
          content: args.campaignName
            ? `No Meta leads found for campaign "${args.campaignName}".`
            : 'No Meta leads found.',
        };
      }
      const lines = rows.map((r) => {
        const contact = r.email || r.phone || 'no contact info';
        return `- ${r.full_name || 'Unnamed lead'} (${contact}) — ${r.campaign_name || 'unknown campaign'}, ${r.client_status || 'unlinked'} — ${timeAgo(r.occurred_at)}`;
      });
      return {
        content: `Found ${rows.length} Meta lead(s)${args.campaignName ? ` for campaign "${args.campaignName}"` : ''}:\n${lines.join('\n')}`,
        meta: { kind: 'meta_leads_list', navigate: '/crm?tab=meta', count: rows.length },
      };
    },
  },
  {
    name: 'get_meta_campaign_performance',
    module: 'meta_ads',
    description: 'Report Meta Ads campaign performance over the last 30 days — spend, leads, cost per lead, and conversion rate. Optionally filtered by campaign name.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        campaignName: { type: 'string', description: 'Meta campaign name (or partial name) to filter by' },
      },
    },
    handler: async (args) => {
      const data = await fetchCampaignAnalytics({
        since: daysAgoIso(29),
        until: todayIso(),
        search: args.campaignName || undefined,
      });
      if (data.campaigns.length === 0) {
        return {
          content: args.campaignName
            ? `No synced campaign data found for "${args.campaignName}" in the last 30 days.`
            : 'No campaign data synced yet for the last 30 days — connect an ad account and sync campaigns first.',
        };
      }
      const top = data.campaigns.slice(0, 5);
      const lines = top.map(
        (c) =>
          `- ${c.name} (${c.status || 'unknown'}): ${money(c.spend)} spend, ${c.leads} lead(s), CPL ${c.cpl != null ? money(c.cpl) : '—'}, ${c.conversionRate != null ? c.conversionRate.toFixed(1) + '%' : '—'} conversion`
      );
      return {
        content: `Last 30 days: ${money(data.totals.spend)} total spend, ${data.totals.leads} lead(s), ${data.totals.conversionRate != null ? data.totals.conversionRate.toFixed(1) + '%' : '—'} conversion rate.\n${lines.join('\n')}`,
        meta: { kind: 'meta_campaign_performance', navigate: '/crm?tab=meta' },
      };
    },
  },
  {
    name: 'get_meta_salesperson_performance',
    module: 'meta_ads',
    description: 'Report how many Meta Ads leads each salesperson has handled and converted over the last 30 days. Optionally filtered by salesperson name.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        salesperson: { type: 'string', description: 'Salesperson name (or partial name) to filter by' },
      },
    },
    handler: async (args) => {
      const report = await getEmployeePerformanceReport({ since: daysAgoIso(29), until: todayIso() });
      const rows = args.salesperson
        ? report.rows.filter((r) => r.name.toLowerCase().includes(args.salesperson.toLowerCase()))
        : report.rows;
      if (rows.length === 0) {
        return {
          content: args.salesperson
            ? `No salesperson matching "${args.salesperson}" has any Meta leads assigned in the last 30 days.`
            : 'No Meta leads have been assigned to any salesperson in the last 30 days.',
        };
      }
      const lines = rows.map(
        (r) => `- ${r.name}: ${r.leadsHandled} lead(s) handled, ${r.converted} converted (${r.conversionRate != null ? r.conversionRate.toFixed(1) + '%' : '—'})`
      );
      return {
        content: `Meta Ads lead performance (last 30 days):\n${lines.join('\n')}`,
        meta: { kind: 'meta_salesperson_performance', navigate: '/crm?tab=meta' },
      };
    },
  },
];
