import { z } from 'zod';
import { query } from '../config/db.js';
import { createProposalRecord } from './proposals.controller.js';
import { fireAutomationEvent } from '../services/automationEvents.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';
import { isSuperAdmin, assertResourceOrgAccess, orgScopeSql, resolveOrgIdFromClient, getEffectiveOrganizationId } from '../services/permissions.service.js';

export const listPipelines = asyncHandler(async (req, res) => {
  const { rows: pipelines } = await query('SELECT * FROM pipelines ORDER BY is_default DESC, name ASC');
  const { rows: stages } = await query('SELECT * FROM pipeline_stages ORDER BY pipeline_id, sort_order ASC');

  res.json({
    pipelines: pipelines.map((p) => ({
      ...p,
      stages: stages.filter((s) => s.pipeline_id === p.id),
    })),
  });
});

export const listDeals = asyncHandler(async (req, res) => {
  const params = req.query.pipelineId ? [req.query.pipelineId] : [];
  const pipelineFilter = req.query.pipelineId ? 'AND d.pipeline_id = $1' : '';
  const scope = orgScopeSql(req, params.length + 1, 'd.organization_id');

  const { rows } = await query(
    `SELECT d.*, c.name AS client_name, s.name AS stage_name, s.probability_pct, s.is_won, s.is_lost
     FROM deals d
     LEFT JOIN clients c ON c.id = d.client_id
     JOIN pipeline_stages s ON s.id = d.stage_id
     WHERE d.deleted_at IS NULL ${pipelineFilter} ${scope.clause}
     ORDER BY d.created_at DESC`,
    [...params, ...scope.params]
  );
  res.json({ deals: rows });
});

export const getPipelineSummary = asyncHandler(async (req, res) => {
  const scope = orgScopeSql(req, 1, 'd.organization_id');
  const { rows } = await query(
    `SELECT d.value, s.probability_pct, s.is_won, s.is_lost
     FROM deals d JOIN pipeline_stages s ON s.id = d.stage_id
     WHERE d.deleted_at IS NULL ${scope.clause}`,
    scope.params
  );

  const openDeals = rows.filter((r) => !r.is_won && !r.is_lost);
  const wonDeals = rows.filter((r) => r.is_won);
  const lostDeals = rows.filter((r) => r.is_lost);

  const totalPipelineValue = openDeals.reduce((sum, d) => sum + Number(d.value), 0);
  const weightedForecast = openDeals.reduce((sum, d) => sum + Number(d.value) * (d.probability_pct / 100), 0);
  const wonValue = wonDeals.reduce((sum, d) => sum + Number(d.value), 0);
  const closedCount = wonDeals.length + lostDeals.length;
  const winRate = closedCount > 0 ? Math.round((wonDeals.length / closedCount) * 100) : null;

  res.json({
    openDealsCount: openDeals.length,
    totalPipelineValue,
    weightedForecast: Math.round(weightedForecast * 100) / 100,
    wonValue,
    winRate,
  });
});

const dealSchema = z.object({
  clientId: z.string().uuid().optional().nullable(),
  pipelineId: z.string().uuid(),
  stageId: z.string().uuid(),
  title: z.string().min(1).max(200),
  value: z.number().nonnegative().optional().default(0),
  expectedCloseDate: z.string().optional().nullable(),
  notes: z.string().optional(),
});

export const createDeal = asyncHandler(async (req, res) => {
  const body = dealSchema.parse(req.body);

  // Same derive-from-client rule as invoices/proposals: a deal without a
  // client (rare, but the schema allows it) falls back to the creating
  // user's own organization instead of being left org-less.
  let organizationId = body.clientId ? await resolveOrgIdFromClient(body.clientId) : null;
  if (body.clientId) assertResourceOrgAccess(req, organizationId);
  if (!organizationId) {
    // "View as Organization" mode lets a super admin create a client-less
    // deal directly inside the org they're viewing, same as a real admin.
    organizationId = isSuperAdmin(req.user.role) ? getEffectiveOrganizationId(req) : req.user.organizationId;
    if (!organizationId) throw new ApiError(400, 'organizationId could not be derived — set clientId, or create this deal from within an organization context.');
  }

  const { rows } = await query(
    `INSERT INTO deals (client_id, pipeline_id, stage_id, title, value, expected_close_date, notes, owner_id, organization_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      body.clientId || null,
      body.pipelineId,
      body.stageId,
      body.title,
      body.value,
      body.expectedCloseDate || null,
      body.notes || null,
      req.user.id,
      organizationId,
    ]
  );
  res.status(201).json({ deal: rows[0] });
});

const dealUpdateSchema = dealSchema.partial();
const COLUMN_MAP = {
  clientId: 'client_id',
  pipelineId: 'pipeline_id',
  stageId: 'stage_id',
  title: 'title',
  value: 'value',
  expectedCloseDate: 'expected_close_date',
  notes: 'notes',
};

async function assertDealOrgAccess(req) {
  const { rows } = await query('SELECT organization_id FROM deals WHERE id = $1 AND deleted_at IS NULL', [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Deal not found');
  assertResourceOrgAccess(req, rows[0].organization_id);
}

export const updateDeal = asyncHandler(async (req, res) => {
  await assertDealOrgAccess(req);
  const body = dealUpdateSchema.parse(req.body);
  const fields = Object.keys(body);
  if (fields.length === 0) throw new ApiError(400, 'No fields to update');

  const setClause = fields.map((f, i) => `${COLUMN_MAP[f]} = $${i + 2}`).join(', ');
  const values = fields.map((f) => body[f]);

  const { rows } = await query(
    `UPDATE deals SET ${setClause}, updated_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id, ...values]
  );
  if (!rows[0]) throw new ApiError(404, 'Deal not found');
  const deal = rows[0];

  // No before/after stage diff exists for deals otherwise — updateDeal
  // is a generic column-map UPDATE with no notion of "won" or "lost" on
  // its own, so whether this write actually closed the deal has to be
  // derived from the target stage's own is_won/is_lost flags, the same
  // lookup dealFunnelSync.service.js already does for WhatsApp buying-
  // intent detection.
  if (fields.includes('stageId')) {
    const { rows: stageRows } = await query('SELECT is_won, is_lost FROM pipeline_stages WHERE id = $1', [
      deal.stage_id,
    ]);
    const stage = stageRows[0];
    if (stage?.is_won) {
      fireAutomationEvent('deal.won', { dealId: deal.id, title: deal.title, clientId: deal.client_id, value: deal.value }).catch(
        (err) => console.error('[automation-events] deal.won failed:', err.message)
      );
    } else if (stage?.is_lost) {
      fireAutomationEvent('deal.lost', { dealId: deal.id, title: deal.title, clientId: deal.client_id, value: deal.value }).catch(
        (err) => console.error('[automation-events] deal.lost failed:', err.message)
      );
    }
  }

  res.json({ deal });
});

export const deleteDeal = asyncHandler(async (req, res) => {
  await assertDealOrgAccess(req);
  const deleted = await softDelete('deal', req.params.id);
  if (!deleted) throw new ApiError(404, 'Deal not found');
  res.status(204).send();
});

/**
 * Shared by the HTTP conversion endpoint and the AI action router. Moves
 * the deal into "Proposal Sent" if that stage exists further along the
 * pipeline than the deal's current stage — never rewinds a deal that's
 * already past that point (e.g. in Negotiation) just because a revised
 * proposal was generated.
 */
export async function createProposalFromDealRecord(dealId, userId) {
  const { rows } = await query('SELECT * FROM deals WHERE id = $1', [dealId]);
  const deal = rows[0];
  if (!deal) throw new ApiError(404, 'Deal not found');

  const proposal = await createProposalRecord({
    clientId: deal.client_id,
    dealId: deal.id,
    title: deal.title,
    items: [{ description: deal.title, quantity: 1, unitPrice: Number(deal.value) }],
    taxRate: 18,
    notes: deal.notes,
    createdBy: userId,
  });

  const { rows: stageRows } = await query(
    `SELECT s.*, current.sort_order AS current_sort_order
     FROM pipeline_stages s, (SELECT sort_order FROM pipeline_stages WHERE id = $2) AS current
     WHERE s.pipeline_id = $1 AND s.name ILIKE 'Proposal Sent' AND s.sort_order > current.sort_order`,
    [deal.pipeline_id, deal.stage_id]
  );
  const nextStage = stageRows[0];
  if (nextStage) {
    await query('UPDATE deals SET stage_id = $2, updated_at = now() WHERE id = $1', [deal.id, nextStage.id]);
  }

  return { proposal, deal };
}

export const createProposalFromDeal = asyncHandler(async (req, res) => {
  await assertDealOrgAccess(req);
  const { proposal } = await createProposalFromDealRecord(req.params.id, req.user.id);
  res.status(201).json({ proposal });
});
