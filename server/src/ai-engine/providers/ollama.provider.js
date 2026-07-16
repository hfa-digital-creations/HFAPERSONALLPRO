import { env } from '../../config/env.js';

// Ollama's default keep_alive unloads the model a few minutes after the
// last request — measured directly against this exact instance at 15.3s
// to reload qwen3 from disk on the next call. Every request pins the model
// resident for 30 minutes of inactivity instead, since a business-hours
// voice assistant realistically has gaps between uses that would otherwise
// repeatedly eat that reload cost.
const KEEP_ALIVE = '30m';

async function ollamaFetch(path, body) {
  const res = await fetch(`${env.aiEngine.ollamaBaseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Ollama request to ${path} failed: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

// Matches the NDJSON shape confirmed via a live spike: each line is a
// `{message: {role, content, tool_calls?}, done}` object. When the model
// picks a tool, `tool_calls` arrives complete on the very first line
// (content always empty on that line) — never token-by-token — so callers
// can tell within one line whether this is a tool-selection turn (no
// onToken calls follow) or a real content stream.
async function ollamaFetchStream(path, body, onLine) {
  const res = await fetch(`${env.aiEngine.ollamaBaseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Ollama request to ${path} failed: ${res.status} ${await res.text()}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newlineIndex;
    while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newlineIndex).trim();
      buffer = buffer.slice(newlineIndex + 1);
      if (line) onLine(JSON.parse(line));
    }
  }
  if (buffer.trim()) onLine(JSON.parse(buffer.trim()));
}

export const ollamaProvider = {
  name: 'ollama',

  // Returns the raw Ollama message (role, content, and — when `tools` was
  // passed and the model chose to use one — `tool_calls`) rather than a
  // trimmed {role,content} pair, so the orchestrator can inspect tool_calls.
  // Confirmed via a live spike against qwen3 (which reports "tools" in its
  // capabilities) that `arguments` arrives as a parsed object, not a JSON
  // string, and that `think:false` doesn't degrade tool-call reliability.
  async chat({ messages, tools }) {
    const data = await ollamaFetch('/api/chat', {
      model: env.aiEngine.ollamaChatModel,
      messages,
      stream: false,
      // qwen3's reasoning ("thinking") mode roughly 10x's latency for
      // little benefit on short CEO-assistant-style replies — a snappy
      // response matters more here than visible chain-of-thought.
      think: false,
      keep_alive: KEEP_ALIVE,
      ...(tools ? { tools } : {}),
    });
    return data.message ?? { role: 'assistant', content: '' };
  },

  // Streaming counterpart of chat(). `onToken(delta)` fires once per
  // content chunk — but only for turns where the model is producing real
  // text, never for a tool-selection turn (tool_calls arrives whole on the
  // first line with empty content, so onToken simply never gets called in
  // that case, matching chat()'s existing silent tool-selection behavior).
  // Returns the same {role, content, tool_calls} shape chat() does, so
  // orchestrator.js doesn't need two different response-handling paths.
  async chatStream({ messages, tools }, onToken) {
    let fullContent = '';
    let toolCalls;

    await ollamaFetchStream(
      '/api/chat',
      {
        model: env.aiEngine.ollamaChatModel,
        messages,
        stream: true,
        think: false,
        keep_alive: KEEP_ALIVE,
        ...(tools ? { tools } : {}),
      },
      (chunk) => {
        if (chunk.message?.tool_calls?.length) {
          toolCalls = chunk.message.tool_calls;
        }
        if (chunk.message?.content) {
          fullContent += chunk.message.content;
          if (!toolCalls) onToken?.(chunk.message.content);
        }
      }
    );

    return { role: 'assistant', content: fullContent, tool_calls: toolCalls };
  },

  async embed(text) {
    const data = await ollamaFetch('/api/embeddings', {
      model: env.aiEngine.ollamaEmbedModel,
      prompt: text,
      keep_alive: KEEP_ALIVE,
    });
    return data.embedding;
  },
};
