import { query } from '../config/db.js';
import { syncCampaignsForAdAccount } from '../controllers/metaCampaigns.controller.js';

const MS_PER_DAY = 86400000;

// A short rolling window, not the manual button's 30-day default —
// this runs frequently (every 3h, see metaCampaignSync.job.js), so it
// only needs to catch what's actually changed since the last tick (today
// + a couple of days of buffer for Meta's own reporting-attribution
// lag), not re-pull a month of history every time.
function rollingWindow() {
  const until = new Date().toISOString().slice(0, 10);
  const since = new Date(Date.now() - 2 * MS_PER_DAY).toISOString().slice(0, 10);
  return { since, until };
}

// Called by the scheduled job. Re-derives "which accounts need syncing"
// fresh from the database every tick (same self-healing shape as
// followUpCadence.service.js#findDueConversations) — only accounts whose
// parent meta_accounts row is still 'active' get synced; one revoked
// during a prior tick (see syncCampaignsForAdAccount's auth-error
// detection) naturally stops being picked up here without any extra
// bookkeeping. Every account is tried independently — one account's
// failure (rate limit, revoked token) never blocks the others in the
// same tick.
export async function runMetaCampaignAutoSync() {
  const { rows: adAccounts } = await query(
    `SELECT aa.* FROM meta_ad_accounts aa
     JOIN meta_accounts a ON a.id = aa.meta_account_id
     WHERE a.status = 'active'`
  );
  if (adAccounts.length === 0) return { accounts: 0 };

  const { since, until } = rollingWindow();
  let synced = 0;
  let failed = 0;

  for (const adAccount of adAccounts) {
    try {
      await syncCampaignsForAdAccount(adAccount, { since, until });
      synced++;
    } catch (err) {
      failed++;
      console.error(`[meta-campaign-auto-sync] account "${adAccount.name}" failed:`, err.message);
    }
  }

  return { accounts: adAccounts.length, synced, failed };
}
