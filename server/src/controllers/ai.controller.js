import { z } from 'zod';
import { CEO_AGENT_SYSTEM_PROMPT, buildSystemPrompt } from '../ai-engine/index.js';
import { runOrchestrator, executeConfirmedToolCall } from '../ai-engine/orchestrator.js';
import { createStreamingSpeaker } from '../ai-engine/streamingSpeaker.js';
import { generateCeoDigest } from '../services/ceoMode.service.js';
import { searchKnowledge } from '../services/knowledge.service.js';
import { getIo } from '../sockets/index.js';
import {
  createConversation,
  getConversation,
  listConversations,
  getRecentMessages,
  appendMessage,
  remember,
  recall,
  deleteConversation,
  createPendingAction,
  getPendingAction,
  resolvePendingAction,
} from '../services/memory.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const RAG_SIMILARITY_THRESHOLD = 0.5;
const RAG_MAX_RESULTS = 3;
const RAG_MAX_CHARS = 1500;

// A remembered turn whose "User asked:" half is essentially the current
// message again is never useful new information — just noise from the user
// (or a test) repeating the same question, which would otherwise crowd out
// a genuinely relevant knowledge_chunks/ai_memory result in the top-N cut.
function isSelfEcho(memoryContent, message) {
  const match = /^User asked: ([\s\S]*?)\nAssistant replied:/.exec(memoryContent);
  return !!match && match[1].trim().toLowerCase() === message.trim().toLowerCase();
}

/**
 * Deterministic pre-step, not an LLM-callable tool — at this app's scale it
 * should always run rather than risk the model skipping a lookup it "feels"
 * confident without. Merges the two independent pgvector stores (ai_memory:
 * past conversation recall; knowledge_chunks: proposals/invoices/content/
 * research) that both already had working search functions but were never
 * actually read back into a live chat turn before this phase.
 */
async function buildRagContextBlock(userId, message) {
  const [memoryResults, knowledgeResults] = await Promise.all([
    recall(userId, message, 5).catch(() => []),
    searchKnowledge(message, 5).catch(() => []),
  ]);

  const relevant = [
    ...memoryResults.filter((r) => !isSelfEcho(r.content, message)).map((r) => ({ content: r.content, similarity: r.similarity })),
    ...knowledgeResults.map((r) => ({ content: `${r.title}: ${r.content}`, similarity: r.similarity })),
  ]
    .filter((r) => r.similarity > RAG_SIMILARITY_THRESHOLD)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, RAG_MAX_RESULTS);

  if (relevant.length === 0) return '';

  const lines = relevant.map((r) => `- ${r.content}`).join('\n');
  return `\n\nRelevant context from past conversations and company records — answer directly from this if it has what's needed, don't say you'll go check it:\n${lines}`.slice(
    0,
    RAG_MAX_CHARS
  );
}

const contextEntitySchema = z.object({
  type: z.string(),
  id: z.string(),
  label: z.string().optional(),
});

const chatSchema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  message: z.string().min(1),
  agent: z.string().optional(),
  // Mirrors the client's speakReplies toggle — the server never spawns a
  // Piper synthesis nobody will hear. Text streaming (`ai:token`) happens
  // regardless of this flag; only `ai:audio-chunk` emission depends on it.
  speak: z.boolean().optional().default(false),
  context: z
    .object({
      route: z.string().optional(),
      routeLabel: z.string().optional(),
      entity: contextEntitySchema.nullable().optional(),
    })
    .optional(),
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

  const speaker = createStreamingSpeaker({
    io: getIo(),
    userId: req.user.id,
    conversationId: conversation.id,
    speak: body.speak,
  });

  let result;
  try {
    const [history, ragContext] = await Promise.all([
      getRecentMessages(conversation.id, 20),
      buildRagContextBlock(req.user.id, body.message),
    ]);
    result = await runOrchestrator({
      userId: req.user.id,
      conversationId: conversation.id,
      systemPrompt: buildSystemPrompt(body.context) + ragContext,
      history: history.map((m) => ({ role: m.role, content: m.content })),
      io: getIo(),
      onToken: speaker.onToken,
    });
    await speaker.flush();
  } catch (err) {
    return next(new ApiError(502, `AI engine failed: ${err.message}`));
  }

  // A destructive tool call was proposed but not executed — park it and
  // ask the client to confirm instead of writing an assistant reply yet.
  if (result.pendingToolCall) {
    const pending = await createPendingAction({
      conversationId: conversation.id,
      userId: req.user.id,
      toolName: result.pendingToolCall.toolName,
      toolArgs: result.pendingToolCall.toolArgs,
      toolCallRaw: result.pendingToolCall.toolCallRaw,
      summary: result.pendingToolCall.summary,
    });
    return res.json({
      conversationId: conversation.id,
      status: 'pending_confirmation',
      confirmationId: pending.id,
      summary: pending.summary,
    });
  }

  await appendMessage(conversation.id, 'assistant', result.reply);

  // Best-effort long-term memory write; never block the chat response on it.
  remember(req.user.id, conversation.id, `User asked: ${body.message}\nAssistant replied: ${result.reply}`).catch(
    (err) => console.error('[memory] failed to store embedding:', err.message)
  );

  res.json({ conversationId: conversation.id, reply: result.reply, toolResults: result.toolResults });
});

const confirmSchema = z.object({
  conversationId: z.string().uuid(),
  confirmationId: z.string().uuid(),
  approved: z.boolean(),
  speak: z.boolean().optional().default(false),
});

export const confirmToolCall = asyncHandler(async (req, res, next) => {
  const body = confirmSchema.parse(req.body);

  const pending = await getPendingAction(req.user.id, body.confirmationId);
  if (!pending || pending.status !== 'pending') {
    throw new ApiError(410, 'This confirmation has expired or was already resolved.');
  }
  if (pending.conversation_id !== body.conversationId) {
    throw new ApiError(400, 'Confirmation does not belong to this conversation.');
  }

  if (!body.approved) {
    await resolvePendingAction(pending.id, 'declined');
    const reply = 'Okay, cancelled — nothing was changed.';
    await appendMessage(pending.conversation_id, 'assistant', reply);
    return res.json({ conversationId: pending.conversation_id, reply, toolResults: [] });
  }

  await resolvePendingAction(pending.id, 'approved');

  const speaker = createStreamingSpeaker({
    io: getIo(),
    userId: req.user.id,
    conversationId: pending.conversation_id,
    speak: body.speak,
  });

  let result;
  try {
    const history = await getRecentMessages(pending.conversation_id, 20);
    result = await executeConfirmedToolCall({
      userId: req.user.id,
      systemPrompt: CEO_AGENT_SYSTEM_PROMPT,
      history: history.map((m) => ({ role: m.role, content: m.content })),
      toolName: pending.tool_name,
      toolArgs: pending.tool_args,
      onToken: speaker.onToken,
    });
    await speaker.flush();
  } catch (err) {
    return next(new ApiError(502, `AI engine failed: ${err.message}`));
  }

  await appendMessage(pending.conversation_id, 'assistant', result.reply);

  res.json({ conversationId: pending.conversation_id, reply: result.reply, toolResults: result.toolResults });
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
