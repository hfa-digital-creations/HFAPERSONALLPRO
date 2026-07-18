import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listLeads = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT l.*, p.name AS page_name, f.name AS form_name, c.name AS client_name, c.owner_id AS client_owner_id
     FROM meta_leads l
     LEFT JOIN meta_pages p ON p.id = l.page_id
     LEFT JOIN meta_lead_forms f ON f.id = l.form_id
     LEFT JOIN clients c ON c.id = l.client_id
     ORDER BY COALESCE(l.created_time, l.synced_at) DESC
     LIMIT 200`
  );
  res.json({ leads: rows });
});

// Lead-funnel dashboard only — Cost Per Lead, Total Spend, Conversion
// Rate, and Campaign Performance now live in GET /crm/meta/campaigns/
// analytics (Phase 48), which joins meta_campaign_insights with real
// spend/impressions data. Not blended in here since this endpoint
// answers "how many leads" and that one answers "how are my campaigns
// performing financially" — two different questions.
//
// Extracted (Phase 53) so the AI tool registry's get_meta_leads_summary
// can call the exact same real numbers instead of re-deriving this SQL
// a second time — same "one shared place" principle as Phase 52's
// fetchCampaignAnalytics extraction.
export async function fetchMetaLeadsDashboard() {
  const [accounts, pages, adAccounts, forms, totalLeads, today, week, month, latest] = await Promise.all([
    query(`SELECT COUNT(*)::int AS count FROM meta_accounts WHERE status = 'active'`),
    query(`SELECT COUNT(*)::int AS count FROM meta_pages`),
    query(`SELECT COUNT(*)::int AS count FROM meta_ad_accounts`),
    query(`SELECT COUNT(*)::int AS count FROM meta_lead_forms WHERE status = 'ACTIVE' OR status IS NULL`),
    query(`SELECT COUNT(*)::int AS count FROM meta_leads`),
    query(`SELECT COUNT(*)::int AS count FROM meta_leads WHERE synced_at::date = CURRENT_DATE`),
    query(`SELECT COUNT(*)::int AS count FROM meta_leads WHERE synced_at >= date_trunc('week', CURRENT_DATE)`),
    query(`SELECT COUNT(*)::int AS count FROM meta_leads WHERE synced_at >= date_trunc('month', CURRENT_DATE)`),
    query(
      `SELECT l.*, p.name AS page_name, f.name AS form_name FROM meta_leads l
       LEFT JOIN meta_pages p ON p.id = l.page_id
       LEFT JOIN meta_lead_forms f ON f.id = l.form_id
       ORDER BY COALESCE(l.created_time, l.synced_at) DESC LIMIT 10`
    ),
  ]);

  return {
    connectedAccounts: accounts.rows[0].count,
    connectedPages: pages.rows[0].count,
    connectedAdAccounts: adAccounts.rows[0].count,
    activeLeadForms: forms.rows[0].count,
    totalLeads: totalLeads.rows[0].count,
    todayLeads: today.rows[0].count,
    thisWeekLeads: week.rows[0].count,
    thisMonthLeads: month.rows[0].count,
    latestLeads: latest.rows,
  };
}

export const getDashboard = asyncHandler(async (req, res) => {
  res.json(await fetchMetaLeadsDashboard());
});
