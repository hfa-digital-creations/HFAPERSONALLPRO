import { query } from '../config/db.js';

/**
 * Durable facts a user tells the AI assistant about themselves — their
 * preferred name, language, role, family, working preferences. Saved by
 * the assistant's remember_about_user tool, injected into every chat and
 * voice session, and kept until the user changes or removes them.
 */

const MAX_FACTS = 60;

export function normalizeKey(key) {
  return String(key || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export async function listFacts(userId) {
  const { rows } = await query(
    'SELECT fact_key, fact_value, updated_at FROM user_memory_facts WHERE user_id = $1 ORDER BY updated_at DESC LIMIT $2',
    [userId, MAX_FACTS]
  );
  return rows;
}

export async function setFact(userId, key, value) {
  const k = normalizeKey(key);
  if (!k) throw new Error('A fact needs a key.');
  const v = String(value || '').trim().slice(0, 1000);
  if (!v) throw new Error('A fact needs a value.');
  const { rows } = await query(
    `INSERT INTO user_memory_facts (user_id, fact_key, fact_value) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, fact_key) DO UPDATE SET fact_value = EXCLUDED.fact_value, updated_at = now()
     RETURNING fact_key, fact_value`,
    [userId, k, v]
  );
  return rows[0];
}

export async function deleteFact(userId, key) {
  const { rowCount } = await query('DELETE FROM user_memory_facts WHERE user_id = $1 AND fact_key = $2', [userId, normalizeKey(key)]);
  return rowCount > 0;
}

/** The name the assistant should call this user: their stated preference, else their account's first name. */
export async function getPreferredName(userId, fallbackFullName) {
  const { rows } = await query(
    `SELECT fact_value FROM user_memory_facts WHERE user_id = $1 AND fact_key IN ('preferred_name', 'name') ORDER BY (fact_key = 'preferred_name') DESC LIMIT 1`,
    [userId]
  );
  return rows[0]?.fact_value || (fallbackFullName ? String(fallbackFullName).split(' ')[0] : null);
}

/** Block appended to the assistant's system prompt. */
export async function buildMemoryPromptBlock(userId) {
  const facts = await listFacts(userId);
  const lines = facts.map((f) => `- ${f.fact_key.replace(/_/g, ' ')}: ${f.fact_value}`);
  return `

WHAT YOU REMEMBER ABOUT THIS USER (they told you this earlier — it is current until they change it, and it overrides their account profile):
${lines.length ? lines.join('\n') : '- nothing yet'}
MEMORY RULES:
- When the user tells you a lasting fact or preference about themselves (their name or what to call them, language, role, family, business, likes/dislikes, how they want you to work), call remember_about_user right away — even mid-conversation — and use it from then on. "Call me X" / "my name is X, not Y" → key "preferred_name".
- If they correct or change something, call remember_about_user again with the same key. If they ask you to forget it, call forget_about_user.
- Always address the user by their preferred_name if one is saved.
- Don't save one-off requests, passwords, OTPs or card/bank details.`;
}
