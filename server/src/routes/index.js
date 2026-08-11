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
import { requireAuth, requireFeature } from '../middleware/auth.js';

export const apiRouter = Router();

apiRouter.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

apiRouter.use('/auth', authRouter);
apiRouter.use('/super-admin', superAdminRouter);
apiRouter.use('/organizations', organizationsRouter);
// Only routers that map 1:1 to a single sidebar module are gated here —
// invoices/proposals/finance/system are shared across several pages
// (Finance, Analytics, Documents all read from them), so per-user feature
// disabling for those is enforced on the frontend (nav + route guard)
// instead of splitting those routers apart just to gate them.
apiRouter.use('/clients', requireAuth, requireFeature('crm'), clientsRouter);
apiRouter.use('/deals', requireAuth, requireFeature('crm'), dealsRouter);
apiRouter.use('/crm/meta', requireAuth, requireFeature('crm'), crmMetaRouter);
apiRouter.use('/whatsapp-web', requireAuth, requireFeature('crm'), whatsappWebRouter);
apiRouter.use('/projects', requireAuth, requireFeature('projects'), projectsRouter);
apiRouter.use('/dashboard', dashboardRouter);
apiRouter.use('/ai', aiRouter);
apiRouter.use('/proposals', proposalsRouter);
apiRouter.use('/invoices', invoicesRouter);
apiRouter.use('/knowledge', requireAuth, requireFeature('knowledge'), knowledgeRouter);
apiRouter.use('/marketing', requireAuth, requireFeature('marketing'), marketingRouter);
apiRouter.use('/research', requireAuth, requireFeature('research'), researchRouter);
apiRouter.use('/finance', financeRouter);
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
