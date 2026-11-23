import { Router } from 'express';
import multer from 'multer';
import {
  listOrganizations,
  getOrganization,
  createOrganization,
  updateOrganization,
  getSystemSummary,
  startTrialHandler,
  assignPlanHandler,
  createSubscriptionCheckoutHandler,
  setChatbotCreditsHandler,
  addChatbotCreditsHandler,
  getChatbotUsageHandler,
  updateBrandingHandler,
  uploadLogoHandler,
  getLogoHandler,
  getBrandingHandler,
} from '../controllers/organizations.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

export const organizationsRouter = Router();

// Registered before the super_admin-only gate below, and deliberately
// with NO requireAuth — a logo is never sensitive data, and a plain
// <img src> tag (Sidebar.tsx) can't attach the app's bearer token the
// way axios calls do, so this has to be a genuinely public GET. Same
// exception-to-the-router reasoning applies to /branding: every member
// of an org (any authenticated role) needs the org's name/color, not
// just a super admin.
organizationsRouter.get('/:id/logo', getLogoHandler);
organizationsRouter.get('/:id/branding', requireAuth, getBrandingHandler);

// Must come before '/:id' below — otherwise Express would match this
// literal path against the :id param route instead (":id" = "system-summary").
organizationsRouter.get('/system-summary', requireAuth, requireRole('super_admin'), getSystemSummary);

// Also registered before the super_admin-only gate — an org's own admin
// can read their own org's record and self-subscribe it to a real paid
// plan (Razorpay checkout) without needing a super admin to do it for
// them. Each handler does its own fine-grained check (super_admin: any
// org; admin: only req.user.organizationId === req.params.id) since
// requireRole can't express "this role, but only for their own record".
organizationsRouter.get('/:id', requireAuth, getOrganization);
organizationsRouter.post('/:id/subscribe', requireAuth, createSubscriptionCheckoutHandler);

organizationsRouter.use(requireAuth, requireRole('super_admin'));
organizationsRouter.get('/', listOrganizations);
organizationsRouter.post('/', createOrganization);
organizationsRouter.patch('/:id', updateOrganization);
organizationsRouter.post('/:id/trial', startTrialHandler);
organizationsRouter.post('/:id/assign-plan', assignPlanHandler);
organizationsRouter.patch('/:id/chatbot-credits', setChatbotCreditsHandler);
organizationsRouter.post('/:id/chatbot-credits/add', addChatbotCreditsHandler);
organizationsRouter.get('/:id/chatbot-usage', getChatbotUsageHandler);
organizationsRouter.patch('/:id/branding', updateBrandingHandler);
organizationsRouter.post('/:id/logo', upload.single('logo'), uploadLogoHandler);
