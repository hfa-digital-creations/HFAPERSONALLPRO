import { getAiProvider } from './index.js';
import { runWithToolContext } from './toolContext.js';
import { tryHandleAction } from './actions.js';
import { getToolHandler, getToolDefinitionsForProvider } from './tools/index.js';

const MAX_ITERATIONS = 4;

// Presentation-only — a human label per tool for the live "thinking…"
// status pushed over the user's socket room while the orchestrator loop
// runs. Not every tool needs an entry; anything missing falls back to a
// generic label rather than requiring every future tool to register one.
const THINKING_LABELS = {
  create_project: 'Setting up the project…',
  create_task: 'Adding the task…',
  list_overdue_tasks: 'Checking overdue tasks…',
  summarize_project_progress: 'Checking project progress…',
  create_deal: 'Logging the deal…',
  list_pipeline_summary: 'Checking your sales pipeline…',
  convert_deal_to_proposal: 'Generating a proposal from the deal…',
  create_quotation: 'Drafting the quotation…',
  list_pending_invoices: 'Checking pending invoices…',
  convert_quotation_to_invoice: 'Converting the quotation to an invoice…',
  navigate_to: 'Opening the page…',
  search_records: 'Searching records…',
  get_meta_leads_summary: 'Checking your Meta Ads leads…',
  search_meta_leads: 'Searching Meta Ads leads…',
  get_meta_campaign_performance: 'Checking campaign performance…',
  get_meta_salesperson_performance: 'Checking salesperson performance…',
};

function emitThinking(io, userId, conversationId, toolName) {
  io?.to(`user:${userId}`).emit('ai:thinking', {
    conversationId,
    status: THINKING_LABELS[toolName] || 'Working on it…',
  });
}

/**
 * Drives one chat turn to completion: repeatedly calls the provider,
 * executes any non-destructive tool_calls it returns, and feeds results
 * back — until the model replies with plain content instead of another
 * tool call. A destructive tool_call halts the loop immediately (nothing
 * in that batch executes) and returns `pendingToolCall` for the caller to
 * persist and ask the user to confirm via a separate request instead.
 *
 * The `stub` provider has no tool-calling capability at all, so it keeps
 * using the old regex-based `tryHandleAction` fallback — this is the
 * reason actions.js/actionLogic.js still exist rather than being replaced
 * outright by the tool registry.
 */
export async function runOrchestrator({ userId, conversationId, systemPrompt, history, io, onToken }) {
  const provider = getAiProvider();

  if (provider.name !== 'gemini') {
    const lastUserMessage = [...history].reverse().find((m) => m.role === 'user');
    const actionResult = lastUserMessage ? await tryHandleAction(lastUserMessage.content, userId) : null;
    if (actionResult) {
      return { reply: actionResult.content, toolResults: actionResult.meta ? [{ tool: null, meta: actionResult.meta }] : [] };
    }
    const message = await provider.chat({ messages: [{ role: 'system', content: systemPrompt }, ...history] });
    return { reply: message.content || '', toolResults: [] };
  }

  const tools = getToolDefinitionsForProvider();
  const messages = [{ role: 'system', content: systemPrompt }, ...history];
  const toolResults = [];

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    // onToken only ever actually streams anything on the iteration that
    // turns out to be the final natural-language reply — tool_calls (if
    // any) arrive whole on the first line with no content, so this same
    // streaming call transparently covers both the silent tool-selection
    // path and the streamed final-reply path (confirmed via a live spike).
    const message = await provider.chatStream({ messages, tools }, onToken);

    if (!message.tool_calls || message.tool_calls.length === 0) {
      return { reply: message.content || '', toolResults };
    }

    // Destructive gate: the first destructive call found in this batch
    // pauses the whole turn before anything (destructive or not) executes.
    for (const call of message.tool_calls) {
      const tool = getToolHandler(call.function.name);
      if (tool?.destructive) {
        const toolArgs = call.function.arguments || {};
        const summary = await runWithToolContext(userId, () => tool.summarize(toolArgs, { userId }));
        return {
          pendingToolCall: { toolName: call.function.name, toolArgs, toolCallRaw: call, summary },
          toolResults,
        };
      }
    }

    messages.push(message);
    for (const call of message.tool_calls) {
      const tool = getToolHandler(call.function.name);
      const toolArgs = call.function.arguments || {};
      let resultPayload;
      try {
        if (!tool) throw new Error(`Unknown tool "${call.function.name}"`);
        emitThinking(io, userId, conversationId, call.function.name);
        const result = await runWithToolContext(userId, () => tool.handler(toolArgs, { userId }));
        resultPayload = { content: result.content };
        if (result.meta) toolResults.push({ tool: call.function.name, meta: result.meta });
      } catch (err) {
        resultPayload = { error: err.message };
      }
      messages.push({ role: 'tool', content: JSON.stringify(resultPayload) });
    }
  }

  throw new Error('AI tool-calling loop exceeded its iteration limit — a tool kept getting re-selected without resolving.');
}

/**
 * Runs after the user approves a previously-proposed destructive tool call.
 * Executes with the server-stored args (never anything from the client
 * request body — that's the actual security property of the confirm
 * token), then makes one more provider call so the final reply reads
 * naturally instead of echoing the tool's raw content.
 */
export async function executeConfirmedToolCall({ userId, systemPrompt, history, toolName, toolArgs, toolCallRaw, onToken }) {
  const tool = getToolHandler(toolName);
  if (!tool) throw new Error(`Unknown tool "${toolName}"`);

  const result = await runWithToolContext(userId, () => tool.handler(toolArgs, { userId }));

  const provider = getAiProvider();
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history,
    // toolCallRaw is the exact tool_call entry the model originally
    // returned (persisted verbatim in ai_pending_actions when the
    // destructive gate paused the turn) — reusing it, not reconstructing a
    // bare {function:{name,arguments}}, matters for Gemini specifically:
    // it carries a thoughtSignature the model requires to be echoed back
    // on any replayed function-call part (confirmed live — a
    // freshly-built tool_calls entry with no signature gets rejected).
    { role: 'assistant', content: '', tool_calls: [toolCallRaw || { function: { name: toolName, arguments: toolArgs } }] },
    { role: 'tool', content: JSON.stringify({ content: result.content }) },
  ];
  const message =
    provider.name === 'gemini' ? await provider.chatStream({ messages }, onToken) : await provider.chat({ messages });

  return {
    reply: message.content || result.content,
    toolResults: result.meta ? [{ tool: toolName, meta: result.meta }] : [],
  };
}
