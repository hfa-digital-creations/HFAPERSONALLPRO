// One-off migration helper for the Ollama -> Gemini embedding-provider
// cutover (Phase 44). Existing rows in ai_memory/knowledge_chunks were
// embedded with Ollama's nomic-embed-text and are numerically incompatible
// with gemini-embedding-001's vector space even though both happen to be
// 768-dimensional — cosine similarity against a mixed-provider table would
// silently return wrong results, not an error. Run manually, once, after
// GEMINI_API_KEY is configured:
//   node server/src/scripts/reembed.js
import { pool } from '../config/db.js';
import { geminiProvider } from '../ai-engine/providers/gemini.provider.js';

// Same pgvector text-literal format memory.service.js's toVectorLiteral()
// already uses for writes — kept identical rather than reusing that
// unexported helper across a service/script boundary.
function toVectorLiteral(embedding) {
  return `[${embedding.join(',')}]`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// The free-tier embed_content quota is 100 requests/minute — confirmed live
// (this script hit a 429 RESOURCE_EXHAUSTED partway through 176 real rows
// on the first run, no throttling). A fixed 700ms gap between calls stays
// under that, and a couple of retries honoring the API's own retryDelay
// hint handles the edge where a burst still tips over the limit.
const MIN_GAP_MS = 700;
const MAX_RETRIES = 3;

async function embedWithRetry(text) {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await geminiProvider.embed(text);
    } catch (err) {
      const retryDelaySeconds = Number(/"retryDelay":"(\d+)/.exec(err.message)?.[1]);
      const isRateLimit = err.status === 429 || /RESOURCE_EXHAUSTED/.test(err.message);
      if (!isRateLimit || attempt === MAX_RETRIES) throw err;
      const delayMs = (retryDelaySeconds || 30) * 1000 + 1000;
      console.log(`[reembed] rate-limited, waiting ${Math.round(delayMs / 1000)}s (attempt ${attempt + 1}/${MAX_RETRIES})`);
      await sleep(delayMs);
    }
  }
}

async function reembedTable(table) {
  const { rows } = await pool.query(`SELECT id, content FROM ${table} WHERE content IS NOT NULL`);
  console.log(`[reembed] ${table}: ${rows.length} rows`);
  let done = 0;
  for (const row of rows) {
    const embedding = await embedWithRetry(row.content);
    await pool.query(`UPDATE ${table} SET embedding = $1 WHERE id = $2`, [toVectorLiteral(embedding), row.id]);
    done += 1;
    if (done % 20 === 0) console.log(`[reembed] ${table}: ${done}/${rows.length}`);
    await sleep(MIN_GAP_MS);
  }
  console.log(`[reembed] ${table}: done (${done}/${rows.length})`);
}

async function main() {
  await reembedTable('ai_memory');
  await reembedTable('knowledge_chunks');
  await pool.end();
}

main().catch((err) => {
  console.error('[reembed] failed:', err);
  process.exit(1);
});
