import { query } from '../../config/db.js';
import { listAppErrors, describeError } from '../../services/appErrors.service.js';
import { codeFixAvailability, startCodeFix, undoCodeFix, listFixRuns, runningFix, fixResultSentence } from '../../services/codeFix.service.js';

// Voice/chat access to self-repair: "any errors?" → read them out →
// "proceed" (confirmation-gated) → Claude Code fixes the code in the
// background → the result is spoken back when it finishes. Admins only.

async function requireAdmin(userId) {
  const { rows } = await query('SELECT role FROM users WHERE id = $1', [userId]);
  if (!['super_admin', 'owner', 'admin'].includes(rows[0]?.role)) throw new Error('Only admins can check or fix the app’s code.');
}

async function resolveError(a) {
  const errors = await listAppErrors({ status: ['open'], limit: 20 });
  if (a.errorNumber) {
    const e = errors[Number(a.errorNumber) - 1];
    if (!e) throw new Error(`There is no error number ${a.errorNumber} — there are ${errors.length} open.`);
    return e;
  }
  if (!a.description && errors.length === 1) return errors[0];
  return null;
}

/** @type {import('./types.js').ToolDefinition[]} */
export const codeFixTools = [
  {
    name: 'check_app_errors',
    module: 'system',
    description:
      'Check whether the app itself has errors or bugs (server failures, crashes, failed background jobs, screen errors) — e.g. "ஏதாவது error இருக்கா?", "any errors in the app?", "is anything broken?". Returns them numbered so the user can say which to fix.',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async (_a, ctx) => {
      await requireAdmin(ctx.userId);
      const [errors, running] = await Promise.all([listAppErrors({ status: ['open', 'fixing'], limit: 8 }), runningFix()]);
      const avail = codeFixAvailability();
      if (!errors.length) return { content: `No open errors right now.${running ? ' A code fix is still running.' : ''}`, meta: { navigate: '/settings' } };
      return {
        content: `${errors.length} open error(s):\n${errors.map(describeError).join('\n')}\n${running ? 'A code fix is already running.' : avail.available ? 'Explain them simply (what breaks for the user), then ask which one to fix — say Claude will change the code and it takes a few minutes. Only after they say proceed/yes, call fix_app_error.' : `Automatic fixing is unavailable: ${avail.reason}`}`,
        meta: { navigate: '/settings' },
      };
    },
  },
  {
    name: 'fix_app_error',
    module: 'system',
    description:
      'Have Claude fix the app’s code for an error from check_app_errors (by its number), or for a problem the user describes. Runs in the background for a few minutes; the result is announced when done. ONLY call this right after you asked "shall I fix it?" and the user answered proceed / yes / fix it ("சரி", "பண்ணு") — their answer IS the confirmation, so start immediately without asking again. Never call it on your own initiative.',
    // The user's spoken "proceed" is the confirmation (their explicit wish): no second
    // prompt. Still safe: dev-only, backed up, auto-verified with rollback, and Undo.
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        errorNumber: { type: 'number', description: 'The number from check_app_errors' },
        description: { type: 'string', description: 'If it is not a recorded error: the problem in the user’s words (what is wrong and where)' },
      },
    },
    summarize: async (a, ctx) => {
      await requireAdmin(ctx.userId);
      const e = await resolveError(a);
      if (!e && !a.description) throw new Error('Which error? Give its number from the list, or describe the problem.');
      return `Let Claude change the app's code to fix: ${e ? `"${String(e.message).slice(0, 120)}"` : `"${a.description.slice(0, 120)}"`} (takes a few minutes; you can undo it)`;
    },
    handler: async (a, ctx) => {
      await requireAdmin(ctx.userId);
      const e = await resolveError(a);
      if (!e && !a.description) throw new Error('Which error? Give its number from the list, or describe the problem.');
      await startCodeFix({ errorId: e?.id || null, instruction: e ? null : a.description, userId: ctx.userId });
      return {
        content: 'Started — Claude is fixing it in the background (usually 2-10 minutes). I will tell you as soon as it finishes; you can keep working. If a server file changes, the app may reconnect for a moment.',
        meta: { navigate: '/settings' },
      };
    },
  },
  {
    name: 'code_fix_status',
    module: 'system',
    description: 'Status/result of the latest AI code fix ("is the fix done?", "what did you change?").',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async (_a, ctx) => {
      await requireAdmin(ctx.userId);
      const [latest] = await listFixRuns(1);
      if (!latest) return { content: 'No code fixes have been run yet.' };
      if (latest.status === 'running') return { content: `Still working on it (started ${Math.round((Date.now() - new Date(latest.started_at).getTime()) / 60000)} min ago).` };
      return { content: `${fixResultSentence(latest)}${latest.cost_usd ? ` (Claude usage about $${Number(latest.cost_usd).toFixed(2)})` : ''}`, meta: { navigate: '/settings' } };
    },
  },
  {
    name: 'undo_code_fix',
    module: 'system',
    description: 'Undo the latest successful AI code fix — puts the previous code back (e.g. "undo that fix", "revert the change").',
    destructive: true,
    parameters: { type: 'object', properties: {} },
    summarize: async (_a, ctx) => {
      await requireAdmin(ctx.userId);
      const runs = await listFixRuns(10);
      const last = runs.find((r) => r.status === 'succeeded' && (r.files_changed || []).length);
      if (!last) throw new Error('There is no applied code fix to undo.');
      return `Undo the code fix "${(last.summary || '').split('\n')[0].slice(0, 100)}" — restore ${(last.files_changed || []).length} file(s)`;
    },
    handler: async (_a, ctx) => {
      await requireAdmin(ctx.userId);
      const runs = await listFixRuns(10);
      const last = runs.find((r) => r.status === 'succeeded' && (r.files_changed || []).length);
      if (!last) throw new Error('There is no applied code fix to undo.');
      const r = await undoCodeFix(last.id);
      return { content: `Undone — restored ${r.restored} file(s) to how they were before the fix.`, meta: { navigate: '/settings' } };
    },
  },
];
