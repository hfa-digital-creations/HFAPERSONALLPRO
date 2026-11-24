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
// AI Automation agent: health + suggestions, build from plain words, run its checks now.
automationRouter.get('/ai/overview', ...admin, async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { automationOverview } = await import('../services/aiCompany/agents/automation.js');
    res.json(await automationOverview(getEffectiveOrganizationId(req)));
  } catch (err) {
    next(err);
  }
});
automationRouter.post('/ai/create', ...admin, async (req, res, next) => {
  try {
    const { z } = await import('zod');
    const { description, activate } = z.object({ description: z.string().trim().min(5).max(2000), activate: z.boolean().optional() }).parse(req.body);
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { getSettings } = await import('../services/aiCompany/settings.js');
    const { createAutomation } = await import('../services/aiCompany/agents/automation.js');
    const orgId = getEffectiveOrganizationId(req);
    const settings = await getSettings(orgId);
    const out = await createAutomation(
      { description, activate, userId: req.user.id },
      { organizationId: orgId, settings, limits: settings.limits, dryRun: false, task: { id: null, agent: 'automation' } }
    );
    res.status(201).json(out);
  } catch (err) {
    next(err);
  }
});
automationRouter.post('/ai/run', ...admin, async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { runNow } = await import('../services/aiCompany/company.service.js');
    const type = req.body?.job === 'suggest' ? 'suggest_automations' : 'automation_daily';
    res.status(201).json({ task: await runNow(getEffectiveOrganizationId(req), { agent: 'automation', type }) });
  } catch (err) {
    next(err);
  }
});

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
