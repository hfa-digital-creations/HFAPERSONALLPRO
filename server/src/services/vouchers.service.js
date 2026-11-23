import crypto from 'node:crypto';
import { query, withTransaction } from '../config/db.js';
import { ApiError } from '../utils/apiError.js';

// Every voucher this app ever issues is HFA-prefixed — enforced again at
// the DB layer (072_plans_vouchers_subscriptions.sql's CHECK constraint)
// so this is a convenience generator, not the only place the rule lives.
function generateCode() {
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `HFA-${suffix}`;
}

export async function listVouchers() {
  const { rows } = await query(
    `SELECT v.*, p.name AS plan_name
     FROM vouchers v
     LEFT JOIN plans p ON p.id = v.plan_id
     ORDER BY v.created_at DESC`
  );
  return rows;
}

export async function createVoucher({ code, discountType, discountValue, planId, maxRedemptions, expiresAt, createdBy }) {
  const normalizedCode = (code || generateCode()).trim().toUpperCase();
  if (!normalizedCode.startsWith('HFA')) {
    throw new ApiError(400, 'Voucher codes must start with "HFA".');
  }

  const { rows: existing } = await query('SELECT id FROM vouchers WHERE code = $1', [normalizedCode]);
  if (existing.length > 0) throw new ApiError(409, 'A voucher with this code already exists.');

  const { rows } = await query(
    `INSERT INTO vouchers (code, discount_type, discount_value, plan_id, max_redemptions, expires_at, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [normalizedCode, discountType, discountValue, planId || null, maxRedemptions ?? null, expiresAt || null, createdBy]
  );
  return rows[0];
}

export async function setVoucherActive(voucherId, isActive) {
  const { rows } = await query(`UPDATE vouchers SET is_active = $2 WHERE id = $1 RETURNING *`, [voucherId, isActive]);
  if (!rows[0]) throw new ApiError(404, 'Voucher not found');
  return rows[0];
}

const FREE_TRIAL_DEFAULT_DAYS = 14;

// Applies a voucher to an organization. free_trial_days vouchers have an
// immediate, concrete effect (extends organizations.trial_ends_at);
// percentage/fixed_amount vouchers are recorded and returned as discount
// info for the super admin to factor in when pricing that org's plan —
// there's no per-charge discount primitive wired into the Razorpay
// Subscriptions flow yet (subscriptions.service.js), so auto-applying a
// running discount to every future charge isn't a real capability this
// build has, and claiming otherwise would be dishonest.
export async function redeemVoucher({ code, organizationId, redeemedBy }) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(`SELECT * FROM vouchers WHERE code = $1 FOR UPDATE`, [code.trim().toUpperCase()]);
    const voucher = rows[0];
    if (!voucher) throw new ApiError(404, 'Voucher not found');
    if (!voucher.is_active) throw new ApiError(410, 'This voucher is no longer active.');
    if (voucher.expires_at && new Date(voucher.expires_at) < new Date()) throw new ApiError(410, 'This voucher has expired.');
    if (voucher.max_redemptions !== null && voucher.times_redeemed >= voucher.max_redemptions) {
      throw new ApiError(410, 'This voucher has reached its redemption limit.');
    }

    const { rows: existingRedemption } = await client.query(
      `SELECT id FROM voucher_redemptions WHERE voucher_id = $1 AND organization_id = $2`,
      [voucher.id, organizationId]
    );
    if (existingRedemption.length > 0) throw new ApiError(409, 'This organization has already redeemed this voucher.');

    await client.query(
      `INSERT INTO voucher_redemptions (voucher_id, organization_id, redeemed_by) VALUES ($1, $2, $3)`,
      [voucher.id, organizationId, redeemedBy]
    );
    await client.query(`UPDATE vouchers SET times_redeemed = times_redeemed + 1 WHERE id = $1`, [voucher.id]);

    let trialExtended = null;
    if (voucher.discount_type === 'free_trial_days') {
      const days = Number(voucher.discount_value) || FREE_TRIAL_DEFAULT_DAYS;
      const { rows: orgRows } = await client.query('SELECT trial_ends_at, subscription_status FROM organizations WHERE id = $1', [organizationId]);
      const org = orgRows[0];
      if (!org) throw new ApiError(404, 'Organization not found');
      const base = org.trial_ends_at && new Date(org.trial_ends_at) > new Date() ? new Date(org.trial_ends_at) : new Date();
      base.setDate(base.getDate() + days);
      await client.query(
        `UPDATE organizations SET trial_ends_at = $2, subscription_status = 'trialing' WHERE id = $1`,
        [organizationId, base]
      );
      trialExtended = base;
    }

    return {
      voucher,
      appliedDiscount:
        voucher.discount_type === 'free_trial_days'
          ? null
          : { type: voucher.discount_type, value: Number(voucher.discount_value) },
      trialExtendedTo: trialExtended,
    };
  });
}
