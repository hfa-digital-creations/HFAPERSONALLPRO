import { z } from 'zod';
import multer from 'multer';
import { researchTopic, listResearchReports, runSeoAudit } from '../services/research.service.js';
import {
  SCRIPT_TYPES,
  SCRIPT_LANGUAGES,
  createProject,
  getProject,
  listProjects,
  prepareScript,
  startScript,
  getSearchStatus,
} from '../services/researchStudio.service.js';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';
import { getEffectiveOrganizationId } from '../services/permissions.service.js';

export const audioUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

function requireOrg(req) {
  const organizationId = getEffectiveOrganizationId(req);
  if (!organizationId) throw new ApiError(400, 'Pick an organization first (View as Organization).');
  return organizationId;
}

const topicSchema = z.object({ topic: z.string().min(1).max(200) });

export const create = asyncHandler(async (req, res, next) => {
  const { topic } = topicSchema.parse(req.body);
  try {
    const result = await researchTopic(topic, req.user.id, getEffectiveOrganizationId(req));
    if (!result.available) {
      return res.status(200).json({ available: false, message: result.message });
    }
    res.status(201).json({ available: true, report: result.report });
  } catch (err) {
    next(new ApiError(502, `Research failed: ${err.message}`));
  }
});

const seoAuditSchema = z.object({ url: z.string().url() });

export const seoAudit = asyncHandler(async (req, res, next) => {
  const { url } = seoAuditSchema.parse(req.body);
  try {
    const report = await runSeoAudit(url, req.user.id, getEffectiveOrganizationId(req));
    res.status(201).json({ report });
  } catch (err) {
    next(new ApiError(502, `SEO audit failed: ${err.message}`));
  }
});

export const list = asyncHandler(async (req, res) => {
  const reports = await listResearchReports(getEffectiveOrganizationId(req));
  res.json({ reports });
});

export const remove = asyncHandler(async (req, res) => {
  const orgId = getEffectiveOrganizationId(req);
  if (orgId) {
    const { rows } = await query('SELECT organization_id FROM research_reports WHERE id = $1', [req.params.id]);
    if (rows[0] && rows[0].organization_id !== orgId) throw new ApiError(404, 'Research report not found');
  }
  const deleted = await softDelete('research_report', req.params.id);
  if (!deleted) throw new ApiError(404, 'Research report not found');
  res.status(204).send();
});

// ---------- Research Studio ----------

export const studioMeta = asyncHandler(async (req, res) => {
  res.json({ scriptTypes: SCRIPT_TYPES, languages: SCRIPT_LANGUAGES, search: await getSearchStatus() });
});

export const listStudioProjects = asyncHandler(async (req, res) => {
  res.json({ projects: await listProjects(requireOrg(req)) });
});

const urlList = z
  .string()
  .optional()
  .transform((s) =>
    (s || '')
      .split(/[\s,]+/)
      .map((u) => u.trim())
      .filter(Boolean)
      .slice(0, 5)
  );

export const createStudioProject = asyncHandler(async (req, res) => {
  const organizationId = requireOrg(req);
  const body = z
    .object({
      inputType: z.enum(['text', 'url', 'audio']),
      text: z.string().max(20000).optional(),
      url: z.string().max(500).optional(),
      competitorUrls: urlList,
      clientId: z.string().uuid().optional().or(z.literal('')),
    })
    .parse(req.body);

  let audio = null;
  if (body.inputType === 'audio') {
    if (!req.file) throw new ApiError(400, 'Attach an audio file.');
    if (!/^audio\/|^video\/(mp4|webm|ogg)/.test(req.file.mimetype)) throw new ApiError(400, 'That file is not audio.');
    audio = { base64: req.file.buffer.toString('base64'), mimeType: req.file.mimetype.replace('video/', 'audio/') };
  }
  if (body.inputType === 'text' && (body.text || '').trim().length < 10) throw new ApiError(400, 'Describe the requirement in a few words at least.');
  if (body.inputType === 'url' && !(body.url || '').trim()) throw new ApiError(400, 'Paste the website link.');

  const project = await createProject({
    organizationId,
    userId: req.user.id,
    clientId: body.clientId || null,
    inputType: body.inputType,
    text: body.text?.trim(),
    url: body.url?.trim(),
    audio,
    competitorUrls: body.competitorUrls,
  });
  res.status(201).json({ project });
});

async function ownedProject(req) {
  const project = await getProject(req.params.id, requireOrg(req));
  if (!project) throw new ApiError(404, 'Not found');
  return project;
}

export const getStudioProject = asyncHandler(async (req, res) => {
  res.json({ project: await ownedProject(req) });
});

export const prepareStudioScript = asyncHandler(async (req, res) => {
  const project = await ownedProject(req);
  if (!project.requirement) throw new ApiError(409, 'The analysis is not finished yet.');
  const body = z
    .object({ language: z.enum(SCRIPT_LANGUAGES), scriptType: z.enum(Object.keys(SCRIPT_TYPES)) })
    .parse(req.body);
  try {
    res.json({ project: await prepareScript(project, body) });
  } catch (err) {
    throw new ApiError(502, `Could not plan the script: ${err.message}`);
  }
});

export const writeStudioScript = asyncHandler(async (req, res) => {
  const project = await ownedProject(req);
  if (!project.script_plan) throw new ApiError(409, 'Plan the script first.');
  const body = z
    .object({ answers: z.record(z.string().max(1000)).default({}), feedback: z.string().max(2000).optional() })
    .parse(req.body);
  await startScript(project, body);
  res.status(202).json({ ok: true });
});

export const deleteStudioProject = asyncHandler(async (req, res) => {
  const project = await ownedProject(req);
  await query('UPDATE research_projects SET deleted_at = now() WHERE id = $1', [project.id]);
  res.status(204).end();
});
