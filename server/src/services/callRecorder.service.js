/**
 * Records one AI sales call — BOTH sides — as a 16 kHz stereo WAV:
 * left channel = the client, right channel = the AI agent. Played normally
 * you hear the whole conversation; each side can also be checked on its own.
 *
 * - Client mic audio (PCM16 16 kHz) arrives in real time, so each chunk is
 *   placed at its arrival time.
 * - Agent audio (PCM16 24 kHz) arrives in bursts faster than real time, so
 *   it is laid on a playback cursor (what the client actually hears), and
 *   an interruption cuts everything scheduled after "now" — the client's
 *   player drops that audio too.
 */

const RATE = 16000;
const MAX_SECONDS = 20 * 60;

function base64ToInt16(b64) {
  const buf = Buffer.from(b64, 'base64');
  return new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 2));
}

/** 24 kHz -> 16 kHz, linear interpolation. */
function resample24to16(input) {
  const outLen = Math.floor((input.length * 2) / 3);
  const out = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * 1.5;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    const a = input[i0] || 0;
    const b = input[i0 + 1] ?? a;
    out[i] = Math.round(a + (b - a) * frac);
  }
  return out;
}

function wavFromInt16(samples, rate = RATE, channels = 1) {
  const header = Buffer.alloc(44);
  const dataBytes = samples.length * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2 * channels, 28); // byte rate
  header.writeUInt16LE(2 * channels, 32); // block align
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);
  return Buffer.concat([header, Buffer.from(samples.buffer, samples.byteOffset, dataBytes)]);
}

export function createCallRecorder() {
  const startedAt = Date.now();
  const clientSegs = [];
  let agentSegs = [];
  let agentCursor = 0;
  const now = () => Math.round(((Date.now() - startedAt) / 1000) * RATE);
  const full = () => now() > MAX_SECONDS * RATE;

  return {
    addClientAudio(b64) {
      if (full()) return;
      const pcm = base64ToInt16(b64);
      clientSegs.push({ at: Math.max(0, now() - pcm.length), pcm });
    },
    addAgentAudio(b64) {
      if (full()) return;
      const pcm = resample24to16(base64ToInt16(b64));
      const at = Math.max(now(), agentCursor);
      agentSegs.push({ at, pcm });
      agentCursor = at + pcm.length;
    },
    /** The client talked over the agent: drop agent audio that hadn't played yet. */
    interrupt() {
      const n = now();
      agentSegs = agentSegs
        .filter((s) => s.at < n)
        .map((s) => (s.at + s.pcm.length > n ? { at: s.at, pcm: s.pcm.subarray(0, n - s.at) } : s));
      agentCursor = n;
    },
    /** How much of each side was captured (seconds), for checks and the call record. */
    stats() {
      const secs = (segs) => Math.round(segs.reduce((n, s) => n + s.pcm.length, 0) / RATE);
      return { clientSeconds: secs(clientSegs), agentSeconds: secs(agentSegs) };
    },
    /** Stereo WAV of the whole call (L = client, R = AI agent), or null if nothing was captured. */
    finish() {
      const segs = [...clientSegs, ...agentSegs];
      if (!segs.length) return null;
      // Skip the silence while the AI was still connecting (keep 0.3 s of lead-in).
      const start = Math.max(0, Math.min(...segs.map((s) => s.at)) - Math.round(0.3 * RATE));
      const total = Math.min(MAX_SECONDS * RATE, Math.max(...segs.map((s) => s.at + s.pcm.length)) - start);
      const out = new Int16Array(total * 2);
      const lay = (list, channel) => {
        for (const s of list) {
          const from = s.at - start;
          const end = Math.min(total, from + s.pcm.length);
          for (let i = Math.max(0, from); i < end; i++) {
            const k = i * 2 + channel;
            out[k] = Math.max(-32768, Math.min(32767, out[k] + s.pcm[i - from]));
          }
        }
      };
      lay(clientSegs, 0);
      lay(agentSegs, 1);
      return { wav: wavFromInt16(out, RATE, 2), seconds: Math.round(total / RATE), ...this.stats() };
    },
  };
}
