import { z } from 'zod';
import multer from 'multer';
import { createCampaign, listCampaigns, getCampaignDetail, sendCampaign } from '../services/promoCampaigns.service.js';
import { uploadBuffer } from '../services/storage.service.js';
import { getEffectiveOrganizationId } from '../services/permissions.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

function requireOrgContext(req) {
  const organizationId = getEffectiveOrganizationId(req);
  if (!organizationId) throw new ApiError(400, 'No organization in context.');
  return organizationId;
}

const createSchema = z.object({
  name: z.string().min(1).max(200),
  messageBody: z.string().min(1),
  linkUrl: z.string().url().optional().or(z.literal('')),
  targetStatus: z.enum(['lead', 'active', 'paused', 'churned']).optional(),
  targetTags: z.array(z.string()).optional(),
});

export const create = asyncHandler(async (req, res) => {
  const organizationId = requireOrgContext(req);
  const body = createSchema.parse({
    ...req.body,
    targetTags: req.body.targetTags ? JSON.parse(req.body.targetTags) : undefined,
  });

  let mediaObjectKey = null;
  let mediaMimeType = null;
  if (req.file) {
    mediaObjectKey = `campaigns/${Date.now()}-${req.file.originalname}`;
    await uploadBuffer(mediaObjectKey, req.file.buffer, req.file.mimetype);
    mediaMimeType = req.file.mimetype;
  }

  const campaign = await createCampaign({
    organizationId,
    name: body.name,
    messageBody: body.messageBody,
    mediaObjectKey,
    mediaMimeType,
    linkUrl: body.linkUrl || null,
    targetStatus: body.targetStatus || null,
    targetTags: body.targetTags || [],
    createdBy: req.user.id,
  });
  res.status(201).json({ campaign });
});

export const list = asyncHandler(async (req, res) => {
  const organizationId = requireOrgContext(req);
  const campaigns = await listCampaigns(organizationId);
  res.json({ campaigns });
});

export const getDetail = asyncHandler(async (req, res) => {
  const organizationId = requireOrgContext(req);
  const detail = await getCampaignDetail(req.params.id, organizationId);
  if (!detail) throw new ApiError(404, 'Campaign not found');
  res.json(detail);
});

export const send = asyncHandler(async (req, res) => {
  const organizationId = requireOrgContext(req);
  const result = await sendCampaign(req.params.id, organizationId);
  if (result.status === 'not_found') throw new ApiError(404, 'Campaign not found');
  if (result.status === 'already_sent') throw new ApiError(400, 'This campaign has already been sent.');
  if (result.status === 'no_recipients') throw new ApiError(400, 'No clients match this campaign\'s target audience.');
  res.json(result);
});
