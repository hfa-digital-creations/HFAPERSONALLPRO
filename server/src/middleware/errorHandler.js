import { ZodError } from 'zod';
import { ApiError } from '../utils/apiError.js';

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

  console.error('[error]', err);
  res.status(500).json({ error: 'Internal server error' });
}
