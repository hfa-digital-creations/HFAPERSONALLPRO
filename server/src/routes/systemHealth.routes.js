import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { recordAppError, listAppErrors, setAppErrorStatus, getAppError } from '../services/appErrors.service.js';
import { codeFixAvailability, listFixRuns, startCodeFix, undoCodeFix, runningFix } from '../services/codeFix.service.js';

// Settings → System health: the app's own errors and AI code-fix runs.
export const systemHealthRouter = Router();
systemHealthRouter.use(requireAuth);

// Any signed-in browser reports its own JS errors (throttled client-side).
systemHealthRouter.post(
  '/client-errors',
  asyncHandler(async (req, res) => {
    const b = z
      .object({ message: z.string().min(1).max(2000), stack: z.string().max(8000).optional(), page: z.string().max(300).optional() })
      .parse(req.body);
    await recordAppError({ source: 'client', message: b.message, stack: b.stack, context: { page: b.page } });
    res.status(204).end();
  })
);

const admin = requireRole('super_admin', 'owner', 'admin');

systemHealthRouter.get(
  '/',
  admin,
  asyncHandler(async (req, res) => {
    const [errors, runs, running] = await Promise.all([listAppErrors({ status: ['open', 'fixing', 'fixed', 'ignored'], limit: 50 }), listFixRuns(20), runningFix()]);
    res.json({ availability: codeFixAvailability(), errors, runs, running: !!running });
  })
);

systemHealthRouter.post(
  '/errors/:id/fix',
  admin,
  asyncHandler(async (req, res) => {
    if (!(await getAppError(req.params.id))) throw new ApiError(404, 'Not found');
    try {
      res.status(202).json({ run: await startCodeFix({ errorId: req.params.id, userId: req.user.id }) });
    } catch (err) {
      throw new ApiError(err.status || 500, err.message);
    }
  })
);

systemHealthRouter.post(
  '/fix',
  admin,
  asyncHandler(async (req, res) => {
    const { description } = z.object({ description: z.string().trim().min(10).max(3000) }).parse(req.body);
    try {
      res.status(202).json({ run: await startCodeFix({ instruction: description, userId: req.user.id }) });
    } catch (err) {
      throw new ApiError(err.status || 500, err.message);
    }
  })
);

systemHealthRouter.post(
  '/errors/:id/status',
  admin,
  asyncHandler(async (req, res) => {
    const { status } = z.object({ status: z.enum(['open', 'ignored']) }).parse(req.body);
    await setAppErrorStatus(req.params.id, status);
    res.json({ ok: true });
  })
);

systemHealthRouter.post(
  '/runs/:id/undo',
  admin,
  asyncHandler(async (req, res) => {
    try {
      res.json(await undoCodeFix(req.params.id));
    } catch (err) {
      throw new ApiError(err.status || 500, err.message);
    }
  })
);
