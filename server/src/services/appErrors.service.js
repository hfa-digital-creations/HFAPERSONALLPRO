import crypto from 'node:crypto';
import { query } from '../config/db.js';

/**
 * The app's record of its own errors (server 500s, crashes, failed jobs,
 * browser errors). The same error is one row with a count, so the voice
 * assistant can say "this broke 12 times today" instead of 12 alerts.
 * Recording never throws — an error logger that crashes is worse than none.
 */

function fingerprint(source, message, stack) {
  const normMessage = String(message || '')
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '<id>')
    .replace(/\d+/g, '<n>')
    .slice(0, 300);
  // First frame inside our own code pins down *where* it happened.
  const frame = String(stack || '')
    .split('\n')
    .find((l) => /[\\/](src|server|client)[\\/]/.test(l) && !/node_modules/.test(l));
  const where = (frame || '').replace(/:\d+:\d+\)?\s*$/, '').trim();
  return crypto.createHash('sha1').update(`${source}|${normMessage}|${where}`).digest('hex');
}

const IGNORED = [/ResizeObserver loop/i, /Script error\.?$/i, /Load failed$/i, /NetworkError when attempting/i, /aborted/i];

export async function recordAppError({ source, message, stack, context = {} }) {
  try {
    if (!message || IGNORED.some((re) => re.test(message))) return;
    const fp = fingerprint(source, message, stack);
    await query(
      `INSERT INTO app_errors (fingerprint, source, message, stack, context)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (fingerprint) DO UPDATE SET
         count = app_errors.count + 1,
         last_seen = now(),
         stack = EXCLUDED.stack,
         context = EXCLUDED.context,
         -- It came back after a fix: open it again.
         status = CASE WHEN app_errors.status = 'fixed' THEN 'open' ELSE app_errors.status END`,
      [fp, source, String(message).slice(0, 2000), stack ? String(stack).slice(0, 8000) : null, JSON.stringify(context).slice(0, 4000)]
    );
  } catch (err) {
    console.error('[app-errors] could not record error:', err.message);
  }
}

export async function listAppErrors({ status = ['open', 'fixing'], limit = 20 } = {}) {
  const { rows } = await query(
    `SELECT id, source, message, context, count, status, first_seen, last_seen FROM app_errors
     WHERE status = ANY($1) ORDER BY last_seen DESC LIMIT $2`,
    [status, limit]
  );
  return rows;
}

export async function getAppError(id) {
  const { rows } = await query('SELECT * FROM app_errors WHERE id = $1', [id]);
  return rows[0] || null;
}

export async function setAppErrorStatus(id, status) {
  await query('UPDATE app_errors SET status = $2 WHERE id = $1', [id, status]);
}

/** Open errors the voice assistant hasn't mentioned yet (and marks them mentioned). */
export async function takeUnannouncedErrors() {
  const { rows } = await query(
    `UPDATE app_errors SET announced_at = now()
     WHERE status = 'open' AND (announced_at IS NULL OR last_seen > announced_at)
     RETURNING id, message, source, count, context`
  );
  return rows;
}

/** One plain line per error, for the assistant to read out. */
export function describeError(e, i) {
  const where = e.context?.route ? ` on ${e.context.method || ''} ${e.context.route}`.trimEnd() : e.context?.job ? ` in the "${e.context.job}" background job` : e.context?.page ? ` on page ${e.context.page}` : '';
  return `${i + 1}. [${e.source}] ${String(e.message).slice(0, 160)}${where} — ${e.count} time${e.count === 1 ? '' : 's'}, last ${new Date(e.last_seen).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}`;
}
