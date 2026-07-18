import { ZodError } from 'zod';
import { ApiError } from '../utils/apiError.js';
import { WhatsAppApiError } from '../services/whatsapp.service.js';
import { MetaApiError } from '../services/meta.service.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Not found' });
}

// A ZodError thrown by any controller's schema.parse(req.body) (invalid
// input shape, not a server fault) was previously falling through to the
// generic 500 branch below — every validation failure looked like a server
// crash instead of "you sent something invalid". Formats the same way
// ApiError's own validation path already does elsewhere in this app.
function formatZodError(err) {
  return err.issues.map((issue) => `${issue.path.join('.') || '(body)'}: ${issue.message}`).join('; ');
}

export function errorHandler(err, req, res, next) {
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({ error: err.message, details: err.details });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({ error: `Invalid request: ${formatZodError(err)}` });
  }

  // Meta's Graph API (WhatsApp and Meta Ads) rejecting a request is a
  // real, actionable failure ("(#100) Invalid parameter", an expired
  // token, a recipient outside a test app's allowed list) — not a bug in
  // this server. Previously fell through to the generic 500 below with
  // Meta's actual explanation logged server-side but never shown to the
  // user, the same "custom Error subclass the handler doesn't know
  // about" gap already fixed once for WhatsApp-specific service
  // functions (Phase 55/59) — this closes it for every call site at
  // once, present and future, instead of wrapping each one individually.
  if (err instanceof WhatsAppApiError || err instanceof MetaApiError) {
    console.error(`[${err.name}]`, err.message, err.details || '');
    return res.status(502).json({ error: `Meta rejected the request: ${err.message}` });
  }

  console.error('[error]', err);
  res.status(500).json({ error: 'Internal server error' });
}
