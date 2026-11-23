import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { notifyUser } from './notification.service.js';

/**
 * AI code-fix: an admin approves (by voice "proceed", chat, or Settings →
 * System health), Claude Code fixes the code in a detached worker
 * (scripts/codeFixWorker.js), and the result is announced back — by voice
 * if they're in a voice session, plus a notification.
 *
 * Development only: a running production server must never rewrite its
 * own code. Turn off with AI_CODE_FIX_ENABLED=false.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const WORKER = path.resolve(HERE, '../../scripts/codeFixWorker.js');

function claudePath() {
  const c = [process.env.CLAUDE_CLI_PATH, path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')].filter(Boolean);
  return c.find((p) => existsSync(p)) || null;
}

export function codeFixAvailability() {
  if (env.nodeEnv === 'production') return { available: false, reason: 'AI code fixes are turned off on production servers.' };
  if (process.env.AI_CODE_FIX_ENABLED === 'false') return { available: false, reason: 'Turned off (AI_CODE_FIX_ENABLED=false).' };
  if (!claudePath()) return { available: false, reason: 'Claude Code CLI not found — install it or set CLAUDE_CLI_PATH.' };
  return { available: true };
}

export async function listFixRuns(limit = 20) {
  const { rows } = await query(
    `SELECT r.id, r.error_id, r.instruction, r.status, r.summary, r.files_changed, r.checks, r.cost_usd, r.started_at, r.finished_at,
            e.message AS error_message, u.name AS requested_by_name
     FROM code_fix_runs r LEFT JOIN app_errors e ON e.id = r.error_id LEFT JOIN users u ON u.id = r.requested_by
     ORDER BY r.started_at DESC LIMIT $1`,
    [limit]
  );
  return rows;
}

export async function runningFix() {
  const { rows } = await query(`SELECT * FROM code_fix_runs WHERE status = 'running' AND started_at > now() - interval '30 minutes' LIMIT 1`);
  return rows[0] || null;
}

export async function startCodeFix({ errorId = null, instruction = null, userId }) {
  const avail = codeFixAvailability();
  if (!avail.available) throw Object.assign(new Error(avail.reason), { status: 409 });
  if (await runningFix()) throw Object.assign(new Error('A code fix is already running — wait for it to finish.'), { status: 409 });
  if (!errorId && !instruction) throw Object.assign(new Error('Say which error to fix, or describe the problem.'), { status: 400 });

  const { rows } = await query(`INSERT INTO code_fix_runs (error_id, requested_by, instruction) VALUES ($1, $2, $3) RETURNING *`, [errorId, userId, instruction]);
  const run = rows[0];
  if (errorId) await query(`UPDATE app_errors SET status = 'fixing' WHERE id = $1`, [errorId]);

  // Detached: survives the server restarting when Claude edits server files.
  const child = spawn(process.execPath, [WORKER, run.id], { cwd: REPO, detached: true, stdio: 'ignore', windowsHide: true, env: process.env });
  child.unref();
  return run;
}

export async function undoCodeFix(runId) {
  const { rows } = await query('SELECT * FROM code_fix_runs WHERE id = $1', [runId]);
  const run = rows[0];
  if (!run) throw Object.assign(new Error('Fix not found'), { status: 404 });
  if (run.status !== 'succeeded') throw Object.assign(new Error('Only a successful fix can be undone.'), { status: 409 });
  if (!run.backup_dir || !existsSync(run.backup_dir)) throw Object.assign(new Error('The backup for this fix is gone, so it cannot be undone automatically.'), { status: 410 });
  for (const c of run.files_changed || []) {
    const target = path.join(REPO, c.path);
    if (c.change === 'added') await fs.rm(target, { force: true });
    else {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(path.join(run.backup_dir, c.path), target);
    }
  }
  await query(`UPDATE code_fix_runs SET status = 'reverted' WHERE id = $1`, [runId]);
  if (run.error_id) await query(`UPDATE app_errors SET status = 'open' WHERE id = $1`, [run.error_id]);
  return { restored: (run.files_changed || []).length };
}

export function fixResultSentence(run) {
  const files = (run.files_changed || []).map((f) => f.path.split('/').pop());
  if (run.status === 'succeeded' && files.length) return `The code fix is done. ${run.summary?.split('\nFiles:')[0] || ''} Changed: ${files.join(', ')}.`;
  if (run.status === 'succeeded') return `Claude looked into it and made no change: ${run.summary || ''}`;
  return `The code fix didn't go through: ${run.summary || 'unknown error'}`;
}

/**
 * Announces finished fixes to whoever asked: notification + socket event,
 * and spoken by the voice assistant if they're in a voice session. Runs on
 * a timer so a fix that restarted the server is still announced after it.
 */
export function startFixAnnouncer() {
  const tick = async () => {
    const { rows } = await query(
      `UPDATE code_fix_runs SET announced = true WHERE status <> 'running' AND announced = false AND finished_at IS NOT NULL RETURNING *`
    ).catch(() => ({ rows: [] }));
    for (const run of rows) {
      const sentence = fixResultSentence(run);
      if (run.requested_by) {
        notifyUser(run.requested_by, { title: run.status === 'succeeded' ? 'AI code fix finished' : 'AI code fix failed', body: sentence.slice(0, 300), link: '/settings' }).catch(() => {});
        const { getIo, speakToUser } = await import('../sockets/index.js');
        getIo()?.to(`user:${run.requested_by}`).emit('code-fix:done', { runId: run.id, status: run.status, message: sentence });
        speakToUser(run.requested_by, sentence);
      }
    }
  };
  setTimeout(tick, 5000);
  setInterval(tick, 10000);
}
