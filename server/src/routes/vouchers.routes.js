import { Router } from 'express';
import {
  getVouchers,
  createVoucherHandler,
  deactivateVoucherHandler,
  reactivateVoucherHandler,
  redeemVoucherHandler,
} from '../controllers/vouchers.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const vouchersRouter = Router();

// Voucher issuance/redemption is super_admin-only — "all things set by
// super admin" was explicit about this, there's no self-service coupon
// entry for an org admin in this build.
vouchersRouter.use(requireAuth, requireRole('super_admin'));
vouchersRouter.get('/', getVouchers);
vouchersRouter.post('/', createVoucherHandler);
vouchersRouter.post('/:id/deactivate', deactivateVoucherHandler);
vouchersRouter.post('/:id/reactivate', reactivateVoucherHandler);
vouchersRouter.post('/redeem', redeemVoucherHandler);
