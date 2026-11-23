import { z } from 'zod';
import multer from 'multer';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import {
  OBJECTIVES,
  CTA_TYPES,
  getPermissions,
  searchInterests,
  searchLocations,
  listPages,
  listLeadForms,
  createFullCampaign,
  setStatus,
  setBudget,
  listManagedCampaigns,
  draftCampaignWithAi,
} from '../services/metaManage.service.js';

export const imageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

export const getManageMeta = asyncHandler(async (req, res) => {
  const adAccountId = z.string().min(1).parse(req.query.adAccountId);
  const [permissions, pages] = await Promise.all([getPermissions(adAccountId).catch((err) => ({ canManage: false, error: err.message })), listPages()]);
  res.json({ objectives: OBJECTIVES, ctaTypes: CTA_TYPES, permissions, pages });
});

export const getInterests = asyncHandler(async (req, res) => {
  const { adAccountId, q } = z.object({ adAccountId: z.string(), q: z.string().min(2).max(80) }).parse(req.query);
  res.json({ results: await searchInterests(adAccountId, q) });
});

export const getLocations = asyncHandler(async (req, res) => {
  const { adAccountId, q } = z.object({ adAccountId: z.string(), q: z.string().min(2).max(80) }).parse(req.query);
  res.json({ results: await searchLocations(adAccountId, q) });
});

export const getLeadForms = asyncHandler(async (req, res) => {
  res.json({ forms: await listLeadForms(req.params.pageId) });
});

export const getManagedCampaigns = asyncHandler(async (req, res) => {
  const adAccountId = z.string().min(1).parse(req.query.adAccountId);
  res.json({ campaigns: await listManagedCampaigns(adAccountId) });
});

const createSchema = z
  .object({
    adAccountId: z.string().min(1),
    name: z.string().trim().min(1).max(200),
    objective: z.enum(Object.keys(OBJECTIVES)),
    pageId: z.string().min(1),
    instagramActorId: z.string().optional(),
    leadFormId: z.string().optional(),
    budgetType: z.enum(['daily', 'lifetime']).default('daily'),
    budget: z.coerce.number().positive(),
    startTime: z.string().optional(),
    endTime: z.string().optional(),
    specialAdCategory: z.enum(['NONE', 'HOUSING', 'EMPLOYMENT', 'CREDIT', 'ISSUES_ELECTIONS_POLITICS']).default('NONE'),
    audience: z.object({
      cities: z.array(z.object({ key: z.string(), name: z.string().optional() })).max(25).default([]),
      regions: z.array(z.object({ key: z.string(), name: z.string().optional() })).max(10).default([]),
      radiusKm: z.coerce.number().min(1).max(80).default(15),
      ageMin: z.coerce.number().min(18).max(65).default(18),
      ageMax: z.coerce.number().min(18).max(65).default(65),
      genders: z.enum(['all', 'men', 'women']).default('all'),
      interests: z.array(z.object({ id: z.string(), name: z.string() })).max(25).default([]),
      customAudiences: z.array(z.object({ id: z.string(), name: z.string().optional() })).max(20).default([]),
      excludedAudiences: z.array(z.object({ id: z.string(), name: z.string().optional() })).max(20).default([]),
      advantageAudience: z.boolean().default(true),
    }),
    primaryText: z.string().trim().min(1).max(2000),
    headline: z.string().max(255).optional(),
    description: z.string().max(255).optional(),
    link: z.string().url().optional().or(z.literal('')),
    cta: z.enum(CTA_TYPES).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.objective === 'leads' && !v.leadFormId) ctx.addIssue({ code: 'custom', message: 'Choose an instant form for a Leads campaign.' });
    if (v.objective === 'traffic' && !v.link) ctx.addIssue({ code: 'custom', message: 'Add the website link for a Traffic campaign.' });
    if (v.budgetType === 'lifetime' && !v.endTime) ctx.addIssue({ code: 'custom', message: 'A lifetime budget needs an end date.' });
  });

export const createCampaign = asyncHandler(async (req, res) => {
  // Multipart: the JSON payload is in `data`, the image (optional) in `image`.
  const input = createSchema.parse(JSON.parse(req.body.data || '{}'));
  const image = req.file ? { base64: req.file.buffer.toString('base64') } : null;
  if (req.file && !/^image\/(jpeg|png)$/.test(req.file.mimetype)) throw new ApiError(400, 'Use a JPG or PNG image.');
  const result = await createFullCampaign({ ...input, link: input.link || undefined, image });
  res.status(201).json({ result });
});

export const updateStatus = asyncHandler(async (req, res) => {
  const { adAccountId, status } = z.object({ adAccountId: z.string(), status: z.enum(['ACTIVE', 'PAUSED', 'ARCHIVED']) }).parse(req.body);
  res.json(await setStatus(adAccountId, req.params.objectId, status));
});

export const updateBudget = asyncHandler(async (req, res) => {
  const body = z
    .object({ adAccountId: z.string(), daily: z.coerce.number().positive().optional(), lifetime: z.coerce.number().positive().optional() })
    .refine((b) => b.daily != null || b.lifetime != null, 'Give a daily or lifetime budget')
    .parse(req.body);
  res.json(await setBudget(body.adAccountId, req.params.objectId, body));
});

export const aiDraftCampaign = asyncHandler(async (req, res) => {
  const { description } = z.object({ description: z.string().trim().min(5).max(2000) }).parse(req.body);
  try {
    res.json({ draft: await draftCampaignWithAi(description) });
  } catch (err) {
    throw new ApiError(502, err.message);
  }
});
