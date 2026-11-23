import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { listVouchers, createVoucher, setVoucherActive, redeemVoucher } from '../services/vouchers.service.js';

export const getVouchers = asyncHandler(async (req, res) => {
  const vouchers = await listVouchers();
  res.json({ vouchers });
});

const createVoucherSchema = z.object({
  code: z.string().min(3).max(40).optional(),
  discountType: z.enum(['percentage', 'fixed_amount', 'free_trial_days']),
  discountValue: z.number().positive(),
  planId: z.string().uuid().optional(),
  maxRedemptions: z.number().int().positive().optional(),
  expiresAt: z.string().optional(),
});

export const createVoucherHandler = asyncHandler(async (req, res) => {
  const body = createVoucherSchema.parse(req.body);
  const voucher = await createVoucher({ ...body, createdBy: req.user.id });
  res.status(201).json({ voucher });
});

export const deactivateVoucherHandler = asyncHandler(async (req, res) => {
  const voucher = await setVoucherActive(req.params.id, false);
  res.json({ voucher });
});

export const reactivateVoucherHandler = asyncHandler(async (req, res) => {
  const voucher = await setVoucherActive(req.params.id, true);
  res.json({ voucher });
});

const redeemSchema = z.object({
  code: z.string().min(3),
  organizationId: z.string().uuid(),
});

export const redeemVoucherHandler = asyncHandler(async (req, res) => {
  const body = redeemSchema.parse(req.body);
  const result = await redeemVoucher({ ...body, redeemedBy: req.user.id });
  res.json(result);
});
