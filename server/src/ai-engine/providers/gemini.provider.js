import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.js';

// Gemini regularly answers "503 high demand" / "429" for a model for a few
// minutes at a time. Every generateContent / generateContentStream call in
// the app goes through getClient(), so it retries the requested model once
// and then falls back to other models that work on this key, instead of
// showing the raw error to the user. Order is configurable with
// GEMINI_FALLBACK_MODELS (comma separated).
const FALLBACK_MODELS = (process.env.GEMINI_FALLBACK_MODELS || 'gemini-3-flash-preview,gemini-flash-lite-latest,gemini-3.1-flash-lite-preview')
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean);

const isBusy = (err) => /\b(503|429|500)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|high demand|INTERNAL/i.test(String(err?.message || err));

// Thinking models (e.g. gemini-3-flash-preview) reject earlier tool-call turns
// that carry no thought signature — which is exactly what tool calls made by a
// different model look like when a tool loop switches models mid-conversation.
// Google's documented placeholder for calls that came from elsewhere:
const FOREIGN_CALL_SIGNATURE = 'skip_thought_signature_validator';

function signForeignCalls(contents) {
  if (!Array.isArray(contents)) return contents;
  return contents.map((c) =>
    Array.isArray(c?.parts) && c.parts.some((p) => p.functionCall)
      ? { ...c, parts: c.parts.map((p) => (p.functionCall ? { ...p, thoughtSignature: FOREIGN_CALL_SIGNATURE } : p)) }
      : c
  );
}

async function withFallback(method, params) {
  const models = [params.model, params.model, ...FALLBACK_MODELS.filter((m) => m !== params.model)];
  let lastErr;
  for (let i = 0; i < models.length; i++) {
    try {
      const { _signed, ...req } = params;
      const switched = models[i] !== params.model;
      // A model that hangs during a demand spike (instead of answering 503)
      // used to block a request for minutes; after 60 s the next one takes over.
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`503 UNAVAILABLE: ${models[i]} did not answer within 60s`)), 60000);
      });
      try {
        return await Promise.race([method({ ...req, model: models[i], ...(switched ? { contents: signForeignCalls(req.contents) } : {}) }), timeout]);
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      lastErr = err;
      // A signature this model won't accept (e.g. made by another model): retry once with placeholders.
      if (/thought_signature|thoughtSignature/i.test(String(err.message)) && !params._signed) {
        return withFallback(method, { ...params, contents: signForeignCalls(params.contents), _signed: true });
      }
      if (!isBusy(err)) throw err;
      console.warn(`[gemini] ${models[i]} busy (${String(err.message).slice(0, 80)}) — ${i + 1 < models.length ? `trying ${models[i + 1]}` : 'giving up'}`);
      if (i === 0) await new Promise((r) => setTimeout(r, 1500));
    }
  }
  throw new Error('The AI service (Google Gemini) is very busy right now. Please try again in a minute.', { cause: lastErr });
}

let client = null;
function getClient() {
  if (!client) {
    const raw = new GoogleGenAI({ apiKey: env.aiEngine.geminiApiKey });
    const models = raw.models;
    client = {
      models: {
        generateContent: (params) => withFallback((p) => models.generateContent(p), params),
        generateContentStream: (params) => withFallback((p) => models.generateContentStream(p), params),
        embedContent: (params) => models.embedContent(params),
      },
    };
  }
  return client;
}

// This app's tool registry already produces JSON-Schema-shaped `parameters`
// (see ai-engine/tools/types.js) for the Ollama/OpenAI-style
// {type:'function', function:{name, description, parameters}} shape that
// getToolDefinitionsForProvider() returns. Gemini's FunctionDeclaration has
// a `parametersJsonSchema` field that accepts standard JSON Schema directly
// (mutually exclusive with its own uppercase-typed `parameters` field), so
// no type-casing translation (STRING/OBJECT vs string/object) is needed —
// the existing tool definitions pass through unchanged.
function toGeminiTools(tools) {
  if (!tools || tools.length === 0) return undefined;
  return [
    {
      functionDeclarations: tools.map((t) => ({
        name: t.function.name,
        description: t.function.description,
        parametersJsonSchema: t.function.parameters,
      })),
    },
  ];
}

// Ollama/OpenAI-shaped {role, content} messages -> Gemini's Content[]
// ({role: 'user'|'model', parts:[...]}). 'system' becomes the separate
// systemInstruction config field (Gemini has no 'system' role in contents).
// A 'tool' role message (our own prior tool result, JSON-stringified by
// orchestrator.js) becomes a functionResponse part attached to the
// following model turn's context — matched positionally against the most
// recent assistant tool_calls message, mirroring how orchestrator.js always
// pushes {assistant with tool_calls} then {tool result} in that order.
function toGeminiContents(messages) {
  const contents = [];
  let pendingCalls = null;

  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'user') {
      contents.push({ role: 'user', parts: [{ text: m.content }] });
      pendingCalls = null;
    } else if (m.role === 'assistant') {
      if (m.tool_calls?.length) {
        pendingCalls = m.tool_calls;
        contents.push({
          role: 'model',
          // thoughtSignature must be echoed back verbatim on the same part
          // when replaying a prior function call into later-turn history —
          // Gemini 3.x rejects tool-calling turns without it (INVALID_ARGUMENT
          // "missing a thought_signature in functionCall parts", confirmed
          // live). Stashed as a sibling field on each tool_call by
          // toFunctionCallsWithSignatures() below, not part of the
          // Ollama-shaped {function:{name,arguments}} orchestrator.js reads.
          parts: m.tool_calls.map((c) => ({
            functionCall: { name: c.function.name, args: c.function.arguments || {} },
            ...(c.thoughtSignature ? { thoughtSignature: c.thoughtSignature } : {}),
          })),
        });
      } else {
        contents.push({ role: 'model', parts: [{ text: m.content || '' }] });
        pendingCalls = null;
      }
    } else if (m.role === 'tool') {
      const call = pendingCalls?.shift();
      let parsed;
      try {
        parsed = JSON.parse(m.content);
      } catch {
        parsed = { content: m.content };
      }
      contents.push({
        role: 'user',
        parts: [{ functionResponse: { name: call?.function?.name || 'unknown', response: parsed } }],
      });
    }
  }
  return contents;
}

// Joins ALL system-role messages (not just the first) — whatsappOrchestrator.js
// pushes both a static system prompt and a separate per-turn CRM-context
// message; using .find() here would have silently dropped the second one
// entirely (Gemini has no 'system' role in contents, so a lost system
// message has no error, no trace — just a model missing context nobody
// would notice).
function extractSystemInstruction(messages) {
  const systemMessages = messages.filter((m) => m.role === 'system' && m.content);
  if (systemMessages.length === 0) return undefined;
  return systemMessages.map((m) => m.content).join('\n\n');
}

// Gemini's FunctionCall.args already arrives as a parsed object (not a JSON
// string) — confirmed from the SDK's type definitions, same shape
// ollama.provider.js relies on for qwen3's tool_calls. thoughtSignature
// lives on the Part, not on FunctionCall itself, so this walks
// candidates[0].content.parts directly rather than using the response's
// `.functionCalls` convenience getter, which drops it.
function toFunctionCallsWithSignatures(response) {
  const parts = response.candidates?.[0]?.content?.parts || [];
  return parts
    .filter((p) => p.functionCall)
    .map((p) => ({ name: p.functionCall.name, args: p.functionCall.args, thoughtSignature: p.thoughtSignature }));
}

function toOllamaShapedMessage(response) {
  const calls = toFunctionCallsWithSignatures(response);
  if (calls.length) {
    return {
      role: 'assistant',
      content: '',
      tool_calls: calls.map((c) => ({
        function: { name: c.name, arguments: c.args || {} },
        ...(c.thoughtSignature ? { thoughtSignature: c.thoughtSignature } : {}),
      })),
    };
  }
  return { role: 'assistant', content: response.text || '' };
}

export const geminiProvider = {
  name: 'gemini',

  async chat({ messages, tools }) {
    const response = await getClient().models.generateContent({
      model: env.aiEngine.geminiChatModel,
      contents: toGeminiContents(messages),
      config: {
        systemInstruction: extractSystemInstruction(messages),
        ...(tools ? { tools: toGeminiTools(tools) } : {}),
      },
    });
    return toOllamaShapedMessage(response);
  },

  // Streaming counterpart of chat(). onToken(delta) fires once per text
  // chunk — mirrors ollama.provider.js's contract: never called on a turn
  // that resolves to a tool call (Gemini streams function calls whole,
  // same as Ollama's tool_calls arriving complete on the first line).
  async chatStream({ messages, tools }, onToken) {
    const stream = await getClient().models.generateContentStream({
      model: env.aiEngine.geminiChatModel,
      contents: toGeminiContents(messages),
      config: {
        systemInstruction: extractSystemInstruction(messages),
        ...(tools ? { tools: toGeminiTools(tools) } : {}),
      },
    });

    let fullText = '';
    let calls;
    for await (const chunk of stream) {
      const chunkCalls = toFunctionCallsWithSignatures(chunk);
      if (chunkCalls.length) {
        calls = chunkCalls;
        continue;
      }
      if (chunk.text) {
        fullText += chunk.text;
        if (!calls) onToken?.(chunk.text);
      }
    }

    if (calls?.length) {
      return {
        role: 'assistant',
        content: '',
        tool_calls: calls.map((c) => ({
          function: { name: c.name, arguments: c.args || {} },
          ...(c.thoughtSignature ? { thoughtSignature: c.thoughtSignature } : {}),
        })),
      };
    }
    return { role: 'assistant', content: fullText };
  },

  // Resume screening (recruitment.service.js) — Gemini reads the PDF
  // natively via inlineData, no separate text-extraction library needed
  // (the original recruitment migration explicitly deferred this exact
  // gap: "no PDF text-extraction library... a separate, real effort" —
  // Gemini's own native PDF understanding turns out to already cover it
  // without adding a dependency). Returns null (not a guessed score) on
  // anything unparseable so the caller can tell "screened, here's the
  // verdict" apart from "screening itself failed" and never silently
  // advances a candidate on bad data.
  async screenResume(base64Pdf, jobDescription) {
    const response = await getClient().models.generateContent({
      model: env.aiEngine.geminiChatModel,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { data: base64Pdf, mimeType: 'application/pdf' } },
            {
              text: `You are screening a job candidate's resume (attached) against this job's requirements:\n\n${jobDescription}\n\nRespond with ONLY valid JSON, no markdown fences, no commentary, in exactly this shape:\n{"matches": true or false, "score": 0-100, "reasoning": "one short sentence explaining the verdict, grounded only in what's actually in the resume"}`,
            },
          ],
        },
      ],
    });
    const raw = response.text || '';
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  },

  // 768 dimensions to match the existing vector(768) columns
  // (memories/knowledge_articles, 003_ai_memory.sql / 006_knowledge.sql) —
  // gemini-embedding-001 is Matryoshka-truncatable, so this is a real,
  // supported output size, not a lossy hack.
  async embed(text) {
    const response = await getClient().models.embedContent({
      model: env.aiEngine.geminiEmbedModel,
      contents: text,
      config: { outputDimensionality: 768 },
    });
    return response.embeddings[0].values;
  },

  // One-shot transcription for the wake-word passive-listening loop
  // (useWakeWordListener.ts) — deliberately the cheap non-Live API, not a
  // Gemini Live connection, since that loop runs continuously in the
  // background and a Live session is metered per-minute + capped at 15
  // minutes, a poor fit for "always listening for a wake phrase". WAV, not
  // webm: Gemini's documented supported input formats are WAV/MP3/AIFF/
  // AAC/OGG/FLAC — webm (MediaRecorder's default) isn't one of them, so
  // the caller wraps raw PCM16 in a WAV header client-side instead of
  // using MediaRecorder (reuses the same pcmCapture.ts primitive the Live
  // path already relies on).
  async transcribeWav(base64Wav) {
    const response = await getClient().models.generateContent({
      model: env.aiEngine.geminiChatModel,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { data: base64Wav, mimeType: 'audio/wav' } },
            { text: 'Transcribe this audio verbatim. If there is no discernible speech, respond with an empty string and nothing else.' },
          ],
        },
      ],
    });
    return (response.text || '').trim();
  },

  // Generalized transcription for a real inbound WhatsApp voice note
  // (server/src/services/whatsappWebConversation.service.js) — unlike
  // transcribeWav above (always WAV, from the browser wake-word capture),
  // this takes whatever mimeType WhatsApp actually sent (typically
  // audio/ogg; codecs=opus), which Gemini's documented supported input
  // formats already cover directly — no client-side re-encoding needed.
  async transcribeAudio(base64Data, mimeType) {
    const response = await getClient().models.generateContent({
      model: env.aiEngine.geminiChatModel,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { data: base64Data, mimeType } },
            { text: 'Transcribe this audio verbatim. If there is no discernible speech, respond with an empty string and nothing else.' },
          ],
        },
      ],
    });
    return (response.text || '').trim();
  },

  // Timed subtitles for the AI video editor (aiCompany/agents/video.js):
  // returns SRT text with short English caption lines.
  async transcribeToSrt(base64Data, mimeType) {
    const response = await getClient().models.generateContent({
      model: env.aiEngine.geminiChatModel,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { data: base64Data, mimeType } },
            {
              text: 'Create subtitles for this audio. Speech may be Tamil, Tanglish or English: write the captions in simple English (translate Tamil), close to what is actually said. Each caption max 6 words and max 2.5 seconds. Return ONLY JSON: [{"start": seconds as a number, "end": seconds as a number, "text": "..."}]. If there is no speech, return [].',
            },
          ],
        },
      ],
    });
    // Gemini's own SRT timestamps are unreliable, so build valid SRT from numeric segments.
    const m = (response.text || '').match(/\[[\s\S]*\]/);
    if (!m) return '';
    const ts = (s) => {
      const ms = Math.max(0, Math.round(Number(s) * 1000));
      const p = (n, w = 2) => String(n).padStart(w, '0');
      return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
    };
    return JSON.parse(m[0])
      .filter((c) => c && c.text && Number(c.end) > Number(c.start))
      .map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${String(c.text).trim()}`)
      .join('\n\n');
  },

  // Short factual description of an inbound WhatsApp image — feeds the
  // conversation history as text (see whatsappWebConversation.service.js)
  // so the sales AI can react to what a lead actually sent (a screenshot
  // of an error, a reference design, a product photo) instead of seeing
  // a blank message.
  async describeImage(base64Data, mimeType) {
    const response = await getClient().models.generateContent({
      model: env.aiEngine.geminiChatModel,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { data: base64Data, mimeType } },
            { text: 'Describe this image in one or two short, factual sentences — what it shows, any visible text, and anything a sales rep would need to know to respond usefully. No speculation beyond what is visibly in the image.' },
          ],
        },
      ],
    });
    return (response.text || '').trim();
  },
};
