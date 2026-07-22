import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';

// A separate, dedicated auth path for a trusted external service calling
// back into this app (n8n's HTTP Request nodes, or the standalone
// whatsapp-web-service Puppeteer process) — not a second auth scheme
// bolted onto the normal user-facing routes (those stay requireAuth-only),
// so a leaked service key can only ever reach the one deliberately narrow
// surface it was issued for. Same "shared secret stands in for auth"
// posture as the Meta/WhatsApp inbound webhooks (metaWebhook.routes.js,
// whatsappWebhook.routes.js), just via a static header instead of a
// per-request HMAC signature since there's no request-body-tampering
// concern symmetrical to Meta's case — every one of these services is
// fully trusted, self-hosted, same-operator.
//
// Factory rather than one hardcoded check: each external service gets
// its own distinct key (n8n's, whatsapp-web-service's, ...) so leaking
// one can never be replayed against a different service's endpoints.
export function createRequireServiceKey(expectedKey, configHint) {
  return function requireServiceKeyMiddleware(req, res, next) {
    if (!expectedKey) {
      return next(new ApiError(503, `This isn't configured yet — set ${configHint}.`));
    }

    const provided = req.headers['x-api-key'];
    if (!provided || typeof provided !== 'string') {
      return next(new ApiError(401, 'Missing x-api-key header'));
    }

    const expected = Buffer.from(expectedKey);
    const actual = Buffer.from(provided);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      return next(new ApiError(401, 'Invalid service API key'));
    }

    next();
  };
}

// The n8n-facing instance — unchanged behavior/import shape for every
// existing caller (automationActions.routes.js).
export const requireServiceKey = createRequireServiceKey(env.n8n.serviceApiKey, 'N8N_SERVICE_API_KEY');
