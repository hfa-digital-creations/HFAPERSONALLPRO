import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';

export const listRoutingRules = asyncHandler(async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM meta_routing_rules WHERE deleted_at IS NULL ORDER BY priority ASC, created_at ASC'
  );
  res.json({ rules: rows });
});

const ruleSchema = z.object({
  name: z.string().trim().min(1).max(200),
  priority: z.number().int().default(100),
  matchType: z.enum(['all', 'campaign', 'city', 'state']).default('all'),
  matchValue: z.string().trim().max(150).optional(),
  assignmentMethod: z.enum(['fixed_user', 'round_robin', 'workload']),
  userPool: z.array(z.string().uuid()).min(1, 'At least one user is required'),
});

export const createRoutingRule = asyncHandler(async (req, res) => {
  const body = ruleSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO meta_routing_rules (name, priority, match_type, match_value, assignment_method, user_pool, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     RETURNING *`,
    [
      body.name,
      body.priority,
      body.matchType,
      body.matchType === 'all' ? null : body.matchValue || null,
      body.assignmentMethod,
      JSON.stringify(body.userPool),
      req.user.id,
    ]
  );
  res.status(201).json({ rule: rows[0] });
});

export const updateRoutingRule = asyncHandler(async (req, res) => {
  const body = ruleSchema.parse(req.body);
  const { rows } = await query(
    `UPDATE meta_routing_rules
     SET name = $2, priority = $3, match_type = $4, match_value = $5, assignment_method = $6, user_pool = $7, updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [
      req.params.id,
      body.name,
      body.priority,
      body.matchType,
      body.matchType === 'all' ? null : body.matchValue || null,
      body.assignmentMethod,
      JSON.stringify(body.userPool),
    ]
  );
  if (!rows[0]) throw new ApiError(404, 'Routing rule not found');
  res.json({ rule: rows[0] });
});

export const toggleRoutingRule = asyncHandler(async (req, res) => {
  const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
  const { rows } = await query(
    'UPDATE meta_routing_rules SET is_active = $2, updated_at = now() WHERE id = $1 RETURNING *',
    [req.params.id, isActive]
  );
  if (!rows[0]) throw new ApiError(404, 'Routing rule not found');
  res.json({ rule: rows[0] });
});

export const deleteRoutingRule = asyncHandler(async (req, res) => {
  const deleted = await softDelete('meta_routing_rule', req.params.id);
  if (!deleted) throw new ApiError(404, 'Routing rule not found');
  res.json({ deleted: true });
});

export const listRoutingLog = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT g.*, r.name AS rule_name, u.name AS assigned_user_name,
            ml.full_name AS lead_name, ml.email AS lead_email, ml.phone AS lead_phone
     FROM meta_lead_routing_log g
     LEFT JOIN meta_routing_rules r ON r.id = g.rule_id
     LEFT JOIN users u ON u.id = g.assigned_user_id
     LEFT JOIN meta_leads ml ON ml.id = g.meta_lead_id
     ORDER BY g.created_at DESC
     LIMIT 100`
  );
  res.json({ log: rows });
});
