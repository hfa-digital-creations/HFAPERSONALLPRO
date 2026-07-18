import { query } from '../config/db.js';
import { decrypt } from './encryption.service.js';
import { getDefaultPhoneNumberWithToken, sendTemplateMessage } from './whatsapp.service.js';
import { getReportTemplate } from './whatsappTemplates.service.js';
import { fetchMetaLeadsDashboard } from '../controllers/metaLeads.controller.js';
import { fetchCampaignAnalytics } from '../controllers/metaCampaigns.controller.js';
import { getEmployeePerformanceReport } from './metaReports.service.js';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

// Reuses Phase 47/48/52's own report functions directly rather than
// re-deriving these numbers a second time — the same "one shared place"
// principle Phase 53's AI tools already followed for the exact same
// data. Scoped to Meta Ads/CRM numbers this app's Phase 47-58 arc
// actually built and can honestly report on — not a full business P&L,
// which nothing in this WhatsApp roadmap ever touched.
export async function buildDailySummary() {
  const today = todayIso();
  const [dashboard, campaigns, employees] = await Promise.all([
    fetchMetaLeadsDashboard(),
    fetchCampaignAnalytics({ since: today, until: today }),
    getEmployeePerformanceReport({ since: today, until: today }),
  ]);

  const dateLabel = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

  const campaignLine =
    campaigns.totals.leads > 0 || campaigns.totals.spend > 0
      ? `Spend ₹${campaigns.totals.spend.toLocaleString('en-IN')}, ${campaigns.totals.leads} lead(s), ${campaigns.totals.conversionRate != null ? campaigns.totals.conversionRate.toFixed(1) + '%' : '—'} conversion`
      : 'No campaign activity recorded today.';

  const employeeLine = employees.rows.length
    ? employees.rows.map((r) => `${r.name}: ${r.leadsHandled} handled, ${r.converted} converted`).join('; ')
    : 'No leads assigned today.';

  return (
    `Daily Business Digest — ${dateLabel}\n\n` +
    `Meta Ads Leads: ${dashboard.todayLeads} today, ${dashboard.thisWeekLeads} this week, ${dashboard.totalLeads} total.\n\n` +
    `Campaign Performance (today): ${campaignLine}\n\n` +
    `Salesperson Performance (today): ${employeeLine}`
  );
}

// The scheduled job's handler. Deliberately always sends immediately —
// unlike the lead-facing autonomy toggle (Phase 55), the recipient here
// is the business owner themselves, not an external customer, so the
// "AI messaging a real person with no human in the loop" risk the
// autonomy setting exists for doesn't apply.
export async function runDailyExecutiveReport() {
  const { rows } = await query(
    `SELECT executive_report_phone, executive_report_time
     FROM workspace_settings
     WHERE executive_report_phone IS NOT NULL
       AND (executive_report_last_sent_date IS NULL OR executive_report_last_sent_date < CURRENT_DATE)
       AND to_char(now(), 'HH24:MI') >= executive_report_time`
  );
  if (rows.length === 0) return { sent: false };

  const { executive_report_phone: phone } = rows[0];

  const template = await getReportTemplate();
  if (!template) return { sent: false, reason: 'no report template configured' };

  const target = await getDefaultPhoneNumberWithToken();
  if (!target) return { sent: false, reason: 'no connected WhatsApp account' };

  const summary = await buildDailySummary();

  // The whole send attempt is caught, not just individual steps — a bad
  // token (decrypt throwing) and a bad Graph API call both need the same
  // outcome: recorded as a real failure, last_sent_date still set so a
  // persistent problem (e.g. a revoked token) doesn't retry-spam every 5
  // minutes for the rest of the day, and the admin sees why in
  // whatsapp_messages rather than the job just silently never firing.
  let result;
  let error = null;
  try {
    const accessToken = decrypt(target.encrypted_token);
    result = await sendTemplateMessage({
      phoneNumberId: target.phone_number_id,
      accessToken,
      to: phone,
      templateName: template.name,
      languageCode: template.languageCode,
      params: [summary],
    });
  } catch (err) {
    error = err.message;
    result = { waMessageId: null };
  }

  await query(
    `INSERT INTO whatsapp_messages (wa_message_id, phone_number_id, direction, message_type, template_name, body, status, error)
     VALUES ($1,$2,'outbound','template',$3,$4,$5,$6)`,
    [result.waMessageId, target.id, template.name, summary, result.waMessageId ? 'sent' : 'failed', error]
  );

  await query(`UPDATE workspace_settings SET executive_report_last_sent_date = CURRENT_DATE`);

  return error ? { sent: false, reason: error } : { sent: true, waMessageId: result.waMessageId };
}
