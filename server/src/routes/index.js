import { Router } from 'express';
import { authRouter } from './auth.routes.js';
import { clientsRouter } from './clients.routes.js';
import { projectsRouter } from './projects.routes.js';
import { dashboardRouter } from './dashboard.routes.js';
import { aiRouter } from './ai.routes.js';
import { proposalsRouter } from './proposals.routes.js';
import { invoicesRouter } from './invoices.routes.js';
import { knowledgeRouter } from './knowledge.routes.js';
import { marketingRouter } from './marketing.routes.js';
import { researchRouter } from './research.routes.js';
import { financeRouter } from './finance.routes.js';
import { hrRouter } from './hr.routes.js';
import { systemRouter } from './system.routes.js';
import { dealsRouter } from './deals.routes.js';
import { supportRouter } from './support.routes.js';
import { crmMetaRouter } from './crmMeta.routes.js';
import { handleCallback as handleMetaCallback } from '../controllers/metaAuth.controller.js';
import { metaWebhookRouter } from './metaWebhook.routes.js';
import { razorpayWebhookRouter } from './razorpayWebhook.routes.js';
import { notificationsRouter } from './notifications.routes.js';
import { automationRouter } from './automation.routes.js';
import { automationActionsRouter } from './automationActions.routes.js';
import { whatsappWebRouter } from './whatsappWeb.routes.js';
import { whatsappWebInternalRouter } from './whatsappWebInternal.routes.js';
import { trashRouter } from './trash.routes.js';
import { serviceRateCardsRouter } from './serviceRateCard.routes.js';
import { superAdminRouter } from './superAdmin.routes.js';
import { organizationsRouter } from './organizations.routes.js';
import { plansRouter } from './plans.routes.js';
import { vouchersRouter } from './vouchers.routes.js';
import { promoCampaignsRouter } from './promoCampaigns.routes.js';
import { revenueRouter } from './revenue.routes.js';
import { salesCallerRouter } from './salesCaller.routes.js';
import { systemHealthRouter } from './systemHealth.routes.js';
import { aiCompanyRouter } from './aiCompany.routes.js';
import { requireAuth, requireFeature } from '../middleware/auth.js';
import { blockSuperAdmin } from '../services/permissions.service.js';

export const apiRouter = Router();

apiRouter.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

// Signed, expiring public links to stored media (Instagram fetches post images/videos from here).
apiRouter.get('/public/media/:token', async (req, res, next) => {
  try {
    const { readPublicMediaToken } = await import('../services/publicMedia.service.js');
    const key = readPublicMediaToken(req.params.token);
    if (!key) return res.status(404).json({ error: 'Link expired or invalid' });
    const { streamObjectToResponse } = await import('../services/storage.service.js');
    const type = /\.mp4$/i.test(key) ? 'video/mp4' : /\.mov$/i.test(key) ? 'video/quicktime' : /\.png$/i.test(key) ? 'image/png' : 'image/jpeg';
    await streamObjectToResponse(key, res, { contentType: type });
  } catch (err) {
    next(err);
  }
});

// Free mini-audit page sent to Lead Gen prospects (public, unguessable token).
apiRouter.get('/public/audit/:token', async (req, res, next) => {
  try {
    const { renderPublicAudit } = await import('../services/aiCompany/publicAudit.js');
    const html = await renderPublicAudit(req.params.token);
    if (!html) return res.status(404).type('html').send('<p style="font-family:sans-serif">This audit link has expired.</p>');
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:").type('html').send(html);
  } catch (err) {
    next(err);
  }
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/super-admin', superAdminRouter);
apiRouter.use('/organizations', organizationsRouter);
apiRouter.use('/plans', plansRouter);
apiRouter.use('/vouchers', vouchersRouter);
// Only routers that map 1:1 to a single sidebar module are gated here —
// invoices/proposals/finance/system are shared across several pages
// (Finance, Analytics, Documents all read from them), so per-user feature
// disabling for those is enforced on the frontend (nav + route guard)
// instead of splitting those routers apart just to gate them.
apiRouter.use('/clients', requireAuth, requireFeature('crm'), clientsRouter);
apiRouter.use('/deals', requireAuth, requireFeature('crm'), dealsRouter);
// Meta's OAuth redirect lands here straight from facebook.com — a plain
// browser navigation with no Authorization header — so it must sit in front
// of the auth-gated mount below (which otherwise rejected every connect with
// 401). It is still protected: handleCallback only accepts a short-lived,
// signed `state` token issued to the logged-in user who started the connect.
apiRouter.get('/crm/meta/callback', handleMetaCallback);
apiRouter.use('/crm/meta', requireAuth, requireFeature('crm'), crmMetaRouter);
apiRouter.use('/campaigns', requireAuth, requireFeature('crm'), promoCampaignsRouter);
apiRouter.use('/revenue', revenueRouter);
apiRouter.use('/sales-caller', salesCallerRouter);
apiRouter.use('/system-health', systemHealthRouter);
apiRouter.use('/ai-company', aiCompanyRouter);
apiRouter.use('/whatsapp-web', requireAuth, requireFeature('crm'), whatsappWebRouter);
apiRouter.use('/projects', requireAuth, requireFeature('projects'), projectsRouter);
apiRouter.use('/dashboard', dashboardRouter);
apiRouter.use('/ai', aiRouter);
apiRouter.use('/proposals', proposalsRouter);
apiRouter.use('/invoices', invoicesRouter);
apiRouter.use('/knowledge', requireAuth, requireFeature('knowledge'), knowledgeRouter);
apiRouter.use('/marketing', requireAuth, requireFeature('marketing'), marketingRouter);
apiRouter.use('/research', requireAuth, requireFeature('research'), researchRouter);
// Finance is confidential — unlike every other module, a super admin is
// never let in here, not even while "viewing as" an organization (see
// permissions.service.js#blockSuperAdmin). A real admin/employee is
// unaffected; requireAuth must run first here since financeRouter's own
// internal requireAuth wouldn't have set req.user yet at this point.
apiRouter.use('/finance', requireAuth, blockSuperAdmin('Finance data is confidential and not accessible to super admins.'), financeRouter);
apiRouter.use('/hr', requireAuth, requireFeature('hr'), hrRouter);
apiRouter.use('/system', systemRouter);
apiRouter.use('/support', requireAuth, requireFeature('support'), supportRouter);
apiRouter.use('/trash', trashRouter);
apiRouter.use('/service-rate-cards', serviceRateCardsRouter);
apiRouter.use('/webhooks/meta', metaWebhookRouter);
apiRouter.use('/webhooks/razorpay', razorpayWebhookRouter);
apiRouter.use('/notifications', notificationsRouter);
apiRouter.use('/automation', requireAuth, requireFeature('automation'), automationRouter);
apiRouter.use('/automation/actions', automationActionsRouter);
apiRouter.use('/internal/whatsapp-web', whatsappWebInternalRouter);
