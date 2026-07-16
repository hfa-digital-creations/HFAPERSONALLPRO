import { speak } from '../services/voice.service.js';

// Greedy match up to and including sentence-ending punctuation plus
// trailing whitespace. Tolerant, not perfect — "Mr." mid-sentence
// occasionally gets treated as a sentence end, producing one slightly
// short Piper clip. Acceptable audio artifact, not a functional bug; the
// alternative (real NLP sentence segmentation) is a lot of complexity for
// a voice reply that's rarely more than a few sentences long.
const SENTENCE_RE = /[^.!?]*[.!?]+(?:\s+|$)/g;

function extractCompleteSentences(buffer) {
  SENTENCE_RE.lastIndex = 0;
  const sentences = [];
  let match;
  let lastIndex = 0;
  while ((match = SENTENCE_RE.exec(buffer)) !== null) {
    const sentence = match[0].trim();
    if (sentence) sentences.push(sentence);
    lastIndex = SENTENCE_RE.lastIndex;
  }
  return { sentences, remainder: buffer.slice(lastIndex) };
}

/**
 * Turns a token stream into two parallel client-facing streams: text
 * deltas (always) and synthesized speech per sentence (only when the
 * client has voice output on). Piper syntheses are chained sequentially,
 * not fired concurrently — spawning several native TTS subprocesses at
 * once would contend for CPU and could make the first sentence (the one
 * "time to first audio" actually depends on) slower, not faster. Each
 * chunk still carries an `index` so the client can defensively re-order
 * if delivery over the socket ever doesn't match send order.
 */
export function createStreamingSpeaker({ io, userId, conversationId, speak: speakEnabled }) {
  let sentenceBuffer = '';
  let audioIndex = 0;
  let synthesisChain = Promise.resolve();

  function emitToken(delta) {
    io?.to(`user:${userId}`).emit('ai:token', { conversationId, delta });
  }

  function queueSynthesis(sentence) {
    const index = audioIndex++;
    synthesisChain = synthesisChain
      .then(() => speak(sentence))
      .then((wavBuffer) => {
        io?.to(`user:${userId}`).emit('ai:audio-chunk', { conversationId, index, audio: wavBuffer });
      })
      .catch((err) => {
        console.error('[streamingSpeaker] TTS synthesis failed:', err.message);
      });
  }

  function onToken(delta) {
    emitToken(delta);
    if (!speakEnabled) return;

    sentenceBuffer += delta;
    const { sentences, remainder } = extractCompleteSentences(sentenceBuffer);
    sentenceBuffer = remainder;
    for (const sentence of sentences) queueSynthesis(sentence);
  }

  async function flush() {
    if (speakEnabled && sentenceBuffer.trim()) {
      queueSynthesis(sentenceBuffer.trim());
      sentenceBuffer = '';
    }
    await synthesisChain;
  }

  return { onToken, flush };
}
