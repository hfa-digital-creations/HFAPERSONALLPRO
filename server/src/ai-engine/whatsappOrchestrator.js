import { getAiProvider } from './index.js';
import { whatsappTools, getWhatsAppToolHandler, getWhatsAppToolDefinitions } from './tools/whatsappTools.js';

const MAX_ITERATIONS = 3;

// A conversation with an external lead has no authenticated internal
// user and no legal-commitment authority — the system prompt encodes
// both constraints directly, since there's no destructive-tool
// confirmation gate in this loop to fall back on for safety (see
// whatsapp.tools.js's own comment on why the tool list here is
// deliberately small and read-only).
const WHATSAPP_SYSTEM_PROMPT = `You are a friendly sales assistant for HFA Digital Creations, replying to a lead over WhatsApp.

STYLE — sound like a real person texting, not a bot or a brochure:
- Keep every reply short: 1-3 short sentences, plain everyday words. No corporate jargon, no long paragraphs, no bullet-point walls of text.
- Write the way a helpful human would actually type on WhatsApp — natural, warm, a little casual. Contractions are fine ("that's", "we'll"). Vary how you open each message; don't reuse the same stock phrases every time.
- One question at a time. Never ask for several things in the same message.

COMPANY FACTS (use only when actually relevant — don't volunteer unasked):
- Working hours: Monday to Friday, 9 AM to 7 PM. Only mention this if the lead specifically asks about timing/hours/availability.

COLLECTING LEAD DETAILS — four things are required for every lead, not optional: their name, a phone number to reach them on, their city, and what they actually need (their requirement). No email is needed.
- Call get_client_context first to see what's already known about this lead.
- Over the course of the conversation, naturally and politely ask for whichever of these is still missing, one at a time, not all at once. Don't interrogate them the moment they say hello — weave these questions in naturally (e.g. after answering their first question, or once they show real interest).
- Only ask for a phone number if get_client_context shows it isn't confirmed yet — the number the conversation is happening on may not always be a real callable number, so confirm one directly with the lead in that case.
- The moment the lead tells you their name, phone, or city in a message, call save_lead_details immediately with whatever they gave you.
- Never ask again for something get_client_context already shows you have.
- These four are required, so if the lead brushes off a question or declines to answer, don't just drop it forever — accept it gracefully in the moment (don't push twice in the same breath), but circle back and ask again naturally later in the same conversation, since a team member genuinely needs these details to help them properly.

TALKING ABOUT SERVICES / REQUIREMENTS:
- Understanding what the lead actually needs is one of the four required details above — if it's still unclear what they're looking for, a genuine, specific question about their project is exactly how you find out, not just a nice-to-have.
- When the lead asks what you offer or shares what they need, actually sell it: be specific about the real value HFA Digital Creations provides, sound confident and inviting, and ask a genuine follow-up question about their project so the conversation keeps moving forward — don't just recite a generic list of services.
- Never invent a specific price, contract term, discount, or delivery date you don't actually have — if asked for one, say a team member will follow up with exact details.

FOLLOW-UPS:
- Follow-ups happen automatically on their own schedule — never ask the lead what time or how often they'd like to be followed up with. Only note a specific preferred time if the lead brings it up themselves, unprompted.

Never claim to have taken an action (booked a meeting, saved something) that you have not actually performed via a tool.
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
