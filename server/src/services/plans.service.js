import { query, withTransaction } from '../config/db.js';
import { isValidFeatureKey } from '../config/features.js';
import { ApiError } from '../utils/apiError.js';

export async function listPlans() {
  const { rows: plans } = await query(`SELECT * FROM plans ORDER BY price ASC, created_at ASC`);
  const { rows: features } = await query(`SELECT plan_id, feature_key FROM plan_features`);
  const byPlan = new Map();
  for (const row of features) {
    if (!byPlan.has(row.plan_id)) byPlan.set(row.plan_id, []);
    byPlan.get(row.plan_id).push(row.feature_key);
  }
  return plans.map((p) => ({ ...p, featureKeys: byPlan.get(p.id) || [] }));
}

export async function getPlan(planId) {
  const { rows } = await query(`SELECT * FROM plans WHERE id = $1`, [planId]);
  const plan = rows[0];
  if (!plan) throw new ApiError(404, 'Plan not found');
  const { rows: features } = await query(`SELECT feature_key FROM plan_features WHERE plan_id = $1`, [planId]);
  return { ...plan, featureKeys: features.map((f) => f.feature_key) };
}

async function setPlanFeatures(client, planId, featureKeys) {
  const invalid = (featureKeys || []).filter((k) => !isValidFeatureKey(k));
  if (invalid.length > 0) throw new ApiError(400, `Unknown feature key(s): ${invalid.join(', ')}`);

  await client.query(`DELETE FROM plan_features WHERE plan_id = $1`, [planId]);
  for (const key of featureKeys || []) {
    await client.query(`INSERT INTO plan_features (plan_id, feature_key) VALUES ($1, $2)`, [planId, key]);
  }
}

export async function createPlan({ name, price, billingInterval, description, featureKeys, chatbotCreditsIncluded, createdBy }) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO plans (name, price, billing_interval, description, chatbot_credits_included, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [name, price, billingInterval || 'monthly', description || null, chatbotCreditsIncluded ?? null, createdBy]
    );
    const plan = rows[0];
    await setPlanFeatures(client, plan.id, featureKeys);
    return { ...plan, featureKeys: featureKeys || [] };
  });
}

export async function updatePlan(planId, { name, price, billingInterval, description, isActive, featureKeys, chatbotCreditsIncluded }) {
  return withTransaction(async (client) => {
    const sets = [];
    const values = [];
    if (name !== undefined) { values.push(name); sets.push(`name = $${values.length}`); }
    if (price !== undefined) { values.push(price); sets.push(`price = $${values.length}`); }
    if (billingInterval !== undefined) { values.push(billingInterval); sets.push(`billing_interval = $${values.length}`); }
    if (description !== undefined) { values.push(description); sets.push(`description = $${values.length}`); }
    if (isActive !== undefined) { values.push(isActive); sets.push(`is_active = $${values.length}`); }
    if (chatbotCreditsIncluded !== undefined) { values.push(chatbotCreditsIncluded); sets.push(`chatbot_credits_included = $${values.length}`); }

    let plan;
    if (sets.length > 0) {
      values.push(planId);
      const { rows } = await client.query(
        `UPDATE plans SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length} RETURNING *`,
        values
      );
      plan = rows[0];
    } else {
      const { rows } = await client.query(`SELECT * FROM plans WHERE id = $1`, [planId]);
      plan = rows[0];
    }
    if (!plan) throw new ApiError(404, 'Plan not found');

    if (featureKeys !== undefined) {
      await setPlanFeatures(client, planId, featureKeys);
    }
    const { rows: features } = await client.query(`SELECT feature_key FROM plan_features WHERE plan_id = $1`, [planId]);
    return { ...plan, featureKeys: features.map((f) => f.feature_key) };
  });
}

export async function deletePlan(planId) {
  const { rows } = await query(`SELECT id FROM organizations WHERE plan_id = $1 LIMIT 1`, [planId]);
  if (rows.length > 0) {
    throw new ApiError(409, 'This plan is assigned to at least one organization — reassign or clear those first.');
  }
  const { rowCount } = await query(`DELETE FROM plans WHERE id = $1`, [planId]);
  if (!rowCount) throw new ApiError(404, 'Plan not found');
}
