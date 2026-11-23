import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { startTrial, assignPlanManually, createSubscriptionCheckout } from '../services/subscriptions.service.js';
import { setChatbotCredits, addChatbotCredits, getUsageSummary } from '../services/chatbotCredits.service.js';
import { getRevenueSummary } from '../services/revenue.service.js';
import { uploadBuffer, streamObjectToResponse } from '../services/storage.service.js';
import { isSuperAdmin } from '../services/permissions.service.js';

// Organizations are super_admin-only end to end (routes/organizations.routes.js
// gates the whole router) — no organization-scoping needed here the way
// clients/projects/etc. need it, since only a system-wide role ever
// reaches these handlers.

// The SUPER_ADMIN dashboard (spec section 11) — system/platform-level,
// deliberately not the CEO Dashboard's company revenue view (that's
// meaningful for an org's own admin, not a system-wide platform
// operator who shouldn't be doing business-operational work at all).
// Extended for spec section 13 ("priority/status-based overview" —
// subscriptions, revenue, support tickets, chatbot usage, pending
// actions) — every added query is a real aggregate against tables that
// already exist, not new tracking invented just for the dashboard.
export const getSystemSummary = asyncHandler(async (req, res) => {
  const [orgCounts, roleCounts, recentOrgs, recentUsers, subscriptionCounts, ticketCounts, revenue, lowCredits, failedAnalyses] =
    await Promise.all([
      query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'active')::int AS active, COUNT(*) FILTER (WHERE status = 'inactive')::int AS inactive FROM organizations`),
      query(`SELECT COUNT(*) FILTER (WHERE role = 'admin')::int AS admins, COUNT(*) FILTER (WHERE role = 'employee')::int AS employees FROM users`),
      query(`SELECT id, name, status, created_at FROM organizations ORDER BY created_at DESC LIMIT 5`),
      query(
        `SELECT u.id, u.name, u.email, u.role, u.created_at, o.name AS organization_name
         FROM users u LEFT JOIN organizations o ON o.id = u.organization_id
         ORDER BY u.created_at DESC LIMIT 5`
      ),
      query(
        `SELECT subscription_status, COUNT(*)::int AS count FROM organizations
         WHERE plan_id IS NOT NULL GROUP BY subscription_status`
      ),
      query(
        `SELECT COUNT(*) FILTER (WHERE status = 'open')::int AS open, COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress
         FROM support_tickets WHERE deleted_at IS NULL`
      ),
      getRevenueSummary(),
      query(
        `SELECT id, name, chatbot_credits_remaining FROM organizations
         WHERE chatbot_credits_unlimited = false AND chatbot_credits_remaining <= 5 ORDER BY chatbot_credits_remaining ASC LIMIT 5`
      ),
      query(`SELECT COUNT(*)::int AS count FROM projects WHERE ai_analysis_status = 'failed' AND deleted_at IS NULL`),
    ]);

  res.json({
    organizations: orgCounts.rows[0],
    users: roleCounts.rows[0],
    recentOrganizations: recentOrgs.rows,
    recentUsers: recentUsers.rows,
    subscriptions: subscriptionCounts.rows,
    supportTickets: ticketCounts.rows[0],
    revenueTotal: revenue.total,
    lowChatbotCredits: lowCredits.rows,
    failedAiAnalysesCount: failedAnalyses.rows[0].count,
  });
});

export const listOrganizations = asyncHandler(async (req, res) => {
  const { search, status } = req.query;
  const conditions = [];
  const params = [];

  if (search) {
    params.push(`%${search}%`);
    conditions.push(`o.name ILIKE $${params.length}`);
  }
  if (status) {
    params.push(status);
    conditions.push(`o.status = $${params.length}`);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const { rows } = await query(
    `SELECT o.*, p.name AS plan_name, p.price AS plan_price,
       (SELECT COUNT(*)::int FROM users u WHERE u.organization_id = o.id AND u.role = 'admin') AS admin_count,
       (SELECT COUNT(*)::int FROM users u WHERE u.organization_id = o.id AND u.role = 'employee') AS employee_count
     FROM organizations o
     LEFT JOIN plans p ON p.id = o.plan_id
     ${where}
     ORDER BY o.created_at DESC`,
    params
  );
  res.json({ organizations: rows });
});

// Same self-service exception as subscribe below — an org's own admin
// can read their own org's record (to see current plan/subscription
// status before choosing to subscribe), a super admin can read any.
function assertCanViewOrganization(req) {
  if (isSuperAdmin(req.user.role)) return;
  if (req.user.role === 'admin' && req.user.organizationId === req.params.id) return;
  throw new ApiError(403, 'You do not have access to this organization.');
}

export const getOrganization = asyncHandler(async (req, res) => {
  assertCanViewOrganization(req);
  const { rows } = await query(
    `SELECT o.*, p.name AS plan_name, p.price AS plan_price, p.billing_interval AS plan_billing_interval
     FROM organizations o LEFT JOIN plans p ON p.id = o.plan_id WHERE o.id = $1`,
    [req.params.id]
  );
  const organization = rows[0];
  if (!organization) throw new ApiError(404, 'Organization not found');

  const { rows: userRows } = await query(
    `SELECT id, name, email, role, is_active, created_at FROM users WHERE organization_id = $1 ORDER BY role, name`,
    [req.params.id]
  );
  const { rows: statsRows } = await query(
    `SELECT
       (SELECT COUNT(*)::int FROM clients WHERE organization_id = $1) AS clients,
       (SELECT COUNT(*)::int FROM projects WHERE organization_id = $1) AS projects,
       (SELECT COUNT(*)::int FROM invoices WHERE organization_id = $1) AS invoices`,
    [req.params.id]
  );

  res.json({ organization, users: userRows, stats: statsRows[0] });
});

const createOrgSchema = z.object({ name: z.string().min(2).max(150) });

export const createOrganization = asyncHandler(async (req, res) => {
  const { name } = createOrgSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO organizations (name, created_by) VALUES ($1, $2) RETURNING *`,
    [name, req.user.id]
  );
  res.status(201).json({ organization: rows[0] });
});

const updateOrgSchema = z.object({
  name: z.string().min(2).max(150).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const updateOrganization = asyncHandler(async (req, res) => {
  const body = updateOrgSchema.parse(req.body);
  const sets = [];
  const values = [];
  if (body.name !== undefined) { values.push(body.name); sets.push(`name = $${values.length}`); }
  if (body.status !== undefined) { values.push(body.status); sets.push(`status = $${values.length}`); }
  if (sets.length === 0) throw new ApiError(400, 'Nothing to update');

  values.push(req.params.id);
  const { rows } = await query(
    `UPDATE organizations SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length} RETURNING *`,
    values
  );
  if (!rows[0]) throw new ApiError(404, 'Organization not found');
  res.json({ organization: rows[0] });
});

const startTrialSchema = z.object({
  days: z.number().int().positive().optional(),
  planId: z.string().uuid().optional(),
});

export const startTrialHandler = asyncHandler(async (req, res) => {
  const body = startTrialSchema.parse(req.body);
  const organization = await startTrial(req.params.id, body);
  res.json({ organization });
});

const assignPlanSchema = z.object({ planId: z.string().uuid() });

export const assignPlanHandler = asyncHandler(async (req, res) => {
  const { planId } = assignPlanSchema.parse(req.body);
  const organization = await assignPlanManually(req.params.id, planId);
  res.json({ organization });
});

const subscribeSchema = assignPlanSchema.extend({ phone: z.string().min(7).max(20).optional() });

// Self-service subscribe (real Razorpay checkout) is the one action on
// this otherwise entirely super_admin-only router an org's own admin
// can also trigger for their own org — a super admin can still generate
// a checkout link for any organization (e.g. to share on their behalf),
// but a super admin is never required just to let an org pay for its
// own plan. Deliberately NOT extended to assignPlanHandler above (a
// free/comped override) or chatbot-credits/branding — those stay
// super_admin-only administrative actions, not self-service.
function assertCanManageOwnSubscription(req) {
  if (isSuperAdmin(req.user.role)) return;
  if (req.user.role === 'admin' && req.user.organizationId === req.params.id) return;
  throw new ApiError(403, 'Only a super admin, or this organization\'s own admin, can manage its subscription.');
}

export const createSubscriptionCheckoutHandler = asyncHandler(async (req, res) => {
  assertCanManageOwnSubscription(req);
  const { planId, phone } = subscribeSchema.parse(req.body);
  const { organization, whatsapp } = await createSubscriptionCheckout(req.params.id, planId, { phone });
  res.json({ organization, whatsapp });
});

// --- Chatbot credits (spec section 10) ---

const setCreditsSchema = z.object({
  unlimited: z.boolean().optional(),
  remaining: z.number().int().nonnegative().optional(),
});

export const setChatbotCreditsHandler = asyncHandler(async (req, res) => {
  const body = setCreditsSchema.parse(req.body);
  if (body.unlimited === undefined && body.remaining === undefined) throw new ApiError(400, 'Nothing to update');
  const organization = await setChatbotCredits(req.params.id, body);
  if (!organization) throw new ApiError(404, 'Organization not found');
  res.json({ organization });
});

const addCreditsSchema = z.object({ amount: z.number().int().positive() });

export const addChatbotCreditsHandler = asyncHandler(async (req, res) => {
  const { amount } = addCreditsSchema.parse(req.body);
  const organization = await addChatbotCredits(req.params.id, amount);
  if (!organization) throw new ApiError(404, 'Organization not found');
  res.json({ organization });
});

export const getChatbotUsageHandler = asyncHandler(async (req, res) => {
  const usage = await getUsageSummary(req.params.id);
  res.json(usage);
});

// --- Branding (spec section 15) ---

const brandColorSchema = z.object({ brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Must be a hex color like #f97316') });

export const updateBrandingHandler = asyncHandler(async (req, res) => {
  const { brandColor } = brandColorSchema.parse(req.body);
  const { rows } = await query('UPDATE organizations SET brand_color = $2 WHERE id = $1 RETURNING *', [req.params.id, brandColor]);
  if (!rows[0]) throw new ApiError(404, 'Organization not found');
  res.json({ organization: rows[0] });
});

export const uploadLogoHandler = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No logo file uploaded');
  const objectKey = `organizations/${req.params.id}/logo-${Date.now()}.${req.file.originalname.split('.').pop()}`;
  await uploadBuffer(objectKey, req.file.buffer, req.file.mimetype);

  const { rows } = await query('UPDATE organizations SET logo_object_key = $2 WHERE id = $1 RETURNING *', [req.params.id, objectKey]);
  if (!rows[0]) throw new ApiError(404, 'Organization not found');
  res.json({ organization: rows[0] });
});

// Lightweight, any-authenticated-user branding lookup (name, color,
// whether a logo exists) — the Sidebar needs this as JSON to decide
// whether to render an <img> at all; the logo itself is a separate
// binary GET (below) since JSON can't carry an image.
export const getBrandingHandler = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT id, name, brand_color, logo_object_key IS NOT NULL AS has_logo FROM organizations WHERE id = $1', [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Organization not found');
  res.json({ branding: rows[0] });
});

const EXT_MIME_MAP = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp', gif: 'image/gif' };

// Public-ish within the app (any authenticated user, not just
// super_admin) — every member of an org needs to actually see its logo
// rendered in the UI, not just the super admin who uploaded it.
// Deliberately no `filename`/Content-Disposition: this renders inline as
// an <img> src, not a forced download.
export const getLogoHandler = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT logo_object_key FROM organizations WHERE id = $1', [req.params.id]);
  const objectKey = rows[0]?.logo_object_key;
  if (!objectKey) throw new ApiError(404, 'No logo set for this organization');
  const ext = objectKey.split('.').pop()?.toLowerCase();
  await streamObjectToResponse(objectKey, res, { contentType: EXT_MIME_MAP[ext] || 'application/octet-stream' });
});
