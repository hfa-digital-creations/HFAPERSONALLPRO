import { GoogleGenAI, Modality, StartSensitivity, EndSensitivity } from '@google/genai';
import { env } from '../config/env.js';
import { createConversation, appendMessage } from '../services/memory.service.js';
import { runWithToolContext } from './toolContext.js';

let client = null;
function getClient() {
  if (!client) client = new GoogleGenAI({ apiKey: env.aiEngine.geminiApiKey });
  return client;
}

// Two synthetic tools that let the user approve or decline a pending
// destructive action by voice ("yes, go ahead") — the real action only
// runs through these, never directly.
const CONFIRM_TOOL = {
  name: 'confirm_pending_action',
  description:
    'Run the action that is waiting for confirmation. Call ONLY after the user has clearly said yes (e.g. "yes", "go ahead", "சரி", "ஆமா", "pannunga") to the exact action you described.',
  parametersJsonSchema: { type: 'object', properties: {} },
};
const CANCEL_TOOL = {
  name: 'cancel_pending_action',
  description: 'Discard the action that is waiting for confirmation, because the user said no or changed their mind.',
  parametersJsonSchema: { type: 'object', properties: {} },
};

// Dynamic import deliberately — this module is reached from
// sockets/index.js, and the tool registry can transitively import
// sockets/index.js back; lazy resolution avoids a static import cycle.
async function buildFunctionDeclarations() {
  const { getAllTools } = await import('./tools/index.js');
  const tools = getAllTools().map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters }));
  return [...tools, CONFIRM_TOOL, CANCEL_TOOL];
}

const LANGUAGE_INSTRUCTIONS = {
  ta: `LANGUAGE: The user mostly speaks Tamil, often mixed with English business words (Tanglish). Reply in natural, colloquial spoken Tamil the way a friendly Chennai colleague talks — keep English words for business terms (lead, invoice, quotation, project, GST, CRM) instead of forcing formal Tamil. If the user speaks fully in English, reply in English.`,
  en: `LANGUAGE: Reply in natural spoken English (Indian English is fine). If the user switches to Tamil, switch with them.`,
  auto: `LANGUAGE: Reply in whatever language the user just spoke — Tamil, English, or a Tamil-English mix — matching their style.`,
};

export function buildLiveSystemPrompt(basePrompt, { userName, language = 'ta' } = {}) {
  return `${basePrompt}

YOU ARE IN A LIVE VOICE CONVERSATION (like a phone call). Everything you say is heard, not read.
- Talk like a sharp, warm personal assistant: short natural sentences, contractions, a little personality. No markdown, lists, tables, emojis, or URLs.
- Usually 1-2 sentences. Summarize data ("4 new leads today, biggest one is Acme for 2 lakh") — the full details appear on the user's screen automatically.
- Before calling a tool that fetches data, you may say a very short filler like "Let me check" / "ஒரு நிமிஷம், பாக்கறேன்".
- If you're interrupted, stop and listen. Never say you are an AI model or that you can't hear.
- ACTIONS THAT CHANGE DATA: when such a tool returns status "awaiting_user_confirmation", tell the user in one sentence exactly what you're about to do and ask "shall I go ahead?". Only after they clearly agree, call confirm_pending_action. If they say no, call cancel_pending_action. Never claim something was done before confirm_pending_action returns success.
${userName ? `- The user's name is ${userName}. Use it occasionally, naturally.` : ''}
${LANGUAGE_INSTRUCTIONS[language] || LANGUAGE_INSTRUCTIONS.ta}`;
}

/**
 * Bridges one browser voice session to one Gemini Live (native audio)
 * connection: realtime speech in, realtime speech out, server-side voice
 * activity detection with barge-in. The server (not the browser) holds the
 * Live connection because tool handlers need DB/auth access.
 *
 * Every transcript turn is saved to a normal AI conversation so voice
 * chats show up in history like typed ones.
 */
export async function createLiveVoiceSession({
  userId,
  systemPrompt,
  initialCommand,
  greetingInstruction,
  onAudioChunk,
  onTranscript,
  onInterrupted,
  onThinking,
  onTurnComplete,
  onToolResult,
  onConfirmRequest,
  onConfirmResolved,
  onConversation,
  onError,
  onClose,
  // Overrides for a non-CEO session (e.g. the client-facing sales caller):
  // its own small tool set, voice, and transcript storage.
  toolset,
  voiceName,
  saveTurn,
}) {
  let session = null;
  let resumptionHandle = null;
  let closedByCaller = false;

  // Transcript persistence
  let conversationId = null;
  let userTurnText = '';
  let assistantTurnText = '';

  // Destructive-action confirmation state
  let pending = null; // { name, args, summary }
  let userSpokeSincePending = false;

  async function persistTurn() {
    const userText = userTurnText.trim();
    const assistantText = assistantTurnText.trim();
    userTurnText = '';
    assistantTurnText = '';
    if (!userText && !assistantText) return;
    if (saveTurn) {
      await Promise.resolve(saveTurn({ userText, assistantText })).catch((err) =>
        console.error('[voice] failed to save transcript:', err.message)
      );
      return;
    }
    try {
      if (!conversationId) {
        const title = `🎙 ${(userText || assistantText).slice(0, 55)}`;
        const conversation = await createConversation(userId, { title, agent: 'ceo' });
        conversationId = conversation.id;
        onConversation?.(conversationId);
      }
      if (userText) await appendMessage(conversationId, 'user', userText);
      if (assistantText) await appendMessage(conversationId, 'assistant', assistantText);
    } catch (err) {
      console.error('[voice] failed to save transcript:', err.message);
    }
  }

  async function runTool(name, args) {
    const { getToolHandler } = await import('./tools/index.js');
    const tool = getToolHandler(name);
    if (!tool) return { error: `Unknown tool ${name}` };
    const result = await runWithToolContext(userId, () => tool.handler(args || {}, { userId }));
    onToolResult?.({ toolName: name, content: result.content, meta: result.meta });
    return { content: result.content };
  }

  async function executePending() {
    const action = pending;
    pending = null;
    onConfirmResolved?.({ approved: true });
    try {
      const result = await runTool(action.name, action.args);
      return { status: 'done', ...result };
    } catch (err) {
      return { status: 'failed', error: err.message };
    }
  }

  async function handleOneCall(call) {
    const { getToolHandler } = await import('./tools/index.js');
    console.log(`[voice] tool call: ${call.name}`, call.args || {});

    if (call.name === CONFIRM_TOOL.name) {
      if (!pending) return { error: 'There is no action waiting for confirmation.' };
      // Guard against the model "confirming" on its own: the user must
      // actually have said something since the action was proposed.
      if (!userSpokeSincePending) {
        return { error: 'The user has not answered yet. Ask them to confirm and wait for their reply.' };
      }
      return executePending();
    }
    if (call.name === CANCEL_TOOL.name) {
      if (pending) onConfirmResolved?.({ approved: false });
      pending = null;
      return { status: 'cancelled', message: 'Nothing was changed.' };
    }

    const tool = getToolHandler(call.name);
    if (!tool) return { error: `Unknown tool ${call.name}` };

    if (tool.destructive) {
      let summary;
      try {
        summary = await runWithToolContext(userId, () => tool.summarize(call.args || {}, { userId }));
      } catch (err) {
        // e.g. no such record, or several match — let the model ask the
        // user to clarify instead of proposing a vague action.
        return { error: err.message };
      }
      pending = { name: call.name, args: call.args || {}, summary };
      userSpokeSincePending = false;
      onConfirmRequest?.({ summary });
      return {
        status: 'awaiting_user_confirmation',
        summary,
        instructions: 'NOT done yet. Briefly tell the user what you will do and ask if you should go ahead.',
      };
    }

    onThinking?.(call.name);
    try {
      return await runTool(call.name, call.args);
    } catch (err) {
      return { error: err.message };
    }
  }

  async function handleToolCall(functionCalls) {
    const functionResponses = [];
    for (const call of functionCalls) {
      let response;
      if (toolset) {
        console.log(`[voice] tool call: ${call.name}`, call.args || {});
        onThinking?.(call.name);
        response = await toolset.handle(call.name, call.args || {}).catch((err) => ({ error: err.message }));
      } else {
        response = await handleOneCall(call);
      }
      functionResponses.push({ id: call.id, name: call.name, response });
    }
    session.sendToolResponse({ functionResponses });
  }

  function onmessage(message) {
    const content = message.serverContent;
    if (content?.modelTurn?.parts) {
      for (const part of content.modelTurn.parts) {
        if (part.inlineData?.data) onAudioChunk?.(part.inlineData.data);
      }
    }
    if (content?.interrupted) onInterrupted?.();
    if (content?.inputTranscription?.text) {
      userTurnText += content.inputTranscription.text;
      if (pending) userSpokeSincePending = true;
      onTranscript?.({ role: 'user', text: content.inputTranscription.text });
    }
    if (content?.outputTranscription?.text) {
      assistantTurnText += content.outputTranscription.text;
      onTranscript?.({ role: 'assistant', text: content.outputTranscription.text });
    }
    if (content?.turnComplete) {
      onTurnComplete?.();
      void persistTurn();
    }

    if (message.sessionResumptionUpdate?.newHandle) {
      resumptionHandle = message.sessionResumptionUpdate.newHandle;
    }
    if (message.toolCall?.functionCalls?.length) {
      handleToolCall(message.toolCall.functionCalls).catch((err) => onError?.(err));
    }
    // Server warns the connection will drop soon — resume proactively.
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
        tools: [{ functionDeclarations: toolset ? toolset.declarations : await buildFunctionDeclarations() }],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceName || env.aiEngine.geminiLiveVoice } } },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        // Fast turn-taking: notice speech quickly, and answer ~0.5s after
        // the user stops talking instead of waiting for a long pause.
        realtimeInputConfig: {
          automaticActivityDetection: {
            startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
            endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
            prefixPaddingMs: 100,
            silenceDurationMs: env.aiEngine.geminiLiveSilenceMs,
          },
        },
        // Lifts the audio session length cap for long conversations.
        contextWindowCompression: { slidingWindow: {} },
        sessionResumption: handle ? { handle } : {},
      },
      callbacks: {
        onmessage,
        onerror: (e) => onError?.(e.error || e),
        onclose: () => {
          if (!closedByCaller) {
            // Unexpected drop — try once to resume; if that fails, end the
            // session so the client stops streaming into a dead connection.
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

  // Either act on what the user already said with the wake name ("Hey
  // HFA, show today's leads"), or greet first. Sent as text, so it never
  // appears as a fake user bubble.
  session.sendClientContent({
    turns: [
      {
        role: 'user',
        parts: [
          {
            text: initialCommand
              ? `(The user just said, by voice:) ${initialCommand}`
              : greetingInstruction || 'The user just called you. Greet them in one short, warm line and ask what they need.',
          },
        ],
      },
    ],
    turnComplete: true,
  });

  return {
    sendAudioChunk(base64Pcm16) {
      // Best-effort — during a reconnect `session` may briefly be closed.
      try {
        session.sendRealtimeInput({ audio: { data: base64Pcm16, mimeType: 'audio/pcm;rate=16000' } });
      } catch (err) {
        onError?.(err);
      }
    },
    /** The user tapped Confirm/Cancel on screen instead of answering by voice. */
    async resolveFromScreen(approved) {
      if (!pending) return;
      let note;
      if (approved) {
        const result = await executePending();
        note = `(The user tapped "Confirm" on screen. Result: ${JSON.stringify(result).slice(0, 1500)}) Tell them briefly how it went.`;
      } else {
        pending = null;
        onConfirmResolved?.({ approved: false });
        note = '(The user tapped "Cancel" on screen. Nothing was changed.) Acknowledge briefly.';
      }
      session.sendClientContent({ turns: [{ role: 'user', parts: [{ text: note }] }], turnComplete: true });
    },
    /** Speak a system update (e.g. "the code fix finished") into the live conversation. */
    say(text) {
      try {
        session.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: `(System update for the user — not something they said: ${text}) Tell them this briefly and naturally, in the language you're using.` }] }],
          turnComplete: true,
        });
      } catch (err) {
        onError?.(err);
      }
    },
    close() {
      closedByCaller = true;
      void persistTurn();
      session.close();
    },
  };
}
