import { registerJob } from '../index.js';
import { runMetaCampaignAutoSync } from '../../services/metaCampaignAutoSync.service.js';

// Every 3 hours — frequent enough that the Campaigns/Analytics/Reports
// tabs never go more than a few hours stale (the root cause of "not
// showing live data" was that campaign/spend sync only ever happened on
// a manual button click, with nothing scheduled at all), infrequent
// enough to stay well inside Meta Graph API rate limits for a
// single-tenant app's few ad accounts.
export function register() {
  registerJob('meta-campaign-auto-sync', '0 */3 * * *', runMetaCampaignAutoSync);
}
