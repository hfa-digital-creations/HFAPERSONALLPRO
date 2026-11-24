import { query } from '../config/db.js';
import { computeFinance } from './financeMetrics.service.js';

/**
 * Live dashboard: one call that gathers the real, calculated numbers from
 * every part of the business — the SAME functions the Finance, CRM,
 * Projects, Marketing and AI Company pages use, so the figures always agree.
 * Slow outside calls (Instagram, Meta billing) are cached for 10 minutes.
 */

const cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = await fn().catch((err) => ({ error: err.message }));
  cache.set(key, { at: Date.now(), value });
  return value;
}

const one = async (sql, params) => (await query(sql, params)).rows[0] || {};

export async function liveDashboard(orgId) {
  const { crmMetrics } = await import('./aiCompany/agents/crm.js');
  const [finance, crm, today, projects, ai, marketing, errors] = await Promise.all([
    computeFinance(orgId),
    crmMetrics(orgId),
    one(
      `SELECT
         (SELECT count(*)::int FROM clients WHERE organization_id = $1 AND deleted_at IS NULL AND created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') AS new_leads,
         (SELECT count(*)::int FROM whatsapp_web_messages m JOIN whatsapp_web_chats ch ON ch.id = m.chat_id JOIN whatsapp_web_accounts a ON a.id = ch.whatsapp_web_account_id
           WHERE NOT ch.is_group AND m.direction = 'inbound' AND m.created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') AS messages_in,
         (SELECT count(*)::int FROM whatsapp_web_messages m JOIN whatsapp_web_chats ch ON ch.id = m.chat_id
           WHERE NOT ch.is_group AND m.direction = 'outbound' AND m.created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') AS messages_out,
         (SELECT count(*)::int FROM sales_calls WHERE organization_id = $1 AND started_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') AS calls,
         (SELECT count(*)::int FROM invoices WHERE organization_id = $1 AND deleted_at IS NULL AND status = 'paid' AND updated_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') AS invoices_paid,
         (SELECT count(*)::int FROM tasks t JOIN projects p ON p.id = t.project_id WHERE p.organization_id = $1 AND t.deleted_at IS NULL AND t.status <> 'done' AND t.due_date = current_date) AS tasks_due`,
      [orgId]
    ),
    one(
      `SELECT count(*) FILTER (WHERE health = 'on_track')::int AS on_track, count(*) FILTER (WHERE health = 'at_risk')::int AS at_risk,
              count(*) FILTER (WHERE health = 'late')::int AS late, count(*)::int AS running,
              (SELECT count(*)::int FROM tasks t JOIN projects p2 ON p2.id = t.project_id WHERE p2.organization_id = $1 AND t.deleted_at IS NULL AND t.status <> 'done' AND t.due_date < current_date) AS overdue_tasks
       FROM projects WHERE organization_id = $1 AND deleted_at IS NULL AND status IN ('planning', 'active')`,
      [orgId]
    ),
    one(
      `SELECT count(*) FILTER (WHERE status = 'done')::int AS done, count(*) FILTER (WHERE status IN ('queued', 'running'))::int AS working,
              count(*) FILTER (WHERE status = 'failed')::int AS failed,
              (SELECT count(*)::int FROM ai_approvals WHERE organization_id = $1 AND status = 'pending') AS approvals,
              (SELECT left(brief, 400) FROM ceo_briefs WHERE organization_id = $1 AND kind = 'daily' AND brief NOT LIKE 'Evening%' AND brief NOT LIKE 'Marketing%' ORDER BY created_at DESC LIMIT 1) AS brief,
              (SELECT s.enabled FROM ai_company_settings s WHERE s.organization_id = $1) AS enabled,
              (SELECT s.dry_run FROM ai_company_settings s WHERE s.organization_id = $1) AS dry_run
       FROM agent_tasks WHERE organization_id = $1 AND created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`,
      [orgId]
    ),
    cached(`ig:${orgId}`, 10 * 60e3, async () => {
      const { instagramPerformance } = await import('./aiCompany/agents/marketing.js');
      const ig = await instagramPerformance(12);
      if (!ig) return { error: 'Instagram not connected' };
      const last30 = ig.posts.filter((p) => new Date(p.date) > new Date(Date.now() - 30 * 86400e3));
      return {
        account: ig.account,
        posts30d: last30.length,
        likes30d: last30.reduce((a, p) => a + p.likes, 0),
        comments30d: last30.reduce((a, p) => a + p.comments, 0),
        best: [...ig.posts].sort((a, b) => b.engagement - a.engagement)[0] || null,
      };
    }),
    one(`SELECT count(*)::int AS open FROM app_errors WHERE status IN ('open', 'fixing')`, []),
  ]);
  const content = await one(
    `SELECT count(*) FILTER (WHERE status = 'posted' AND published_at > now() - interval '7 days')::int AS posted_7d,
            count(*) FILTER (WHERE status <> 'posted' AND scheduled_for BETWEEN current_date AND current_date + 7)::int AS next_7d
     FROM content_items WHERE organization_id = $1 AND deleted_at IS NULL`,
    [orgId]
  );
  const ads = await cached(`ads:${orgId}`, 10 * 60e3, async () => {
    const { rows } = await query(`SELECT a.id FROM meta_ad_accounts a ORDER BY (SELECT count(*) FROM meta_campaigns c WHERE c.ad_account_id = a.id) DESC LIMIT 1`);
    const active = (await query(`SELECT count(*)::int AS n FROM meta_campaigns WHERE status = 'ACTIVE'`)).rows[0].n;
    if (!rows[0]) return { activeCampaigns: active };
    const { getAccountBilling } = await import('./metaAdsExtras.service.js');
    const b = await getAccountBilling(rows[0].id);
    return { activeCampaigns: active, account: b.name, balance: b.balance, spentTotal: b.amountSpent, spendCap: b.spendCap, capReached: b.spendCap != null && b.amountSpent >= b.spendCap - 1, healthy: b.healthy };
  });

  // What needs the owner — computed, in priority order.
  const attention = [];
  if (ai.approvals) attention.push({ level: 'high', text: `${ai.approvals} AI request(s) waiting for your approval`, link: '/ai-company?tab=approvals' });
  if (ads?.capReached) attention.push({ level: 'high', text: 'Meta ads stopped — ad account has no funds / reached its limit', link: '/crm?tab=meta&sub=manage' });
  if (finance.receivables.aging.days31to60 + finance.receivables.aging.days60plus > 0)
    attention.push({ level: 'high', text: `₹${(finance.receivables.aging.days31to60 + finance.receivables.aging.days60plus).toLocaleString('en-IN')} unpaid for over 30 days`, link: '/finance' });
  if (crm.hot) attention.push({ level: 'high', text: `${crm.hot} hot lead(s) ready to close`, link: '/ai-company?tab=qualification' });
  if (projects.late || projects.at_risk) attention.push({ level: 'medium', text: `${projects.late || 0} late and ${projects.at_risk || 0} at-risk project(s)`, link: '/projects' });
  if (crm.stalled) attention.push({ level: 'medium', text: `${crm.stalled} deal(s) with no contact for 10+ days`, link: '/crm?tab=deals' });
  if (finance.cashForecast30.net < 0) attention.push({ level: 'medium', text: `Cash forecast for the next 30 days is negative (₹${finance.cashForecast30.net.toLocaleString('en-IN')})`, link: '/finance' });
  if (content.next_7d === 0) attention.push({ level: 'low', text: 'No posts scheduled for the next 7 days', link: '/growth?section=marketing' });
  if (errors.open) attention.push({ level: 'low', text: `${errors.open} app error(s) being looked at`, link: '/settings' });

  return {
    asOf: new Date().toISOString(),
    finance: {
      thisMonth: finance.thisMonth,
      lastMonth: finance.lastMonth,
      growth: finance.growth,
      receivables: finance.receivables,
      cashForecast30: finance.cashForecast30,
      trend: finance.trend,
    },
    crm,
    today,
    projects,
    ai,
    marketing: { instagram: marketing, content },
    ads,
    attention,
  };
}
