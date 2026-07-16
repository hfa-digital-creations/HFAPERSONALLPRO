// Lightweight energy-based voice activity detector — not a trained model,
// just RMS amplitude thresholding over the Web Audio API's time-domain
// data. Good enough to tell "someone is talking" from "silence" without a
// new dependency, at the cost of being sensitive to mic gain/room noise;
// `volumeThreshold` is a starting point tuned by ear, not measured against
// real hardware in this environment, and will likely need recalibrating
// per-machine (see the AiWidget wiring for how to override it).
export interface VadMonitorOptions {
  /** RMS deviation (0-127 scale) above which audio counts as "speech". */
  volumeThreshold: number;
  /** How long continuous audio must exceed the threshold to fire onSpeechStart. */
  minSpeechMs?: number;
  /** How long continuous silence after speech must last to fire onSpeechEnd. */
  silenceMs: number;
  pollIntervalMs?: number;
  onSpeechStart: () => void;
  onSpeechEnd: () => void;
}

export interface VadMonitor {
  stop: () => void;
}

/**
 * Runs for as long as `stop()` hasn't been called, repeatedly firing
 * onSpeechStart/onSpeechEnd as the stream transitions between talking and
 * quiet — not a one-shot "record one utterance" helper. Callers build
 * utterance capture (start a MediaRecorder on onSpeechStart, stop it on
 * onSpeechEnd) and barge-in (treat onSpeechStart as "stop any TTS
 * playback") on top of these same two events.
 */
export function startVadMonitor(stream: MediaStream, options: VadMonitorOptions): VadMonitor {
  const pollMs = options.pollIntervalMs ?? 100;
  const minSpeechMs = options.minSpeechMs ?? 150;

  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const data = new Uint8Array(analyser.frequencyBinCount);

  let speaking = false;
  let aboveThresholdSinceMs: number | null = null;
  let silenceSinceMs: number | null = null;

  const interval = setInterval(() => {
    analyser.getByteTimeDomainData(data);
    let sumSquares = 0;
    for (let i = 0; i < data.length; i++) {
      const deviation = data[i] - 128;
      sumSquares += deviation * deviation;
    }
    const rms = Math.sqrt(sumSquares / data.length);
    const now = Date.now();

    if (rms > options.volumeThreshold) {
      silenceSinceMs = null;
      if (!speaking) {
        if (aboveThresholdSinceMs === null) aboveThresholdSinceMs = now;
        else if (now - aboveThresholdSinceMs >= minSpeechMs) {
          speaking = true;
          aboveThresholdSinceMs = null;
          options.onSpeechStart();
        }
      }
    } else {
      aboveThresholdSinceMs = null;
      if (speaking) {
        if (silenceSinceMs === null) silenceSinceMs = now;
        else if (now - silenceSinceMs >= options.silenceMs) {
          speaking = false;
          silenceSinceMs = null;
          options.onSpeechEnd();
        }
      }
    }
  }, pollMs);

  return {
    stop: () => {
      clearInterval(interval);
      try {
        source.disconnect();
      } catch {
        // Already disconnected — harmless.
      }
      ctx.close().catch(() => {});
    },
  };
}
