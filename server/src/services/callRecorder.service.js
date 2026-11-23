/**
 * Records one AI sales call as a single mono 16 kHz WAV with both voices.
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

function wavFromInt16(samples, rate = RATE) {
  const header = Buffer.alloc(44);
  const dataBytes = samples.length * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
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
    /** Mixed WAV of the whole call, or null if nothing was captured. */
    finish() {
      const segs = [...clientSegs, ...agentSegs];
      if (!segs.length) return null;
      const total = Math.min(MAX_SECONDS * RATE, Math.max(...segs.map((s) => s.at + s.pcm.length)));
      const mix = new Int32Array(total);
      for (const s of segs) {
        const end = Math.min(total, s.at + s.pcm.length);
        for (let i = s.at; i < end; i++) mix[i] += s.pcm[i - s.at];
      }
      const out = new Int16Array(total);
      for (let i = 0; i < total; i++) out[i] = Math.max(-32768, Math.min(32767, mix[i]));
      return { wav: wavFromInt16(out), seconds: Math.round(total / RATE) };
    },
  };
}
