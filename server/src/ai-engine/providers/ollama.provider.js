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

  async chat({ messages }) {
    const data = await ollamaFetch('/api/chat', {
      model: env.aiEngine.ollamaChatModel,
      messages,
      stream: false,
      // qwen3's reasoning ("thinking") mode roughly 10x's latency for
      // little benefit on short CEO-assistant-style replies — a snappy
      // response matters more here than visible chain-of-thought.
      think: false,
    });
    return { role: 'assistant', content: data.message?.content ?? '' };
  },

  async embed(text) {
    const data = await ollamaFetch('/api/embeddings', {
      model: env.aiEngine.ollamaEmbedModel,
      prompt: text,
    });
    return data.embedding;
  },
};
