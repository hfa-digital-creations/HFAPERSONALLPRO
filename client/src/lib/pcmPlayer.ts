// Gapless playback for Gemini Live's audio output: PCM16 mono @24kHz,
// arriving as base64 chunks. Replaces audioQueue.ts (which queued discrete
// WAV Blobs through <audio> elements, one per TTS sentence) — Live API
// streams raw PCM continuously, and scheduling AudioBufferSourceNodes
// back-to-back via the Web Audio API avoids per-chunk playback gaps/clicks
// that a new <audio> element per chunk would introduce.
const SAMPLE_RATE = 24000;

function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Int16Array(bytes.buffer);
}

function int16ToAudioBuffer(context: AudioContext, int16: Int16Array): AudioBuffer {
  const buffer = context.createBuffer(1, int16.length, SAMPLE_RATE);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < int16.length; i++) channel[i] = int16[i] / 0x8000;
  return buffer;
}

export interface PcmPlayer {
  enqueue: (base64Pcm16: string) => void;
  clear: () => void;
  close: () => void;
}

export function createPcmPlayer(onSpeakingChange: (speaking: boolean) => void): PcmPlayer {
  const context = new AudioContext();
  let nextStartTime = 0;
  let activeSources: AudioBufferSourceNode[] = [];

  function enqueue(base64Pcm16: string) {
    if (context.state === 'suspended') void context.resume();
    const int16 = base64ToInt16(base64Pcm16);
    if (int16.length === 0) return;
    const buffer = int16ToAudioBuffer(context, int16);

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);

    const startAt = Math.max(context.currentTime, nextStartTime);
    source.start(startAt);
    nextStartTime = startAt + buffer.duration;

    onSpeakingChange(true);
    activeSources.push(source);
    source.onended = () => {
      activeSources = activeSources.filter((s) => s !== source);
      if (activeSources.length === 0) onSpeakingChange(false);
    };
  }

  // Called on barge-in (Gemini's own server-side VAD detected the user
  // interrupting) — every scheduled/playing source must stop immediately,
  // not just the current one, or already-buffered future chunks would
  // keep playing right through the interruption.
  function clear() {
    for (const source of activeSources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Already stopped/ended — harmless.
      }
    }
    activeSources = [];
    nextStartTime = context.currentTime;
    onSpeakingChange(false);
  }

  function close() {
    clear();
    context.close().catch(() => {});
  }

  return { enqueue, clear, close };
}
