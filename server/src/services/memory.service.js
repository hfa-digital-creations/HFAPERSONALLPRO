import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';

function toVectorLiteral(embedding) {
  return `[${embedding.join(',')}]`;
}

export async function createConversation(userId, { title = 'New conversation', agent = 'ceo' } = {}) {
  const { rows } = await query(
    `INSERT INTO conversations (user_id, title, agent) VALUES ($1, $2, $3) RETURNING *`,
    [userId, title, agent]
  );
  return rows[0];
}

export async function getConversation(userId, conversationId) {
  const { rows } = await query(
    `SELECT * FROM conversations WHERE id = $1 AND user_id = $2`,
    [conversationId, userId]
  );
  return rows[0] || null;
}

export async function listConversations(userId) {
  const { rows } = await query(
    `SELECT * FROM conversations WHERE user_id = $1 ORDER BY updated_at DESC`,
    [userId]
  );
  return rows;
}

export async function deleteConversation(userId, conversationId) {
  // messages.conversation_id cascades (003_ai_memory.sql); ai_memory.
  // conversation_id SET NULLs rather than cascading, so long-term recall
  // built from this conversation survives deleting its visible thread.
  const { rowCount } = await query('DELETE FROM conversations WHERE id = $1 AND user_id = $2', [
    conversationId,
    userId,
  ]);
  return rowCount > 0;
}

export async function getRecentMessages(conversationId, limit = 20) {
  const { rows } = await query(
    `SELECT role, content, created_at FROM messages
     WHERE conversation_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [conversationId, limit]
  );
  return rows.reverse();
}

export async function appendMessage(conversationId, role, content) {
  const { rows } = await query(
    `INSERT INTO messages (conversation_id, role, content) VALUES ($1, $2, $3) RETURNING *`,
    [conversationId, role, content]
  );
  await query(`UPDATE conversations SET updated_at = now() WHERE id = $1`, [conversationId]);
  return rows[0];
}

/**
 * Writes a long-term memory entry with its embedding so it becomes
 * searchable later via semantic (cosine similarity) search.
 */
export async function remember(userId, conversationId, content, metadata = {}) {
  const provider = getAiProvider();
  const embedding = await provider.embed(content);

  await query(
    `INSERT INTO ai_memory (user_id, conversation_id, content, embedding, metadata)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, conversationId, content, toVectorLiteral(embedding), metadata]
  );
}

export async function recall(userId, questionText, limit = 5) {
  const provider = getAiProvider();
  const embedding = await provider.embed(questionText);

  const { rows } = await query(
    `SELECT id, content, metadata, created_at, 1 - (embedding <=> $2) AS similarity
     FROM ai_memory
     WHERE user_id = $1
     ORDER BY embedding <=> $2
     LIMIT $3`,
    [userId, toVectorLiteral(embedding), limit]
  );
  return rows;
}
