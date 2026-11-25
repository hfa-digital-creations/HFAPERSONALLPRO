import { pool } from '../config/db.js';
import { redis } from '../config/redis.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../utils/asyncHandler.js';

async function checkPostgres() {
  const start = Date.now();
  try {
    await pool.query('SELECT 1');
    return { name: 'PostgreSQL', healthy: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { name: 'PostgreSQL', healthy: false, error: err.message };
  }
}

async function checkRedis() {
  if (process.env.REDIS_DISABLED === 'true') return { name: 'Redis', healthy: null, note: 'Disabled on this deployment' };
  const start = Date.now();
  try {
    await redis.ping();
    return { name: 'Redis', healthy: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { name: 'Redis', healthy: false, error: err.message };
  }
}

// Config-presence check, not a live connectivity probe — unlike Ollama
// (local, free, so a real /api/version call every 15s was cheap), Gemini is
// a metered remote API and this page polls every 15s (WebsitePage.tsx); a
// real generateContent call on that cadence would burn quota just to
// render a status dot. Reporting `healthy: null` + a note when unconfigured
// mirrors the existing "provider not selected" pattern below rather than
// fabricating a true/false connectivity result from nothing.
function checkGemini() {
  if (env.aiEngine.provider !== 'gemini') {
    return { name: 'Gemini', healthy: null, note: `AI_ENGINE_PROVIDER is "${env.aiEngine.provider}", not checked` };
  }
  if (!env.aiEngine.geminiApiKey) {
    return { name: 'Gemini', healthy: false, error: 'GEMINI_API_KEY is not set' };
  }
  return { name: 'Gemini', healthy: null, note: 'API key configured (live connectivity not polled)' };
}

// This reports the real state of the services this app actually depends on
// (DB/Redis connectivity, Gemini configuration, this process's own
// uptime/memory). It does NOT report VPS-level CPU/RAM/SSL/Nginx stats from
// the original spec's "Website Manager" — this app isn't deployed anywhere
// with that kind of access yet, and faking those numbers would be worse
// than not showing them.
export const health = asyncHandler(async (req, res) => {
  const [postgres, redisCheck] = await Promise.all([checkPostgres(), checkRedis()]);
  const gemini = checkGemini();

  res.json({
    services: [postgres, redisCheck, gemini],
    process: {
      uptimeSeconds: Math.round(process.uptime()),
      memoryUsedMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      nodeVersion: process.version,
    },
    timestamp: new Date().toISOString(),
  });
});
