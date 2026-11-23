import { z } from 'zod';
import { query } from '../config/db.js';
import { generateContent, listContent } from '../services/marketing.service.js';
import { MARKETING_TOOLS, runMarketingTool, createPlan, listPlans, getPlan, addCalendarToContent } from '../services/marketingLab.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';
import { getEffectiveOrganizationId } from '../services/permissions.service.js';

function requireOrg(req) {
  const organizationId = getEffectiveOrganizationId(req);
  if (!organizationId) throw new ApiError(400, 'Pick an organization first (View as Organization).');
  return organizationId;
}

const generateSchema = z.object({
  topic: z.string().min(1).max(200),
  platform: z.enum(['instagram', 'facebook', 'linkedin', 'google', 'general']).default('instagram'),
  campaignId: z.string().uuid().optional().nullable(),
  clientId: z.string().uuid().optional().nullable(),
  scheduledFor: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  language: z.string().max(40).optional(),
});

export const generate = asyncHandler(async (req, res, next) => {
  const body = generateSchema.parse(req.body);
  try {
    const item = await generateContent({ ...body, createdBy: req.user.id, organizationId: getEffectiveOrganizationId(req) });
    res.status(201).json({ content: item });
  } catch (err) {
    next(new ApiError(502, `AI engine failed to generate content: ${err.message}`));
  }
});

export const list = asyncHandler(async (req, res) => {
  const content = await listContent(getEffectiveOrganizationId(req));
  res.json({ content });
});

async function assertContentOrg(req) {
  const orgId = getEffectiveOrganizationId(req);
  if (!orgId) return;
  const { rows } = await query('SELECT organization_id FROM content_items WHERE id = $1', [req.params.id]);
  if (!rows[0] || rows[0].organization_id !== orgId) throw new ApiError(404, 'Content item not found');
}

export const remove = asyncHandler(async (req, res) => {
  await assertContentOrg(req);
  const deleted = await softDelete('content_item', req.params.id);
  if (!deleted) throw new ApiError(404, 'Content item not found');
  res.status(204).send();
});

export const updateContent = asyncHandler(async (req, res) => {
  await assertContentOrg(req);
  const body = z
    .object({
      scheduledFor: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      status: z.string().max(20).optional(),
      hook: z.string().max(500).optional(),
      caption: z.string().max(5000).optional(),
    })
    .parse(req.body);
  const sets = [];
  const vals = [req.params.id];
  if (body.scheduledFor !== undefined) sets.push(`scheduled_for = $${vals.push(body.scheduledFor)}`);
  if (body.status) sets.push(`status = $${vals.push(body.status)}`);
  if (body.hook !== undefined) sets.push(`hook = $${vals.push(body.hook)}`);
  if (body.caption !== undefined) sets.push(`caption = $${vals.push(body.caption)}`);
  if (!sets.length) throw new ApiError(400, 'Nothing to update');
  const { rows } = await query(`UPDATE content_items SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, vals);
  res.json({ content: rows[0] });
});

// ---------- Strategy Lab ----------

export const toolsCatalog = asyncHandler(async (req, res) => {
  res.json({ tools: MARKETING_TOOLS });
});

export const runTool = asyncHandler(async (req, res) => {
  requireOrg(req);
  if (!MARKETING_TOOLS[req.params.tool]) throw new ApiError(404, 'Unknown tool');
  const inputs = z.record(z.string().max(1500)).parse(req.body || {});
  try {
    res.json(await runMarketingTool(req.params.tool, inputs));
  } catch (err) {
    throw new ApiError(502, `The AI tool failed: ${err.message}`);
  }
});

const planSchema = z.object({
  business: z.string().max(200).optional(),
  industry: z.string().max(200).optional(),
  location: z.string().max(200).optional(),
  offering: z.string().max(2000).optional(),
  goal: z.string().max(1000).optional(),
  budget: z.string().max(200).optional(),
  audience: z.string().max(1000).optional(),
  channels: z.array(z.string().max(40)).max(10).optional(),
  contentLanguage: z.string().max(60).optional(),
  researchProjectId: z.string().uuid().optional().or(z.literal('')),
});

export const createMarketingPlan = asyncHandler(async (req, res) => {
  const organizationId = requireOrg(req);
  const inputs = planSchema.parse(req.body);
  if (!inputs.researchProjectId) delete inputs.researchProjectId;
  if (!inputs.researchProjectId && !inputs.business && !inputs.industry) throw new ApiError(400, 'Tell me the business (or pick a research brief).');
  res.status(201).json({ plan: await createPlan({ organizationId, userId: req.user.id, inputs }) });
});

export const listMarketingPlans = asyncHandler(async (req, res) => {
  res.json({ plans: await listPlans(requireOrg(req)) });
});

export const getMarketingPlan = asyncHandler(async (req, res) => {
  const plan = await getPlan(req.params.id, requireOrg(req));
  if (!plan) throw new ApiError(404, 'Not found');
  res.json({ plan });
});

export const deleteMarketingPlan = asyncHandler(async (req, res) => {
  const plan = await getPlan(req.params.id, requireOrg(req));
  if (!plan) throw new ApiError(404, 'Not found');
  await query('UPDATE marketing_plans SET deleted_at = now() WHERE id = $1', [plan.id]);
  res.status(204).end();
});

export const planToCalendar = asyncHandler(async (req, res) => {
  const plan = await getPlan(req.params.id, requireOrg(req));
  if (!plan || plan.status !== 'ready') throw new ApiError(404, 'Plan not ready');
  const { startDate } = z.object({ startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(req.body);
  const added = await addCalendarToContent(plan, { startDate, userId: req.user.id });
  res.json({ added });
});
