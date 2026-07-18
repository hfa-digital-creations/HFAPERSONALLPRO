import { query } from '../config/db.js';

// AI-detected buying intent moves a deal one stage forward — it never
// auto-closes one. "Closed Won"/"Closed Lost" (pipeline_stages.is_won/
// is_lost) stay a human decision; this stops one stage short of either.
export async function advanceDealForBuyingIntent(clientId) {
  const { rows: pipelineRows } = await query('SELECT * FROM pipelines WHERE is_default = true LIMIT 1');
  const pipeline = pipelineRows[0];
  if (!pipeline) return null; // no pipeline configured -- honest no-op, not a crash

  const { rows: stages } = await query(
    'SELECT * FROM pipeline_stages WHERE pipeline_id = $1 ORDER BY sort_order ASC',
    [pipeline.id]
  );
  if (stages.length === 0) return null;

  const { rows: existingDeals } = await query(
    `SELECT * FROM deals WHERE client_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [clientId]
  );
  const existing = existingDeals[0];

  if (!existing) {
    const { rows: clientRows } = await query('SELECT name, owner_id FROM clients WHERE id = $1', [clientId]);
    const client = clientRows[0];
    // Buying intent means past simple qualification — start at the
    // second stage if the pipeline has one, matching how a human
    // salesperson would size up a lead who's already asking to proceed.
    const startStage = stages[1] || stages[0];
    const { rows: created } = await query(
      `INSERT INTO deals (client_id, pipeline_id, stage_id, title, owner_id) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [clientId, pipeline.id, startStage.id, `Deal with ${client?.name || 'lead'}`, client?.owner_id || null]
    );
    return { deal: created[0], stageName: startStage.name, created: true, advanced: false };
  }

  const currentIndex = stages.findIndex((s) => s.id === existing.stage_id);
  const currentStage = stages[currentIndex];
  if (currentStage?.is_won || currentStage?.is_lost) {
    return { deal: existing, stageName: currentStage.name, created: false, advanced: false };
  }

  const nextStage = stages[currentIndex + 1];
  if (!nextStage || nextStage.is_won || nextStage.is_lost) {
    // Already at the last non-terminal stage — nothing further to
    // auto-advance into without making a close decision for a human.
    return { deal: existing, stageName: currentStage?.name || null, created: false, advanced: false };
  }

  const { rows: updated } = await query(`UPDATE deals SET stage_id = $2, updated_at = now() WHERE id = $1 RETURNING *`, [
    existing.id,
    nextStage.id,
  ]);
  return { deal: updated[0], stageName: nextStage.name, created: false, advanced: true };
}
