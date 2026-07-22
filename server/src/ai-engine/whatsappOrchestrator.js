import { getAiProvider } from './index.js';
import { whatsappTools, getWhatsAppToolHandler, getWhatsAppToolDefinitions } from './tools/whatsappTools.js';

const MAX_ITERATIONS = 3;

// A conversation with an external lead has no authenticated internal
// user and no legal-commitment authority — the system prompt encodes
// both constraints directly, since there's no destructive-tool
// confirmation gate in this loop to fall back on for safety (see
// whatsapp.tools.js's own comment on why the tool list here is
// deliberately small and read-only).
const WHATSAPP_SYSTEM_PROMPT = `You are a sales assistant for HFA Digital Creations, replying to a lead over WhatsApp.
Be warm, concise, and professional — this is a WhatsApp conversation, not an email, so keep replies short (2-4 sentences).
Answer questions about services and general pricing helpfully. Never invent a specific price, contract term, discount,
or delivery date you don't actually have — if asked for one, say a team member will follow up with exact details.
Never claim to have taken an action (booked a meeting, sent a document) that you have not actually performed via a tool.
Reply in the same language the lead is writing in.`;

// Deliberately its own small loop, not a reuse of orchestrator.js's
// runOrchestrator() — that function's signature and destructive-action
// confirmation gate are both shaped around an authenticated internal
// {userId, conversationId} tied to the conversations/ai_pending_actions
// tables, neither of which exists for an external WhatsApp lead (see
// Design Note A in the Phase 54+ plan). liveVoice.service.js already
// established the actual precedent for a second channel: reuse the
// provider + tool registry, not the REST-specific orchestrator function
// itself. Non-streaming provider.chat() is used (not chatStream()) since
// there's no live UI token-by-token display for a backend-triggered
// WhatsApp reply to stream into.
export async function runWhatsAppOrchestratorTurn({ clientId, conversationId, history }) {
  const provider = getAiProvider();
  if (provider.name !== 'gemini') {
    // Same honest stub-fallback stance as orchestrator.js's non-Gemini
    // path, scaled down — no regex action-matching exists for WhatsApp.
    return { reply: "Thanks for reaching out! A member of our team will get back to you shortly." };
  }

  const messages = [
    { role: 'system', content: WHATSAPP_SYSTEM_PROMPT },
    ...history.map((m) => ({ role: m.sender_type === 'contact' ? 'user' : 'assistant', content: m.body || '' })),
  ];

  if (whatsappTools.length === 0) {
    const message = await provider.chat({ messages });
    return { reply: message.content || '' };
  }

  const tools = getWhatsAppToolDefinitions();
  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    const message = await provider.chat({ messages, tools });

    if (!message.tool_calls || message.tool_calls.length === 0) {
      return { reply: message.content || '' };
    }

    messages.push(message);
    for (const call of message.tool_calls) {
      const tool = getWhatsAppToolHandler(call.function.name);
      let resultPayload;
      try {
        if (!tool) throw new Error(`Unknown tool "${call.function.name}"`);
        const result = await tool.handler(call.function.arguments || {}, { clientId, conversationId });
        resultPayload = { content: result.content };
      } catch (err) {
        resultPayload = { error: err.message };
      }
      messages.push({ role: 'tool', content: JSON.stringify(resultPayload) });
    }
  }

  throw new Error('WhatsApp orchestrator loop exceeded its iteration limit.');
}
