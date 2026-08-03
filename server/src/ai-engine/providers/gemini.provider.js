import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.js';

let client = null;
function getClient() {
  if (!client) client = new GoogleGenAI({ apiKey: env.aiEngine.geminiApiKey });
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
};
