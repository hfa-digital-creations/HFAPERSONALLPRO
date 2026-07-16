import { z } from 'zod';
import { query } from '../config/db.js';
import { getIo } from '../sockets/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const listChatMessages = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT m.*, u.name AS author_name FROM project_chat_messages m
     LEFT JOIN users u ON u.id = m.author_id
     WHERE m.project_id = $1
     ORDER BY m.created_at ASC
     LIMIT 200`,
    [req.params.projectId]
  );
  res.json({ messages: rows });
});

const messageSchema = z.object({ body: z.string().min(1).max(4000) });

export const sendChatMessage = asyncHandler(async (req, res) => {
  const { body } = messageSchema.parse(req.body);

  const { rows } = await query(
    `INSERT INTO project_chat_messages (project_id, author_id, body) VALUES ($1, $2, $3) RETURNING *`,
    [req.params.projectId, req.user.id, body]
  );
  const { rows: withAuthor } = await query(
    `SELECT m.*, u.name AS author_name FROM project_chat_messages m LEFT JOIN users u ON u.id = m.author_id WHERE m.id = $1`,
    [rows[0].id]
  );
  const message = withAuthor[0];

  // Broadcast to everyone currently viewing this project's chat, including
  // the sender's own socket (it's a member of its own project room) — the
  // client relies solely on this event to render sent messages rather
  // than also appending from the REST response, so there's exactly one
  // source of truth for "what's in the chat" instead of two paths that
  // could drift out of sync.
  getIo()?.to(`project:${req.params.projectId}`).emit('project:chat:message', message);

  res.status(201).json({ message });
});

export const deleteChatMessage = asyncHandler(async (req, res) => {
  const { rows } = await query('DELETE FROM project_chat_messages WHERE id = $1 RETURNING project_id', [
    req.params.messageId,
  ]);
  const deleted = rows[0];
  if (!deleted) throw new ApiError(404, 'Message not found');

  getIo()?.to(`project:${deleted.project_id}`).emit('project:chat:delete', { id: req.params.messageId });

  res.status(204).send();
});
