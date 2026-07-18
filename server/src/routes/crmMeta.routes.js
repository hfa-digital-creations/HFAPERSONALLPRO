import { Router } from 'express';
import {
  getConnectUrl,
  handleCallback,
  listAccounts,
  disconnectAccount,
  syncPageLeads,
} from '../controllers/metaAuth.controller.js';
import { listLeads, getDashboard } from '../controllers/metaLeads.controller.js';
import { syncCampaigns, getCampaignAnalytics } from '../controllers/metaCampaigns.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const crmMetaRouter = Router();

// Not behind requireAuth — Meta redirects the browser here directly with
// no Authorization header; the signed `state` param (see
// metaAuth.controller.js) is what ties this back to the right user.
crmMetaRouter.get('/callback', handleCallback);

crmMetaRouter.get('/connect-url', requireAuth, getConnectUrl);
crmMetaRouter.get('/accounts', requireAuth, listAccounts);
crmMetaRouter.post('/accounts/:id/disconnect', requireAuth, disconnectAccount);
crmMetaRouter.post('/pages/:pageId/sync-leads', requireAuth, syncPageLeads);
crmMetaRouter.get('/leads', requireAuth, listLeads);
crmMetaRouter.get('/dashboard', requireAuth, getDashboard);
crmMetaRouter.post('/ad-accounts/:id/sync-campaigns', requireAuth, syncCampaigns);
crmMetaRouter.get('/campaigns/analytics', requireAuth, getCampaignAnalytics);
