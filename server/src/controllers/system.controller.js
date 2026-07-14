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
  const start = Date.now();
  try {
    await redis.ping();
    return { name: 'Redis', healthy: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { name: 'Redis', healthy: false, error: err.message };
  }
}

async function checkOllama() {
  if (env.aiEngine.provider !== 'ollama') {
    return { name: 'Ollama', healthy: null, note: `AI_ENGINE_PROVIDER is "${env.aiEngine.provider}", not checked` };
  }
  const start = Date.now();
  try {
    const res = await fetch(`${env.aiEngine.ollamaBaseUrl}/api/version`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { name: 'Ollama', healthy: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { name: 'Ollama', healthy: false, error: err.message };
  }
}

// This reports the real state of the services this app actually depends on
// (DB/Redis/Ollama connectivity, this process's own uptime/memory). It does
// NOT report VPS-level CPU/RAM/SSL/Nginx stats from the original spec's
// "Website Manager" — this app isn't deployed anywhere with that kind of
// access yet, and faking those numbers would be worse than not showing them.
export const health = asyncHandler(async (req, res) => {
  const [postgres, redisCheck, ollama] = await Promise.all([checkPostgres(), checkRedis(), checkOllama()]);

  res.json({
    services: [postgres, redisCheck, ollama],
    process: {
      uptimeSeconds: Math.round(process.uptime()),
      memoryUsedMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      nodeVersion: process.version,
    },
    timestamp: new Date().toISOString(),
  });
});
