import { GoogleGenAI, Modality } from '@google/genai';
import { env } from '../config/env.js';

let client = null;
function getClient() {
  if (!client) client = new GoogleGenAI({ apiKey: env.aiEngine.geminiApiKey });
  return client;
}

// Same parametersJsonSchema passthrough gemini.provider.js uses — the
// existing tool registry's JSON-Schema-shaped `parameters` needs no
// type-casing translation for Gemini's FunctionDeclaration.
//
// Voice sessions only ever see non-destructive tools. Live API function
// calling is synchronous with no built-in "pause and ask the user to
// confirm" step the way the REST orchestrator's pendingToolCall flow has —
// building a voice-based "yes I confirm" detector would be a real safety
// regression from the existing UI confirm-dialog gate. Anything that
// creates/updates/deletes/converts a record stays text-chat-only.
// Dynamic import (not a static top-level import) deliberately — this
// module is reached from sockets/index.js, and the tool registry's own
// files (e.g. meta.tools.js's controller chain) can transitively import
// sockets/index.js back, which would otherwise create a real circular
// static-import cycle. Lazy resolution at call time sidesteps it.
async function buildFunctionDeclarations() {
  const { getAllTools } = await import('./tools/index.js');
  return getAllTools()
    .filter((t) => !t.destructive)
    .map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters }));
}

/**
 * Bridges one browser voice session to one Gemini Live connection. The
 * server holds the actual Live API connection (not the browser) because
 * tool handlers need server-side DB/auth access — see the Phase 45 plan's
 * "ephemeral tokens" note. Reuses the existing tool registry unchanged;
 * this is purely a transport/session-lifecycle wrapper around it.
 */
export async function createLiveVoiceSession({
  userId,
  systemPrompt,
  onAudioChunk,
  onTranscript,
  onInterrupted,
  onThinking,
  onTurnComplete,
  onError,
  onClose,
}) {
  let session = null;
  let resumptionHandle = null;
  let closedByCaller = false;

  async function handleToolCall(functionCalls) {
    const { getToolHandler } = await import('./tools/index.js');
    for (const call of functionCalls) {
      const tool = getToolHandler(call.name);
      console.log(`[voice] tool call: ${call.name}`, call.args || {});
      onThinking?.(call.name);

      if (!tool || tool.destructive) {
        // Defense in depth — destructive tools are already excluded from
        // buildFunctionDeclarations(), so the model shouldn't be able to
        // name one. If it somehow does, redirect instead of executing.
        session.sendToolResponse({
          functionResponses: [
            {
              id: call.id,
              name: call.name,
              response: { error: 'This action requires confirmation. Ask the user to do it from the text chat panel instead.' },
            },
          ],
        });
        continue;
      }

      try {
        const result = await tool.handler(call.args || {}, { userId });
        session.sendToolResponse({
          functionResponses: [{ id: call.id, name: call.name, response: { content: result.content } }],
        });
      } catch (err) {
        session.sendToolResponse({
          functionResponses: [{ id: call.id, name: call.name, response: { error: err.message } }],
        });
      }
    }
  }

  function onmessage(message) {
    const content = message.serverContent;
    if (content?.modelTurn?.parts) {
      for (const part of content.modelTurn.parts) {
        if (part.inlineData?.data) onAudioChunk?.(part.inlineData.data);
      }
    }
    if (content?.interrupted) onInterrupted?.();
    if (content?.inputTranscription?.text) onTranscript?.({ role: 'user', text: content.inputTranscription.text });
    if (content?.outputTranscription?.text) onTranscript?.({ role: 'assistant', text: content.outputTranscription.text });
    if (content?.turnComplete) onTurnComplete?.();

    if (message.sessionResumptionUpdate?.newHandle) {
      resumptionHandle = message.sessionResumptionUpdate.newHandle;
    }

    if (message.toolCall?.functionCalls?.length) {
      handleToolCall(message.toolCall.functionCalls).catch((err) => onError?.(err));
    }

    // Server-initiated warning that the connection will drop soon (session
    // cap, load-shedding, etc.) — reconnect proactively with the last known
    // resumption handle rather than waiting for a hard close.
    if (message.goAway) {
      reconnect().catch((err) => onError?.(err));
    }
  }

  async function connect(handle) {
    session = await getClient().live.connect({
      model: env.aiEngine.geminiLiveModel,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: systemPrompt,
        tools: [{ functionDeclarations: await buildFunctionDeclarations() }],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        sessionResumption: handle ? { handle } : {},
      },
      callbacks: {
        onmessage,
        onerror: (e) => onError?.(e.error || e),
        onclose: () => {
          if (!closedByCaller) {
            // Unexpected drop — try once to resume with whatever handle we
            // last got, rather than silently dropping the conversation. If
            // that also fails, this is a real end of session — tell the
            // caller so it doesn't keep streaming mic audio into a dead
            // connection it thinks is still active.
            reconnect().catch((err) => {
              closedByCaller = true;
              onError?.(err);
              onClose?.();
            });
          } else {
            onClose?.();
          }
        },
      },
    });
  }

  async function reconnect() {
    if (closedByCaller) return;
    await connect(resumptionHandle || undefined);
  }

  await connect();

  // Greets proactively at session start, matching the product spec's
  // expected flow ("Hi Dude" -> "Hello! How can I help you?") rather than
  // sitting silent until the user speaks first — fires the same way
  // whether the session was opened by the wake-word listener or a direct
  // mic click. A text-only turn, not audio, so it never produces an
  // inputTranscription event and never shows up as a fake user chat
  // bubble — only the resulting greeting (a real outputTranscription) does.
  session.sendClientContent({
    turns: [
      {
        role: 'user',
        parts: [{ text: 'A new voice session just started. Greet the user briefly and ask how you can help.' }],
      },
    ],
    turnComplete: true,
  });

  return {
    sendAudioChunk(base64Pcm16) {
      // Best-effort — during the brief gap of an unexpected-drop reconnect,
      // `session` may momentarily reference an already-closed connection.
      // Dropping a few chunks there is a fine degradation; letting that
      // throw out of a socket event handler is not.
      try {
        session.sendRealtimeInput({ audio: { data: base64Pcm16, mimeType: 'audio/pcm;rate=16000' } });
      } catch (err) {
        onError?.(err);
      }
    },
    close() {
      closedByCaller = true;
      session.close();
    },
  };
}
