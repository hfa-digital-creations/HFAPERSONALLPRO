import { Router } from 'express';
import {
  generate,
  list,
  remove,
  updateContent,
  toolsCatalog,
  runTool,
  createMarketingPlan,
  listMarketingPlans,
  getMarketingPlan,
  deleteMarketingPlan,
  planToCalendar,
} from '../controllers/marketing.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const marketingRouter = Router();

marketingRouter.use(requireAuth);

// AI Marketing Manager: live Instagram results, upcoming posts, learned rules; run it now.
marketingRouter.get('/ai', async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { getSettings } = await import('../services/aiCompany/settings.js');
    const { marketingOverview } = await import('../services/aiCompany/agents/marketing.js');
    const orgId = getEffectiveOrganizationId(req);
    res.json(await marketingOverview(orgId, (await getSettings(orgId)).limits));
  } catch (err) {
    next(err);
  }
});
marketingRouter.post('/ai/run', async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { runNow } = await import('../services/aiCompany/company.service.js');
    const map = {
      review: { agent: 'marketing', type: 'marketing_review' },
      plan: { agent: 'strategist', type: 'agency_content_plan' },
      clients: { agent: 'marketing', type: 'plan_client_content' },
      publish: { agent: 'content', type: 'publish_today' },
    };
    const job = map[req.body?.job] || map.review;
    res.status(201).json({ task: await runNow(getEffectiveOrganizationId(req), job) });
  } catch (err) {
    next(err);
  }
});

marketingRouter.get('/content', list);
marketingRouter.post('/content/generate', generate);
marketingRouter.patch('/content/:id', updateContent);
marketingRouter.delete('/content/:id', remove);

// Strategy Lab
marketingRouter.get('/tools', toolsCatalog);
marketingRouter.post('/tools/:tool', runTool);
marketingRouter.get('/plans', listMarketingPlans);
marketingRouter.post('/plans', createMarketingPlan);
marketingRouter.get('/plans/:id', getMarketingPlan);
marketingRouter.delete('/plans/:id', deleteMarketingPlan);
marketingRouter.post('/plans/:id/calendar', planToCalendar);
