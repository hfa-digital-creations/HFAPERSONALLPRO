import { env } from '../../config/env.js';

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
      ...(tools ? { tools } : {}),
    });
    return data.message ?? { role: 'assistant', content: '' };
  },

  async embed(text) {
    const data = await ollamaFetch('/api/embeddings', {
      model: env.aiEngine.ollamaEmbedModel,
      prompt: text,
    });
    return data.embedding;
  },
};
