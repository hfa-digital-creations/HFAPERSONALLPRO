import { query } from '../../../config/db.js';
import { ownerUserId } from '../helpers.js';

/**
 * AI Engineer: picks the most frequent open app error and has Claude Code
 * fix it (backup, checks and automatic rollback are built into the fixer).
 * Development machines only; capped per day.
 */

async function checkErrors(_input, ctx) {
  const { limits, dryRun } = ctx;
  const { rows: errs } = await query(`SELECT id, message, source, count FROM app_errors WHERE status = 'open' ORDER BY count DESC, last_seen DESC LIMIT 5`);
  if (!errs.length) return { summary: 'No open app errors.', skipped: true };
  if (!limits.autoFixCode) return { summary: `${errs.length} open error(s); auto-fix is off, so they are listed in System health.`, output: { errs } };
  const { codeFixAvailability, startCodeFix, runningFix } = await import('../../codeFix.service.js');
  const avail = codeFixAvailability();
  if (!avail.available) return { summary: `${errs.length} open error(s); cannot auto-fix: ${avail.reason}`, output: { errs } };
  const { rows } = await query(`SELECT count(*)::int AS n FROM code_fix_runs WHERE started_at > now() - interval '24 hours'`);
  if (rows[0].n >= limits.maxCodeFixesPerDay) return { summary: `Daily code-fix limit (${limits.maxCodeFixesPerDay}) reached.`, output: { errs } };
  if (await runningFix()) return { summary: 'A code fix is already running.', output: { errs } };
  const top = errs[0];
  if (dryRun) return { summary: `Dry run: would fix "${top.message.slice(0, 120)}".`, output: { errs } };
  const run = await startCodeFix({ errorId: top.id, userId: await ownerUserId(ctx.organizationId) });
  return { summary: `Started fixing "${top.message.slice(0, 120)}" (you'll get a notification when done).`, output: { runId: run.id } };
}

export const engineer = {
  name: 'AI Engineer',
  role: 'Finds app errors and fixes the code (with backup and undo)',
  tasks: { check_errors: checkErrors },
};
