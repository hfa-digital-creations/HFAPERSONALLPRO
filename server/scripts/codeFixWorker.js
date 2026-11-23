/**
 * AI code-fix worker — runs ONE fix as its own detached process:
 *
 *   node server/scripts/codeFixWorker.js <runId>
 *
 * Started by services/codeFix.service.js. It lives outside the server
 * process on purpose: when Claude edits a server file, `node --watch`
 * restarts the server, and an in-process job would die with it.
 *
 * Steps: snapshot the source trees → run Claude Code headless with a
 * narrow tool allow-list → diff the trees to find exactly what changed →
 * verify (node --check / tsc) → keep, or roll everything back on failure.
 * Results go to the code_fix_runs row; the server announces them.
 */
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { query } from '../src/config/db.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TREES = ['server/src', 'client/src'];
const TEXT = /\.(js|mjs|cjs|ts|tsx|jsx|json|css|sql|md|html)$/i;
const TIMEOUT_MS = 15 * 60 * 1000;

const runId = process.argv[2];
let logText = '';
const log = (...a) => {
  const line = `[${new Date().toISOString().slice(11, 19)}] ${a.join(' ')}`;
  logText += line + '\n';
  console.log(line);
};

function claudePath() {
  const candidates = [process.env.CLAUDE_CLI_PATH, path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || 'claude';
}

async function walk(dir, out = []) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!['node_modules', 'dist', '.git'].includes(entry.name)) await walk(p, out);
    } else if (TEXT.test(entry.name)) out.push(p);
  }
  return out;
}

const hash = (buf) => crypto.createHash('sha1').update(buf).digest('hex');

/** Copies every source file into the backup dir; returns { relPath: sha1 }. */
async function snapshot(backupDir) {
  const manifest = {};
  for (const tree of TREES) {
    for (const file of await walk(path.join(REPO, tree))) {
      const rel = path.relative(REPO, file).replace(/\\/g, '/');
      const buf = await fs.readFile(file);
      manifest[rel] = hash(buf);
      const dest = path.join(backupDir, rel);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, buf);
    }
  }
  return manifest;
}

async function changedSince(manifest) {
  const now = {};
  for (const tree of TREES) for (const file of await walk(path.join(REPO, tree))) now[path.relative(REPO, file).replace(/\\/g, '/')] = hash(await fs.readFile(file));
  const changed = [];
  for (const [rel, h] of Object.entries(now)) {
    if (!manifest[rel]) changed.push({ path: rel, change: 'added' });
    else if (manifest[rel] !== h) changed.push({ path: rel, change: 'modified' });
  }
  for (const rel of Object.keys(manifest)) if (!now[rel]) changed.push({ path: rel, change: 'deleted' });
  return changed;
}

export async function restore(backupDir, changed) {
  for (const c of changed) {
    const target = path.join(REPO, c.path);
    if (c.change === 'added') await fs.rm(target, { force: true });
    else {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(path.join(backupDir, c.path), target);
    }
  }
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd: REPO, timeout: 5 * 60 * 1000, windowsHide: true, maxBuffer: 20 * 1024 * 1024, shell: process.platform === 'win32' && cmd === 'npx', ...opts }, (err, stdout, stderr) =>
      resolve({ ok: !err, output: `${stdout || ''}${stderr || ''}`.slice(-4000) })
    );
  });
}

async function verify(changed) {
  const checks = [];
  for (const c of changed.filter((x) => x.change !== 'deleted' && /^server\/.*\.(js|mjs)$/.test(x.path))) {
    const r = await run(process.execPath, ['--check', c.path]);
    checks.push({ check: `node --check ${c.path}`, ok: r.ok, output: r.ok ? '' : r.output });
  }
  if (changed.some((x) => x.path.startsWith('client/src/') && /\.(ts|tsx)$/.test(x.path))) {
    const r = await run('npx', ['tsc', '--noEmit', '-p', 'client']);
    checks.push({ check: 'TypeScript check (client)', ok: r.ok, output: r.ok ? '' : r.output });
  }
  return checks;
}

function buildPrompt(run, error) {
  const problem = error
    ? `ERROR (seen ${error.count} time(s), source: ${error.source}):
${error.message}
Where: ${JSON.stringify(error.context)}
Stack trace:
${error.stack || '(none)'}`
    : `PROBLEM REPORTED BY THE OWNER:\n${run.instruction}`;
  return `You are fixing a bug in this repository (HFA OS: Express + Postgres server in server/, React + Vite + TypeScript client in client/).

${problem}

Do this:
1. Find the ROOT CAUSE by reading the relevant code (use Grep/Glob/Read). Don't guess.
2. Make the smallest correct fix, in the existing code style. Fix the cause, not just the symptom.
3. Verify: run \`node --check <file>\` on every server .js file you changed, and \`npx tsc --noEmit -p client\` if you changed client TypeScript.

Hard rules:
- Only edit files under server/src or client/src. Never touch .env files, package.json/lock files, or database migration files that already exist.
- Never delete files. Never run git, npm install, database commands or anything that deletes data.
- If you can't find a safe fix, change nothing and explain why.

When you're done, reply with ONLY a short plain-language summary for the business owner (2-4 sentences: what was wrong, what you changed, any risk), then a line "Files: <comma-separated paths>". No markdown headings. Money in this business is Indian Rupees — write ₹, never $.`;
}

async function main() {
  if (!runId) throw new Error('usage: codeFixWorker.js <runId>');
  const { rows } = await query('SELECT * FROM code_fix_runs WHERE id = $1', [runId]);
  const fixRun = rows[0];
  if (!fixRun) throw new Error('run not found');
  const error = fixRun.error_id ? (await query('SELECT * FROM app_errors WHERE id = $1', [fixRun.error_id])).rows[0] : null;

  const backupDir = path.join(REPO, '.code-fix-backups', runId);
  log('snapshotting source trees →', backupDir);
  const manifest = await snapshot(backupDir);
  await query('UPDATE code_fix_runs SET backup_dir = $2, log = $3 WHERE id = $1', [runId, backupDir, logText]);

  log('running Claude Code…');
  const env = { ...process.env };
  // A nested headless run must not think it's inside another Claude Code session.
  for (const k of Object.keys(env)) if (k.startsWith('CLAUDE_CODE_') || k === 'CLAUDECODE') delete env[k];
  const args = [
    '-p',
    buildPrompt(fixRun, error),
    '--output-format',
    'json',
    '--permission-mode',
    'acceptEdits',
    '--allowedTools',
    'Read,Edit,Write,Glob,Grep,Bash(node --check:*),Bash(npx tsc:*)',
    '--disallowedTools',
    'Bash(git:*),Bash(rm:*),Bash(del:*),Bash(npm:*),WebFetch,WebSearch',
    '--max-turns',
    '60',
  ];
  const result = await new Promise((resolve) => {
    const child = spawn(claudePath(), args, { cwd: REPO, env, windowsHide: true });
    let out = '';
    let err = '';
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out, err });
    });
    child.on('error', (e) => resolve({ code: -1, out, err: e.message }));
  });

  let parsed = null;
  try {
    parsed = JSON.parse(result.out.trim().split('\n').filter(Boolean).at(-1));
  } catch {
    /* non-JSON output */
  }
  const summary = String(parsed?.result || result.err || 'Claude did not return a summary.').trim();
  log('claude finished, exit', result.code, parsed?.is_error ? '(error)' : '');

  const changed = await changedSince(manifest);
  log('files changed:', changed.map((c) => `${c.change} ${c.path}`).join(', ') || 'none');

  const deleted = changed.filter((c) => c.change === 'deleted');
  const checks = changed.length ? await verify(changed) : [];
  const failedChecks = checks.filter((c) => !c.ok);

  let status = 'succeeded';
  let finalSummary = summary;
  if (result.code !== 0 || parsed?.is_error) {
    status = 'failed';
    finalSummary = `Claude couldn't complete the fix: ${summary.slice(0, 500)}`;
  }
  if (deleted.length || failedChecks.length) {
    status = 'failed';
    finalSummary = `${summary}\n\nThe change was rolled back automatically because ${deleted.length ? 'a file was deleted' : `a check failed (${failedChecks.map((c) => c.check).join(', ')})`}.`;
  }
  if (status === 'failed' && changed.length) {
    await restore(backupDir, changed);
    log('rolled back', changed.length, 'file(s)');
  }
  if (status === 'succeeded' && !changed.length) finalSummary = summary || 'No code change was needed or safe.';

  await query(
    `UPDATE code_fix_runs SET status = $2, summary = $3, files_changed = $4, checks = $5, cost_usd = $6, log = $7, finished_at = now() WHERE id = $1`,
    [runId, status, finalSummary.slice(0, 8000), JSON.stringify(status === 'failed' ? [] : changed), JSON.stringify(checks), parsed?.total_cost_usd ?? null, logText.slice(-20000)]
  );
  if (error) await query('UPDATE app_errors SET status = $2 WHERE id = $1', [error.id, status === 'succeeded' && changed.length ? 'fixed' : 'open']);
  log('done:', status);
}

main()
  .catch(async (err) => {
    log('worker failed:', err.message);
    await query(`UPDATE code_fix_runs SET status = 'failed', summary = $2, log = $3, finished_at = now() WHERE id = $1`, [runId, `The fix could not run: ${err.message}`, logText]).catch(() => {});
    await query(`UPDATE app_errors SET status = 'open' WHERE id = (SELECT error_id FROM code_fix_runs WHERE id = $1) AND status = 'fixing'`, [runId]).catch(() => {});
  })
  .finally(() => setTimeout(() => process.exit(0), 200));
