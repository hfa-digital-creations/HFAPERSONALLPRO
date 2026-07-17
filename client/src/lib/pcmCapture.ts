// Continuous mic capture for Gemini Live voice sessions: downsamples to
// 16kHz mono, converts Float32 samples to little-endian Int16 PCM, and
// hands base64-encoded chunks to the caller roughly every 200ms. Replaces
// useVoiceRecorder.ts's MediaRecorder+webm-blob approach for the voice
// path — Live API wants raw PCM16@16kHz, not an encoded container format.
//
// Uses an AudioWorkletNode (runs off the main thread) rather than the
// deprecated ScriptProcessorNode. The worklet module is created inline via
// a Blob URL so this stays a single self-contained file, matching this
// codebase's existing preference for plain browser APIs over new
// dependencies (vad.ts, audioQueue.ts).
const WORKLET_SOURCE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0]) {
      this.port.postMessage(input[0].slice());
    }
    return true;
  }
}
registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
`;

const TARGET_SAMPLE_RATE = 16000;
const CHUNK_MS = 200;

function floatTo16BitPCM(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function downsample(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return samples;
  const ratio = fromRate / toRate;
  const outLength = Math.round(samples.length / ratio);
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    out[i] = samples[Math.floor(i * ratio)];
  }
  return out;
}

function toBase64(int16: Int16Array): string {
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export interface PcmCapture {
  stop: () => void;
}

export async function startPcmCapture(onChunk: (base64Pcm16: string) => void): Promise<PcmCapture> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const context = new AudioContext();
  const workletUrl = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'application/javascript' }));
  await context.audioWorklet.addModule(workletUrl);
  URL.revokeObjectURL(workletUrl);

  const source = context.createMediaStreamSource(stream);
  const worklet = new AudioWorkletNode(context, 'pcm-capture-processor');

  let buffer: number[] = [];
  const samplesPerChunk = (TARGET_SAMPLE_RATE * CHUNK_MS) / 1000;

  worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
    const downsampled = downsample(event.data, context.sampleRate, TARGET_SAMPLE_RATE);
    buffer.push(...downsampled);
    while (buffer.length >= samplesPerChunk) {
      const chunk = buffer.slice(0, samplesPerChunk);
      buffer = buffer.slice(samplesPerChunk);
      onChunk(toBase64(floatTo16BitPCM(Float32Array.from(chunk))));
    }
  };

  source.connect(worklet);

  return {
    stop() {
      worklet.port.onmessage = null;
      source.disconnect();
      worklet.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      context.close().catch(() => {});
    },
  };
}
