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
import {
  listRoutingRules,
  createRoutingRule,
  updateRoutingRule,
  toggleRoutingRule,
  deleteRoutingRule,
  listRoutingLog,
} from '../controllers/metaRouting.controller.js';
import { getReport, exportReportCsv, exportReportPdf } from '../controllers/metaReports.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  imageUpload,
  getManageMeta,
  getInterests,
  getLocations,
  getLeadForms,
  getManagedCampaigns,
  createCampaign,
  updateStatus,
  updateBudget,
  aiDraftCampaign,
} from '../controllers/metaManage.controller.js';
import { photoUpload, create as agentCreate, list as agentList, get as agentGet, answer as agentAnswer, publish as agentPublish, creative as agentCreative, replaceMedia as agentReplaceMedia } from '../controllers/metaCampaignAgent.controller.js';
import { getBilling, updateSpendCap, duplicate, campaignDetail, audiences, audienceFromCrm, lookalike } from '../controllers/metaAdsExtras.controller.js';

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
crmMetaRouter.get('/routing/rules', requireAuth, listRoutingRules);
crmMetaRouter.post('/routing/rules', requireAuth, createRoutingRule);
crmMetaRouter.patch('/routing/rules/:id', requireAuth, updateRoutingRule);
crmMetaRouter.patch('/routing/rules/:id/active', requireAuth, toggleRoutingRule);
crmMetaRouter.delete('/routing/rules/:id', requireAuth, deleteRoutingRule);
crmMetaRouter.get('/routing/log', requireAuth, listRoutingLog);
crmMetaRouter.get('/reports/:type', requireAuth, getReport);
crmMetaRouter.get('/reports/:type/export.csv', requireAuth, exportReportCsv);
crmMetaRouter.get('/reports/:type/export.pdf', requireAuth, exportReportPdf);

// Campaign Manager — creates/edits real campaigns (can spend money), so admins only.
const adsAdmin = [requireAuth, requireRole('super_admin', 'owner', 'admin')];
crmMetaRouter.get('/manage/meta', ...adsAdmin, getManageMeta);
crmMetaRouter.get('/manage/interests', ...adsAdmin, getInterests);
crmMetaRouter.get('/manage/locations', ...adsAdmin, getLocations);
crmMetaRouter.get('/manage/pages/:pageId/lead-forms', ...adsAdmin, getLeadForms);
crmMetaRouter.get('/manage/campaigns', ...adsAdmin, getManagedCampaigns);
crmMetaRouter.post('/manage/campaigns', ...adsAdmin, imageUpload.single('image'), createCampaign);
crmMetaRouter.post('/manage/objects/:objectId/status', ...adsAdmin, updateStatus);
crmMetaRouter.post('/manage/objects/:objectId/budget', ...adsAdmin, updateBudget);
crmMetaRouter.post('/manage/ai-draft', ...adsAdmin, aiDraftCampaign);
crmMetaRouter.get('/manage/billing', ...adsAdmin, getBilling);
crmMetaRouter.post('/manage/billing/spend-cap', ...adsAdmin, updateSpendCap);
crmMetaRouter.post('/manage/campaigns/:campaignId/duplicate', ...adsAdmin, duplicate);
crmMetaRouter.get('/manage/campaigns/:campaignId/detail', ...adsAdmin, campaignDetail);
crmMetaRouter.get('/manage/audiences', ...adsAdmin, audiences);
crmMetaRouter.post('/manage/audiences/from-crm', ...adsAdmin, audienceFromCrm);
crmMetaRouter.post('/manage/audiences/lookalike', ...adsAdmin, lookalike);
// AI Campaign Agent
crmMetaRouter.get('/agent', ...adsAdmin, agentList);
crmMetaRouter.post('/agent', ...adsAdmin, agentCreate);
crmMetaRouter.get('/agent/:id', ...adsAdmin, agentGet);
crmMetaRouter.post('/agent/:id/answers', ...adsAdmin, photoUpload.array('photos', 3), agentAnswer);
crmMetaRouter.post('/agent/:id/publish', ...adsAdmin, agentPublish);
crmMetaRouter.get('/agent/:id/creatives/:variant', ...adsAdmin, agentCreative);
crmMetaRouter.post('/agent/:id/creatives/:variant', ...adsAdmin, photoUpload.single('file'), agentReplaceMedia);
