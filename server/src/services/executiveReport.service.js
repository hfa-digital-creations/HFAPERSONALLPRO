import { query } from '../config/db.js';
import { sendMessageByPhone, getAutomationDefaultAccount } from './whatsappWeb.service.js';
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
  const [dashboard, campaigns, employees, whatsappLeadsResult] = await Promise.all([
    fetchMetaLeadsDashboard(),
    fetchCampaignAnalytics({ since: today, until: today }),
    getEmployeePerformanceReport({ since: today, until: today }),
    // Per an explicit user request: the daily report should also cover
    // leads captured through WhatsApp Web auto-lead-creation, not just
    // Meta Ads — a separate source, so a separate section rather than
    // folding it into the Meta Ads line above.
    query(
      `SELECT name, phone, ai_summary FROM clients
       WHERE source = 'whatsapp_web' AND created_at::date = CURRENT_DATE
       ORDER BY created_at DESC`
    ),
  ]);

  const dateLabel = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

  const campaignLine =
    campaigns.totals.leads > 0 || campaigns.totals.spend > 0
      ? `Spend ₹${campaigns.totals.spend.toLocaleString('en-IN')}, ${campaigns.totals.leads} lead(s), ${campaigns.totals.conversionRate != null ? campaigns.totals.conversionRate.toFixed(1) + '%' : '—'} conversion`
      : 'No campaign activity recorded today.';

  const employeeLine = employees.rows.length
    ? employees.rows.map((r) => `${r.name}: ${r.leadsHandled} handled, ${r.converted} converted`).join('; ')
    : 'No leads assigned today.';

  const whatsappLeadsLine = whatsappLeadsResult.rows.length
    ? whatsappLeadsResult.rows.map((r) => `${r.name} (${r.phone})${r.ai_summary ? ` — ${r.ai_summary}` : ''}`).join('\n')
    : 'No new WhatsApp leads today.';

  return (
    `Daily Business Digest — ${dateLabel}\n\n` +
    `Meta Ads Leads: ${dashboard.todayLeads} today, ${dashboard.thisWeekLeads} this week, ${dashboard.totalLeads} total.\n\n` +
    `Campaign Performance (today): ${campaignLine}\n\n` +
    `Salesperson Performance (today): ${employeeLine}\n\n` +
    `New WhatsApp Leads Today (${whatsappLeadsResult.rows.length}):\n${whatsappLeadsLine}`
  );
}

// The scheduled job's handler. Deliberately always sends immediately —
// unlike the lead-facing autonomy toggle, the recipient here is the
// business owner themselves, not an external customer, so the "AI
// messaging a real person with no human in the loop" risk the autonomy
// setting exists for doesn't apply. No template lookup anymore —
// whatsapp-web.js sends free text directly.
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

  let account;
  try {
    account = await getAutomationDefaultAccount();
  } catch (err) {
    return { sent: false, reason: err.message };
  }

  const summary = await buildDailySummary();

  // The send attempt is caught rather than left to throw past this
  // function — a failed send still marks last_sent_date below so a
  // persistent problem doesn't retry-spam every few minutes for the rest
  // of the day; the caller sees the real reason in the return value.
  let result;
  let error = null;
  try {
    result = await sendMessageByPhone({ accountId: account.id, phone, body: summary, senderType: 'ai' });
  } catch (err) {
    error = err.message;
  }

  await query(`UPDATE workspace_settings SET executive_report_last_sent_date = CURRENT_DATE`);

  return error ? { sent: false, reason: error } : { sent: true, waMessageId: result.wa_message_id };
}
