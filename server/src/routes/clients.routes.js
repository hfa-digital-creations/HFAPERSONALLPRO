import { Router } from 'express';
import {
  listClients,
  getClient,
  createClient,
  updateClient,
  deleteClient,
  createActivity,
  generateInsights,
} from '../controllers/clients.controller.js';
import { listMessagesForClient } from '../controllers/whatsappWeb.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../services/permissions.service.js';

export const clientsRouter = Router();

clientsRouter.use(requireAuth);
clientsRouter.get('/', requirePermission('clients', 'view'), listClients);
// AI CRM Manager: live funnel / conversion / sources / response time + the last daily run.
clientsRouter.get('/ai/overview', requirePermission('clients', 'view'), async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { crmMetrics } = await import('../services/aiCompany/agents/crm.js');
    const { query } = await import('../config/db.js');
    const orgId = getEffectiveOrganizationId(req);
    const [metrics, last] = await Promise.all([
      crmMetrics(orgId),
      query(`SELECT summary, output, finished_at FROM agent_tasks WHERE organization_id = $1 AND agent = 'crm' AND status = 'done' ORDER BY finished_at DESC LIMIT 1`, [orgId]),
    ]);
    res.json({ metrics, lastRun: last.rows[0] || null });
  } catch (err) {
    next(err);
  }
});
clientsRouter.post('/ai/run', requirePermission('clients', 'edit'), async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { runNow } = await import('../services/aiCompany/company.service.js');
    const map = { crm: ['crm', 'crm_daily'], qualify: ['qualifier', 'qualify_leads'], nurture: ['sales', 'nurture_leads'], prospects: ['lead_gen', 'find_prospects'] };
    const [agent, type] = map[req.body?.job] || map.crm;
    res.status(201).json({ task: await runNow(getEffectiveOrganizationId(req), { agent, type, ...(agent === 'lead_gen' ? { input: { force: true } } : {}) }) });
  } catch (err) {
    next(err);
  }
});
clientsRouter.get('/:id', requirePermission('clients', 'view'), getClient);
clientsRouter.post('/', requirePermission('clients', 'create'), createClient);
clientsRouter.patch('/:id', requirePermission('clients', 'edit'), updateClient);
clientsRouter.delete('/:id', requirePermission('clients', 'delete'), deleteClient);
clientsRouter.post('/:id/activities', requirePermission('clients', 'edit'), createActivity);
clientsRouter.post('/:id/ai-insights', requirePermission('clients', 'edit'), generateInsights);
clientsRouter.get('/:id/whatsapp-messages', requirePermission('clients', 'view'), listMessagesForClient);
