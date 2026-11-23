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
