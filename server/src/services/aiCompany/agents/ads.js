import { query } from '../../../config/db.js';
import { requestApproval, notifyOwners } from '../helpers.js';

/**
 * AI Ads Manager: reviews every running Meta campaign's last 7 days and makes
 * small, safe changes. Rules (conservative on purpose):
 *  - spend below the minimum → too early to judge, leave it;
 *  - real spend and zero results → pause it;
 *  - results at a good cost → raise the daily budget by at most maxChangePct,
 *    never above adsMaxDailyBudget (anything above goes to the Approval Inbox).
 * The AI never adds money to the account — that stays with the owner.
 */

async function adAccounts() {
  const { rows } = await query(
    `SELECT a.id, a.ad_account_id, a.name FROM meta_ad_accounts a WHERE EXISTS (SELECT 1 FROM meta_campaigns c WHERE c.ad_account_id = a.id AND c.status = 'ACTIVE')`
  );
  return rows;
}

async function optimizeAds(_input, ctx) {
  const { limits, dryRun } = ctx;
  const accounts = await adAccounts();
  if (!accounts.length) return { summary: 'No running ad campaigns.', skipped: true };
  const { getAccountBilling, getCampaignDetail } = await import('../../metaAdsExtras.service.js');
  const { setStatus, setBudget } = await import('../../metaManage.service.js');
  const actions = [];

  for (const acc of accounts) {
    const billing = await getAccountBilling(acc.id).catch(() => null);
    if (billing && (!billing.healthy || (billing.spendCap != null && billing.amountSpent >= billing.spendCap - 1))) {
      await notifyOwners(ctx.organizationId, 'Ads are stopped — add funds', `${billing.name}: ${billing.healthy ? 'spend limit reached' : billing.status}. Add funds / raise the limit here: ${billing.billingUrl}`, '/crm?tab=meta');
      actions.push({ account: acc.name, action: 'told owner to add funds' });
      continue;
    }
    const { rows: campaigns } = await query(`SELECT campaign_id, name FROM meta_campaigns WHERE ad_account_id = $1 AND status = 'ACTIVE'`, [acc.id]);
    for (const c of campaigns) {
      const d = await getCampaignDetail(acc.id, c.campaign_id);
      const results = d.last7.leads + d.last7.messages;
      const spend = d.last7.spend;
      const base = { campaign: c.name, spend, results, costPerResult: results ? Math.round(spend / results) : null };
      if (spend < limits.adsMinSpendToJudge) {
        actions.push({ ...base, action: 'too early to judge' });
        continue;
      }
      if (results === 0) {
        if (!dryRun) await setStatus(acc.id, c.campaign_id, 'PAUSED');
        actions.push({ ...base, action: dryRun ? 'would pause (no results)' : 'paused — no results' });
        continue;
      }
      // Has results: scale the ad sets with a daily budget, within the cap.
      for (const set of d.adSets.filter((s) => s.effective_status === 'ACTIVE' && s.daily_budget)) {
        const now = Number(set.daily_budget) / 100;
        const next = Math.round(now * (1 + limits.adsMaxChangePct / 100));
        if (next > limits.adsMaxDailyBudget) {
          if (!dryRun)
            await requestApproval(ctx, {
              kind: 'ads_budget',
              summary: `Raise "${c.name}" daily budget ₹${now} → ₹${next}? It got ${results} result(s) for ₹${Math.round(spend)} in 7 days. This is above your ₹${limits.adsMaxDailyBudget}/day limit.`,
              payload: { adAccountId: acc.id, objectId: set.id, daily: next },
            });
          actions.push({ ...base, adSet: set.name, action: `asked owner to approve ₹${now} → ₹${next}` });
        } else {
          if (!dryRun) await setBudget(acc.id, set.id, { daily: next });
          actions.push({ ...base, adSet: set.name, action: `${dryRun ? 'would raise' : 'raised'} daily budget ₹${now} → ₹${next}` });
        }
      }
    }
  }
  return { summary: `Reviewed ads: ${actions.map((a) => `${a.campaign || a.account}: ${a.action}`).join('; ')}`.slice(0, 500), output: { actions } };
}

export const ads = {
  name: 'AI Ads Manager',
  role: 'Watches Meta ads daily, pauses losers, scales winners within your limits',
  tasks: { optimize_ads: optimizeAds },
};
