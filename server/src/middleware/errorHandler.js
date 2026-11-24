import { ZodError } from 'zod';
import { ApiError } from '../utils/apiError.js';
import { MetaApiError } from '../services/meta.service.js';
import { recordAppError } from '../services/appErrors.service.js';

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

  // Meta's Graph API (Meta Ads) rejecting a request is a real, actionable
  // failure ("(#100) Invalid parameter", an expired token) — not a bug
  // in this server. Falls through to the generic 500 below without this,
  // with Meta's actual explanation logged server-side but never shown to
  // the user.
  if (err instanceof MetaApiError) {
    console.error(`[${err.name}]`, err.message, err.details || '');
    return res.status(502).json({ error: `Meta rejected the request: ${err.message}` });
  }

  // Database rule violations are the user's input, not a server bug: answer
  // with a clear message instead of "Internal server error" (and don't log
  // them as app errors). 23505 = duplicate, 23503 = still linked / missing
  // reference, 22P02 = malformed value such as a bad id.
  if (err?.code === '23505') {
    const field = /Key \(([^)]+)\)/.exec(err.detail || '')?.[1]?.replace(/_/g, ' ');
    return res.status(409).json({ error: `This already exists${field ? ` (same ${field})` : ''}.` });
  }
  if (err?.code === '23503') {
    return res.status(409).json({
      error: /is still referenced/.test(err.detail || '')
        ? 'This is still linked to other records, so it can’t be removed yet.'
        : 'A linked record this refers to doesn’t exist.',
    });
  }
  if (err?.code === '22P02') return res.status(400).json({ error: 'Invalid value in the request (for example a malformed id).' });

  console.error('[error]', err);
  // Recorded for Settings → System health and the voice assistant's
  // "any errors?" check (and AI code-fix on request).
  recordAppError({
    source: 'server',
    message: err?.message || String(err),
    stack: err?.stack,
    context: { method: req.method, route: req.originalUrl.split('?')[0] },
  });
  res.status(500).json({ error: 'Internal server error' });
}
