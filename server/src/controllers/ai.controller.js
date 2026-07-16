import { z } from 'zod';
import { getAiProvider, CEO_AGENT_SYSTEM_PROMPT } from '../ai-engine/index.js';
import { tryHandleAction } from '../ai-engine/actions.js';
import { generateCeoDigest } from '../services/ceoMode.service.js';
import {
  createConversation,
  getConversation,
  listConversations,
  getRecentMessages,
  appendMessage,
  remember,
  recall,
  deleteConversation,
} from '../services/memory.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const chatSchema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  message: z.string().min(1),
  agent: z.string().optional(),
});

export const getConversations = asyncHandler(async (req, res) => {
  const conversations = await listConversations(req.user.id);
  res.json({ conversations });
});

export const getConversationHistory = asyncHandler(async (req, res) => {
  const conversation = await getConversation(req.user.id, req.params.id);
  if (!conversation) throw new ApiError(404, 'Conversation not found');
  const messages = await getRecentMessages(conversation.id, 100);
  res.json({ conversation, messages });
});

export const removeConversation = asyncHandler(async (req, res) => {
  const deleted = await deleteConversation(req.user.id, req.params.id);
  if (!deleted) throw new ApiError(404, 'Conversation not found');
  res.status(204).send();
});

export const chat = asyncHandler(async (req, res, next) => {
  const body = chatSchema.parse(req.body);

  let conversation = body.conversationId
    ? await getConversation(req.user.id, body.conversationId)
    : null;

  if (!conversation) {
    conversation = await createConversation(req.user.id, {
      title: body.message.slice(0, 60),
      agent: body.agent || 'ceo',
    });
  }

  await appendMessage(conversation.id, 'user', body.message);

  let reply;
  try {
    const actionResult = await tryHandleAction(body.message, req.user.id);
    if (actionResult) {
      reply = { role: 'assistant', content: actionResult.content };
    } else {
      const history = await getRecentMessages(conversation.id, 20);
      const provider = getAiProvider();
      reply = await provider.chat({
        messages: [
          { role: 'system', content: CEO_AGENT_SYSTEM_PROMPT },
          ...history.map((m) => ({ role: m.role, content: m.content })),
        ],
      });
    }
  } catch (err) {
    return next(new ApiError(502, `AI engine failed: ${err.message}`));
  }

  await appendMessage(conversation.id, 'assistant', reply.content);

  // Best-effort long-term memory write; never block the chat response on it.
  remember(req.user.id, conversation.id, `User asked: ${body.message}\nAssistant replied: ${reply.content}`).catch(
    (err) => console.error('[memory] failed to store embedding:', err.message)
  );

  res.json({ conversationId: conversation.id, reply: reply.content });
});

export const searchMemory = asyncHandler(async (req, res) => {
  const q = z.string().min(1).parse(req.query.q);
  const results = await recall(req.user.id, q);
  res.json({ results });
});

export const ceoDigest = asyncHandler(async (req, res, next) => {
  try {
    const result = await generateCeoDigest();
    res.json(result);
  } catch (err) {
    next(new ApiError(502, `Failed to generate CEO digest: ${err.message}`));
  }
});
