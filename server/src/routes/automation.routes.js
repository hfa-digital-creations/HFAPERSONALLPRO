import { Router } from 'express';
import { listRecentEvents, downloadTemplate } from '../controllers/automation.controller.js';
import {
  getCatalog,
  listWorkflows,
  createWorkflow,
  updateWorkflow,
  deleteWorkflow,
  testWorkflow,
  runWorkflowNow,
  listRuns,
  cancelRun,
  draftWithAi,
} from '../controllers/workflows.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const automationRouter = Router();

automationRouter.get('/events/recent', requireAuth, listRecentEvents);
automationRouter.get('/templates/:templateId', requireAuth, downloadTemplate);

// Native workflows — they message clients and change data, so admins only.
const admin = [requireAuth, requireRole('super_admin', 'owner', 'admin')];
automationRouter.get('/catalog', ...admin, getCatalog);
automationRouter.get('/workflows', ...admin, listWorkflows);
automationRouter.post('/workflows', ...admin, createWorkflow);
automationRouter.post('/workflows/ai-draft', ...admin, draftWithAi);
automationRouter.put('/workflows/:id', ...admin, updateWorkflow);
automationRouter.delete('/workflows/:id', ...admin, deleteWorkflow);
automationRouter.post('/workflows/:id/test', ...admin, testWorkflow);
automationRouter.post('/workflows/:id/run', ...admin, runWorkflowNow);
automationRouter.get('/runs', ...admin, listRuns);
automationRouter.post('/runs/:runId/cancel', ...admin, cancelRun);
