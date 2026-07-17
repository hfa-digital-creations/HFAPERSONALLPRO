import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { startPcmCapture, type PcmCapture } from '@/lib/pcmCapture';
import { base64ToBytes, pcm16ToWavBase64 } from '@/lib/wav';

const WAKE_WORD = 'Hi Dude';
const SEGMENT_MS = 4000;
const CAPTURE_SAMPLE_RATE = 16000;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:'"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function playChime() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // Non-critical — a missing audio cue shouldn't break the flow.
  }
}

export type WakeListenerState = 'idle' | 'listening';

interface UseWakeWordListenerOptions {
  /** Called the instant the wake word is heard. The caller is expected to
   * pause() this listener (handing the mic off to the active Gemini Live
   * session) and start that session — this hook doesn't own that
   * transition itself, AiWidget.tsx orchestrates it. */
  onWake: () => void;
}

/**
 * Cheap, continuous passive wake-word detection: loops fixed ~4s PCM16
 * clips through Gemini's regular (non-Live) API for one-shot transcription
 * and does plain substring matching against "Hi Dude" — deliberately not a
 * Gemini Live connection, which is metered per-minute and capped at 15
 * minutes, a poor fit for something meant to run in the background
 * indefinitely. Once the wake word fires, the caller hands off to a Live
 * session (useGeminiLiveVoice) for the actual multi-command conversation;
 * this hook's job ends at detection.
 */
export function useWakeWordListener({ onWake }: UseWakeWordListenerOptions) {
  const [enabled, setEnabled] = useState(false);
  const [paused, setPaused] = useState(false);
  const [state, setState] = useState<WakeListenerState>('idle');
  const [error, setError] = useState<string | null>(null);
  const onWakeRef = useRef(onWake);
  onWakeRef.current = onWake;

  useEffect(() => {
    if (!enabled || paused) {
      setState('idle');
      return;
    }

    let cancelled = false;
    let byteChunks: Uint8Array[] = [];
    let capture: PcmCapture | null = null;
    let segmentTimer: ReturnType<typeof setInterval> | null = null;

    async function flushSegment() {
      if (byteChunks.length === 0) return;
      const chunksToSend = byteChunks;
      byteChunks = [];
      try {
        const wavBase64 = pcm16ToWavBase64(chunksToSend, CAPTURE_SAMPLE_RATE);
        const { data } = await api.post('/ai/transcribe', { audio: wavBase64 });
        const text = normalize(data.text || '');
        if (text && text.includes(normalize(WAKE_WORD))) {
          playChime();
          onWakeRef.current();
        }
      } catch {
        // Transient network/API hiccup — skip this segment, keep listening.
      }
    }

    (async () => {
      setState('listening');
      setError(null);
      try {
        capture = await startPcmCapture((base64Chunk) => {
          byteChunks.push(base64ToBytes(base64Chunk));
        });
        if (cancelled) {
          capture.stop();
          return;
        }
        segmentTimer = setInterval(flushSegment, SEGMENT_MS);
      } catch (err) {
        setError(
          err instanceof Error && err.name === 'NotAllowedError'
            ? "Microphone access was blocked — allow it in your browser's site settings and try again."
            : `Could not access the microphone: ${err instanceof Error ? err.message : err}`
        );
        setEnabled(false);
      }
    })();

    return () => {
      cancelled = true;
      if (segmentTimer) clearInterval(segmentTimer);
      capture?.stop();
    };
  }, [enabled, paused]);

  return {
    enabled,
    state,
    error,
    wakeWord: WAKE_WORD,
    start: () => setEnabled(true),
    stop: () => setEnabled(false),
    pause: () => setPaused(true),
    resume: () => setPaused(false),
  };
}
