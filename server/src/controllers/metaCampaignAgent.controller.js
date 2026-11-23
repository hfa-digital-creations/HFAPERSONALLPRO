import { z } from 'zod';
import multer from 'multer';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { getEffectiveOrganizationId } from '../services/permissions.service.js';
import { streamObjectToResponse } from '../services/storage.service.js';
import { startDraft, listDrafts, getDraft, submitAnswers, publishDraft, replaceCreative } from '../services/metaCampaignAgent.service.js';

// Images (JPG/PNG) and videos (MP4/MOV, up to 200 MB) for the ads.
export const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024, files: 3 },
  fileFilter: (req, file, cb) => cb(null, /^(image\/(jpeg|png)|video\/(mp4|quicktime))$/.test(file.mimetype)),
});

function requireOrg(req) {
  const organizationId = getEffectiveOrganizationId(req);
  if (!organizationId) throw new ApiError(400, 'Pick an organization first (View as Organization).');
  return organizationId;
}

async function owned(req) {
  const draft = await getDraft(req.params.id, requireOrg(req));
  if (!draft) throw new ApiError(404, 'Not found');
  return draft;
}

export const create = asyncHandler(async (req, res) => {
  const { adAccountId, brief } = z.object({ adAccountId: z.string().min(1), brief: z.string().trim().min(5).max(3000) }).parse(req.body);
  res.status(201).json({ draft: await startDraft({ organizationId: requireOrg(req), userId: req.user.id, adAccountId, brief }) });
});

export const list = asyncHandler(async (req, res) => {
  res.json({ drafts: await listDrafts(requireOrg(req), req.query.adAccountId || null) });
});

export const get = asyncHandler(async (req, res) => {
  res.json({ draft: await owned(req) });
});

export const answer = asyncHandler(async (req, res) => {
  const draft = await owned(req);
  if (!['questions', 'ready', 'failed'].includes(draft.status)) throw new ApiError(409, 'This campaign is busy — wait for the current step to finish.');
  let answers;
  try {
    answers = z.record(z.string().max(2000)).parse(JSON.parse(req.body.answers || '{}'));
  } catch {
    throw new ApiError(400, 'Invalid answers');
  }
  if (answers.creative === 'upload' && !(req.files || []).length && !(draft.creatives || []).some((c) => c.source === 'upload')) {
    throw new ApiError(400, 'Attach at least one image (JPG/PNG) or video (MP4/MOV), or choose “Design posters for me”.');
  }
  await submitAnswers(draft, { answers, photos: req.files || [] });
  res.status(202).json({ ok: true });
});

export const publish = asyncHandler(async (req, res) => {
  const draft = await owned(req);
  if (draft.status !== 'ready' && !(draft.status === 'failed' && draft.plan)) throw new ApiError(409, 'The campaign plan is not ready yet.');
  try {
    await publishDraft(draft);
  } catch (err) {
    throw new ApiError(err.status || 502, err.message);
  }
  res.status(202).json({ ok: true });
});

export const creative = asyncHandler(async (req, res) => {
  const draft = await owned(req);
  const c = (draft.creatives || []).find((x) => String(x.variant) === req.params.variant);
  if (!c) throw new ApiError(404, 'Not found');
  res.set('Cache-Control', 'private, max-age=3600');
  await streamObjectToResponse(c.key, res, { contentType: c.mime || 'image/png' });
});

export const replaceMedia = asyncHandler(async (req, res) => {
  const draft = await owned(req);
  if (!['ready', 'failed'].includes(draft.status)) throw new ApiError(409, 'You can change an ad’s image or video once the plan is ready.');
  if (!req.file) throw new ApiError(400, 'Choose a JPG/PNG image or an MP4/MOV video.');
  await replaceCreative(draft, req.params.variant, req.file);
  res.json({ ok: true });
});
