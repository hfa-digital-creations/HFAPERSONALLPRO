import { Router } from 'express';
import crypto from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { getEffectiveOrganizationId } from '../services/permissions.service.js';
import { getSettings, saveSettings } from '../services/aiCompany/settings.js';
import { createTask } from '../services/aiCompany/runtime.js';
import {
  overview,
  listTasks,
  getTask,
  listBriefs,
  listApprovals,
  decideApproval,
  runNow,
  retryTask,
  listProspects,
  setProspectStatus,
  listQualification,
  overrideGrade,
  updateProspectMessage,
} from '../services/aiCompany/company.service.js';

// The AI Company page: the CEO, the AI employees, their tasks, approvals and limits. Admins only.
export const aiCompanyRouter = Router();
aiCompanyRouter.use(requireAuth, requireRole('super_admin', 'owner', 'admin'));

function org(req) {
  const id = getEffectiveOrganizationId(req);
  if (!id) throw new ApiError(400, 'Pick an organization first (View as Organization).');
  return id;
}

const videoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 300 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /^video\/(mp4|quicktime|x-matroska|webm)$/.test(file.mimetype)),
});

aiCompanyRouter.get('/overview', asyncHandler(async (req, res) => res.json(await overview(org(req)))));

aiCompanyRouter.get(
  '/tasks',
  asyncHandler(async (req, res) => res.json({ tasks: await listTasks(org(req), { status: req.query.status, agent: req.query.agent, limit: req.query.limit }) }))
);

aiCompanyRouter.get(
  '/tasks/:id',
  asyncHandler(async (req, res) => {
    const task = await getTask(org(req), req.params.id);
    if (!task) throw new ApiError(404, 'Task not found');
    res.json({ task });
  })
);

aiCompanyRouter.post('/tasks/:id/retry', asyncHandler(async (req, res) => res.json({ task: await retryTask(org(req), req.params.id) })));

aiCompanyRouter.get('/briefs', asyncHandler(async (req, res) => res.json({ briefs: await listBriefs(org(req)) })));

aiCompanyRouter.get('/approvals', asyncHandler(async (req, res) => res.json({ approvals: await listApprovals(org(req), req.query.status === 'all' ? null : req.query.status || 'pending', { withPreview: true }) })));

aiCompanyRouter.post(
  '/approvals/:id/:decision(approve|reject)',
  asyncHandler(async (req, res) => res.json(await decideApproval(org(req), req.params.id, { approve: req.params.decision === 'approve', userId: req.user.id })))
);

aiCompanyRouter.get('/settings', asyncHandler(async (req, res) => res.json({ settings: await getSettings(org(req)) })));

// Settings → Automations: every automatic behaviour, each with an on/off switch.
aiCompanyRouter.get(
  '/automations',
  asyncHandler(async (req, res) => {
    const { listSwitches } = await import('../services/automationSwitches.service.js');
    const settings = await getSettings(org(req));
    res.json({ automations: await listSwitches(org(req)), aiCompanyEnabled: settings.enabled });
  })
);
aiCompanyRouter.put(
  '/automations',
  asyncHandler(async (req, res) => {
    const { key, enabled } = z.object({ key: z.string().min(1).max(120), enabled: z.boolean() }).parse(req.body);
    const { setSwitch } = await import('../services/automationSwitches.service.js');
    try {
      res.json(await setSwitch(org(req), key, enabled));
    } catch (err) {
      throw new ApiError(err.statusCode || 500, err.message);
    }
  })
);

const limitsSchema = z
  .object({
    ceoDailyTime: z.string().regex(/^\d{2}:\d{2}$/),
    ceoReviewTime: z.string().regex(/^\d{2}:\d{2}$/),
    maxMessagesPerClientPerDay: z.number().int().min(0).max(10),
    leadFollowUpAfterDays: z.number().int().min(1).max(60),
    callLinkAfterDays: z.number().int().min(1).max(90),
    invoiceReminderEveryDays: z.number().int().min(1).max(30),
    autoPublish: z.boolean(),
    maxPostsPerDay: z.number().int().min(0).max(10),
    adsAutoOptimize: z.boolean(),
    adsMaxDailyBudget: z.number().min(0).max(1000000),
    adsMaxChangePct: z.number().min(0).max(100),
    adsMinSpendToJudge: z.number().min(0).max(100000),
    autoFixCode: z.boolean(),
    maxCodeFixesPerDay: z.number().int().min(0).max(20),
    ownerWhatsapp: z.string().max(20),
    leadGenEnabled: z.boolean(),
    leadGenCities: z.array(z.string().trim().min(1).max(60)).max(20),
    leadGenNiches: z.array(z.string().trim().min(1).max(60)).max(30),
    prospectsPerDay: z.number().int().min(0).max(100),
    leadGenMinScore: z.number().int().min(0).max(100),
    outreachPerDay: z.number().int().min(0).max(50),
    leadGenAutoOutreach: z.boolean(),
    leadGenMessageTemplate: z.string().max(2000),
    qualMinBudget: z.number().min(0).max(10000000),
    qualAutoCallLink: z.boolean(),
    qualMaxAttempts: z.number().int().min(0).max(10),
  })
  .partial();

// ---- Lead Gen ----
aiCompanyRouter.get('/prospects', asyncHandler(async (req, res) => res.json(await listProspects(org(req), { status: req.query.status }))));
aiCompanyRouter.post(
  '/prospects/:id/status',
  asyncHandler(async (req, res) => {
    const { status } = z.object({ status: z.enum(['skipped', 'qualified', 'do_not_contact']) }).parse(req.body);
    res.json({ prospect: await setProspectStatus(org(req), req.params.id, status) });
  })
);

aiCompanyRouter.put(
  '/prospects/:id/message',
  asyncHandler(async (req, res) => {
    const { text } = z.object({ text: z.string().max(2000) }).parse(req.body);
    res.json(await updateProspectMessage(org(req), req.params.id, text));
  })
);

// ---- Qualification ----
aiCompanyRouter.get('/qualification', asyncHandler(async (req, res) => res.json({ leads: await listQualification(org(req)) })));
aiCompanyRouter.post(
  '/qualification/:clientId/grade',
  asyncHandler(async (req, res) => {
    const { grade } = z.object({ grade: z.enum(['hot', 'warm', 'cold', 'unfit']).nullable() }).parse(req.body);
    res.json({ lead: await overrideGrade(org(req), req.params.clientId, grade, req.user.email) });
  })
);

aiCompanyRouter.put(
  '/settings',
  asyncHandler(async (req, res) => {
    const b = z.object({ enabled: z.boolean().optional(), dryRun: z.boolean().optional(), limits: limitsSchema.optional() }).parse(req.body);
    res.json({ settings: await saveSettings(org(req), b) });
  })
);

aiCompanyRouter.post(
  '/run',
  asyncHandler(async (req, res) => {
    const b = z
      .object({ agent: z.string().max(40).default('ceo'), type: z.string().max(60).default('daily_cycle'), input: z.record(z.any()).default({}), dryRun: z.boolean().nullable().optional() })
      .parse(req.body || {});
    res.status(201).json({ task: await runNow(org(req), b) });
  })
);

// Raw footage → the AI video editor makes a captioned Reel and schedules it.
aiCompanyRouter.post(
  '/video',
  videoUpload.single('video'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Upload an MP4, MOV, MKV or WEBM video (max 300 MB).');
    const b = z
      .object({ title: z.string().max(200).optional(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), clientId: z.string().uuid().optional(), subtitles: z.enum(['true', 'false']).optional() })
      .parse(req.body || {});
    const organizationId = org(req);
    const { uploadBuffer } = await import('../services/storage.service.js');
    const ext = (req.file.originalname.match(/\.\w+$/) || ['.mp4'])[0].toLowerCase();
    const mediaKey = `ai-company/raw/${crypto.randomUUID()}${ext}`;
    await uploadBuffer(mediaKey, req.file.buffer, req.file.mimetype);
    const task = await createTask({
      organizationId,
      agent: 'video',
      type: 'edit_reel',
      title: `Edit reel: ${b.title || req.file.originalname}`.slice(0, 300),
      input: { mediaKey, title: b.title || req.file.originalname, date: b.date, clientId: b.clientId, subtitles: b.subtitles !== 'false' },
      clientId: b.clientId || null,
      priority: 1,
      createdBy: 'owner',
    });
    res.status(201).json({ task });
  })
);

// Media the AI made (posters, reels), for previews on the page.
aiCompanyRouter.get(
  '/media',
  asyncHandler(async (req, res) => {
    const key = String(req.query.key || '');
    if (!/^ai-company\//.test(key) || key.includes('..')) throw new ApiError(400, 'Invalid media key');
    const { streamMediaForPlayback } = await import('../services/storage.service.js');
    await streamMediaForPlayback(key, res, /\.mp4$/i.test(key) ? 'video/mp4' : /\.png$/i.test(key) ? 'image/png' : 'application/octet-stream');
  })
);

// Content the AI prepared/published, newest first (for the Content tab).
aiCompanyRouter.get(
  '/content',
  asyncHandler(async (req, res) => {
    const { query } = await import('../config/db.js');
    const { rows } = await query(
      `SELECT id, client_id, platform, topic, caption, hashtags, format, status, scheduled_for, media_key, qa, published_at, publish_result
       FROM content_items WHERE organization_id = $1 AND deleted_at IS NULL AND (media_key IS NOT NULL OR status = 'posted')
       ORDER BY COALESCE(published_at, scheduled_for::timestamptz) DESC LIMIT 60`,
      [org(req)]
    );
    res.json({ items: rows });
  })
);
