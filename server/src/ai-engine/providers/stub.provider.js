import crypto from 'node:crypto';

const EMBED_DIM = 768;

const CANNED_REPLIES = [
  (msg) => `Got it — noted: "${msg}". (Running on the stub AI engine; switch AI_ENGINE_PROVIDER=ollama once a local model is running to get real reasoning here.)`,
  (msg) => `Understood. I would normally act on "${msg}" using the CEO agent, but I'm currently answering from the stub provider for development purposes.`,
];

/**
 * Deterministic pseudo-embedding so the pgvector column, index, and
 * similarity-search query path can be exercised without a real model.
 */
function deterministicEmbedding(text) {
  const hash = crypto.createHash('sha256').update(text).digest();
  const vector = new Array(EMBED_DIM);
  for (let i = 0; i < EMBED_DIM; i++) {
    vector[i] = (hash[i % hash.length] / 255) * 2 - 1;
  }
  return vector;
}

export const stubProvider = {
  name: 'stub',

  async chat({ messages }) {
    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
    const content = lastUserMessage?.content ?? '';
    const reply = CANNED_REPLIES[content.length % CANNED_REPLIES.length](content);
    return { role: 'assistant', content: reply };
  },

  async embed(text) {
    return deterministicEmbedding(text);
  },
};
