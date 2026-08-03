import { query } from '../config/db.js';

// The editable price list the AI quotation generator (quotationGenerator
// .service.js) draws from — see 059_ai_quotations.sql's comment on why
// prices are never invented by the AI. Deliberately a flat CRUD table,
// no soft-delete: a rate card row being wrong/outdated is corrected by
// editing or deactivating it (is_active), not something anyone needs to
// restore from Trash.

export async function listRateCards() {
  const { rows } = await query(
    `SELECT * FROM service_rate_cards ORDER BY category ASC, sort_order ASC, sub_service ASC`
  );
  return rows;
}

// Used by quotationGenerator.service.js — only priced, active rows are
// real, usable rate-card entries; a row with no price yet is a
// placeholder waiting on someone to fill in a real number.
export async function listActivePricedRateCards() {
  const { rows } = await query(
    `SELECT * FROM service_rate_cards WHERE is_active = true AND price IS NOT NULL ORDER BY category ASC, sort_order ASC`
  );
  return rows;
}

export async function createRateCard({ category, subService, description, price, priceType, sortOrder }) {
  const { rows } = await query(
    `INSERT INTO service_rate_cards (category, sub_service, description, price, price_type, sort_order)
     VALUES ($1, $2, $3, $4, $5, COALESCE($6, 0)) RETURNING *`,
    [category, subService, description || null, price ?? null, priceType || 'fixed', sortOrder ?? null]
  );
  return rows[0];
}

export async function updateRateCard(id, patch) {
  const fields = [];
  const values = [id];
  let i = 2;
  for (const [key, col] of [
    ['category', 'category'],
    ['subService', 'sub_service'],
    ['description', 'description'],
    ['price', 'price'],
    ['priceType', 'price_type'],
    ['isActive', 'is_active'],
    ['sortOrder', 'sort_order'],
  ]) {
    if (patch[key] !== undefined) {
      fields.push(`${col} = $${i}`);
      values.push(patch[key]);
      i += 1;
    }
  }
  if (fields.length === 0) return null;
  fields.push('updated_at = now()');
  const { rows } = await query(
    `UPDATE service_rate_cards SET ${fields.join(', ')} WHERE id = $1 RETURNING *`,
    values
  );
  return rows[0] || null;
}

export async function deleteRateCard(id) {
  const { rowCount } = await query('DELETE FROM service_rate_cards WHERE id = $1', [id]);
  return rowCount > 0;
}
