import { Router } from 'express';
import { receiveRazorpayWebhook } from '../controllers/razorpayWebhook.controller.js';

// Deliberately outside requireAuth — this is Razorpay's own server
// calling us, not a logged-in user. Signature verification
// (X-Razorpay-Signature, checked inside receiveRazorpayWebhook) stands
// in for auth here, same pattern as metaWebhook.routes.js.
export const razorpayWebhookRouter = Router();

razorpayWebhookRouter.post('/', receiveRazorpayWebhook);
