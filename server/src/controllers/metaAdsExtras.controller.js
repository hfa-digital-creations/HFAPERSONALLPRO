import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { getEffectiveOrganizationId } from '../services/permissions.service.js';
import {
  getAccountBilling,
  setSpendCap,
  duplicateCampaign,
  getCampaignDetail,
  listAudiences,
  createAudienceFromCrm,
  createLookalike,
} from '../services/metaAdsExtras.service.js';

const accountQ = (req) => z.string().min(1).parse(req.query.adAccountId || req.body?.adAccountId);

export const getBilling = asyncHandler(async (req, res) => {
  res.json({ billing: await getAccountBilling(accountQ(req)) });
});

export const updateSpendCap = asyncHandler(async (req, res) => {
  const { adAccountId, rupees } = z.object({ adAccountId: z.string(), rupees: z.coerce.number().min(0) }).parse(req.body);
  res.json({ billing: await setSpendCap(adAccountId, rupees) });
});

export const duplicate = asyncHandler(async (req, res) => {
  res.status(201).json(await duplicateCampaign(accountQ(req), req.params.campaignId));
});

export const campaignDetail = asyncHandler(async (req, res) => {
  res.json(await getCampaignDetail(accountQ(req), req.params.campaignId));
});

export const audiences = asyncHandler(async (req, res) => {
  res.json({ audiences: await listAudiences(accountQ(req)) });
});

export const audienceFromCrm = asyncHandler(async (req, res) => {
  const organizationId = getEffectiveOrganizationId(req);
  if (!organizationId) throw new ApiError(400, 'Pick an organization first.');
  const body = z
    .object({
      adAccountId: z.string(),
      name: z.string().trim().min(1).max(200),
      statuses: z.array(z.enum(['lead', 'active', 'paused', 'churned'])).optional(),
    })
    .parse(req.body);
  res.status(201).json(await createAudienceFromCrm(body.adAccountId, { name: body.name, organizationId, statuses: body.statuses }));
});

export const lookalike = asyncHandler(async (req, res) => {
  const body = z
    .object({ adAccountId: z.string(), originAudienceId: z.string(), ratio: z.coerce.number().min(0.01).max(0.1).default(0.01), name: z.string().max(200).optional() })
    .parse(req.body);
  res.status(201).json(await createLookalike(body.adAccountId, body));
});
