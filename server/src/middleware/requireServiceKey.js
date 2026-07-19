import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';

// A separate, dedicated auth path for n8n's own HTTP Request nodes calling
// back into /api/automation/actions/* — not a second auth scheme bolted
// onto the normal user-facing routes (those stay requireAuth-only), so a
// leaked service key can only ever reach this deliberately narrow action
// surface. Same "shared secret stands in for auth" posture as the Meta/
// WhatsApp inbound webhooks (metaWebhook.routes.js, whatsappWebhook.routes.js),
// just via a static header instead of a per-request HMAC signature since
// there's no request-body-tampering concern symmetrical to Meta's case —
// n8n and this app are both fully trusted, self-hosted, same-operator systems.
export function requireServiceKey(req, res, next) {
  if (!env.n8n.serviceApiKey) {
    return next(new ApiError(503, 'Automation actions are not configured — set N8N_SERVICE_API_KEY.'));
  }

  const provided = req.headers['x-api-key'];
  if (!provided || typeof provided !== 'string') {
    return next(new ApiError(401, 'Missing x-api-key header'));
  }

  const expected = Buffer.from(env.n8n.serviceApiKey);
  const actual = Buffer.from(provided);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return next(new ApiError(401, 'Invalid service API key'));
  }

  next();
}
