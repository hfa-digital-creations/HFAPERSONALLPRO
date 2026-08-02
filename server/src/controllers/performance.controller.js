import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';

// --- Goals ---

export const listEmployeeGoals = asyncHandler(async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM employee_goals WHERE employee_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC',
    [req.params.id]
  );
  res.json({ goals: rows });
});

const goalFields = {
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  targetDate: z.string().optional(),
  status: z.enum(['not_started', 'in_progress', 'completed', 'at_risk']).optional(),
  progressPercent: z.number().int().min(0).max(100).optional(),
};
const createGoalSchema = z.object(goalFields);
const updateGoalSchema = z.object(goalFields).partial();

const GOAL_COLUMN_MAP = {
  title: 'title',
  description: 'description',
  targetDate: 'target_date',
  status: 'status',
  progressPercent: 'progress_percent',
};

export const createGoal = asyncHandler(async (req, res) => {
  const body = createGoalSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO employee_goals (employee_id, title, description, target_date, status, progress_percent, created_by)
     VALUES ($1, $2, $3, $4, COALESCE($5, 'not_started'), COALESCE($6, 0), $7) RETURNING *`,
    [req.params.id, body.title, body.description || null, body.targetDate || null, body.status, body.progressPercent, req.user.id]
  );
  res.status(201).json({ goal: rows[0] });
});

export const updateGoal = asyncHandler(async (req, res) => {
  const body = updateGoalSchema.parse(req.body);
  const fields = Object.keys(body);
  if (fields.length === 0) throw new ApiError(400, 'No fields to update');

  const setClause = fields.map((f, i) => `${GOAL_COLUMN_MAP[f]} = $${i + 2}`).join(', ');
  const values = fields.map((f) => body[f]);
  const { rows } = await query(`UPDATE employee_goals SET ${setClause} WHERE id = $1 RETURNING *`, [
    req.params.goalId,
    ...values,
  ]);
  if (!rows[0]) throw new ApiError(404, 'Goal not found');
  res.json({ goal: rows[0] });
});

export const deleteGoal = asyncHandler(async (req, res) => {
  const deleted = await softDelete('employee_goal', req.params.goalId);
  if (!deleted) throw new ApiError(404, 'Goal not found');
  res.status(204).send();
});

// --- Performance reviews ---

export const listPerformanceReviews = asyncHandler(async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM performance_reviews WHERE employee_id = $1 ORDER BY created_at DESC',
    [req.params.id]
  );
  res.json({ reviews: rows });
});

const reviewSchema = z.object({
  reviewPeriod: z.string().min(1).max(50),
  reviewType: z.enum(['self', 'manager', 'peer']),
  reviewerName: z.string().max(150).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  strengths: z.string().optional(),
  areasForImprovement: z.string().optional(),
  trainingRecommendation: z.string().optional(),
  recommendation: z.enum(['none', 'increment', 'promotion', 'pip']).optional(),
});

export const createReview = asyncHandler(async (req, res) => {
  const body = reviewSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO performance_reviews (
       employee_id, review_period, review_type, reviewer_name, rating, strengths,
       areas_for_improvement, training_recommendation, recommendation, created_by
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, 'none'), $10) RETURNING *`,
    [
      req.params.id,
      body.reviewPeriod,
      body.reviewType,
      body.reviewerName || null,
      body.rating || null,
      body.strengths || null,
      body.areasForImprovement || null,
      body.trainingRecommendation || null,
      body.recommendation,
      req.user.id,
    ]
  );
  res.status(201).json({ review: rows[0] });
});

export const updateReviewStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['draft', 'submitted', 'finalized']) }).parse(req.body);
  const { rows } = await query('UPDATE performance_reviews SET status = $2 WHERE id = $1 RETURNING *', [
    req.params.reviewId,
    status,
  ]);
  if (!rows[0]) throw new ApiError(404, 'Review not found');
  res.json({ review: rows[0] });
});
