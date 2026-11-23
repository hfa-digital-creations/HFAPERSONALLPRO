import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { startPcmCapture, type PcmCapture } from '@/lib/pcmCapture';
import { base64ToBytes, pcm16ToWavBase64 } from '@/lib/wav';
import { matchWakeWord } from '@/lib/voiceText';

// Fallback (non-Chromium browsers): short clips transcribed by Gemini.
const SEGMENT_MS = 2500;
const CAPTURE_SAMPLE_RATE = 16000;

// Minimal typing for the (webkit-prefixed) Web Speech API, which isn't in
// TypeScript's default DOM lib.
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function playChime(frequency = 880) {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
    osc.onended = () => ctx.close().catch(() => {});
  } catch {
    // Non-critical — a missing audio cue shouldn't break the flow.
  }
}

export type WakeListenerState = 'idle' | 'listening';

interface UseWakeWordListenerOptions {
  wakeWord: string;
  /** Fired when the wake name is heard. `remainder` is anything said in
   * the same breath ("Hey HFA, show me today's leads"), so the caller can
   * act on it straight away instead of greeting first. */
  onWake: (remainder: string) => void;
}

/**
 * Always-on wake-name detection. Prefers the browser's built-in speech
 * recognition (Chrome/Edge) — free and instant, so nothing is billed while
 * idling. Falls back to looping short clips through /ai/transcribe
 * (Gemini, never Wispr) where the Web Speech API is missing or blocked.
 * Detection only — AiWidget pauses this and hands the mic to the voice
 * agent once it fires.
 */
export function useWakeWordListener({ wakeWord, onWake }: UseWakeWordListenerOptions) {
  const [enabled, setEnabled] = useState(false);
  const [paused, setPaused] = useState(false);
  const [state, setState] = useState<WakeListenerState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [useClipFallback, setUseClipFallback] = useState(() => !getSpeechRecognition());
  const onWakeRef = useRef(onWake);
  onWakeRef.current = onWake;
  const wakeWordRef = useRef(wakeWord);
  wakeWordRef.current = wakeWord;

  // --- Primary: Web Speech API ---
  useEffect(() => {
    if (!enabled || paused || useClipFallback) return;
    const Ctor = getSpeechRecognition();
    if (!Ctor) {
      setUseClipFallback(true);
      return;
    }

    let stopped = false;
    let fired = false;
    let networkErrors = 0;
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-IN';

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (!result.isFinal) continue;
        const match = matchWakeWord(result[0].transcript, wakeWordRef.current);
        if (match && !fired) {
          fired = true;
          stopped = true;
          recognition.abort();
          playChime();
          onWakeRef.current(match.remainder);
          return;
        }
      }
    };
    recognition.onerror = (e) => {
      if (e.error === 'not-allowed') {
        setError("Microphone access was blocked — allow it in your browser's site settings and try again.");
        stopped = true;
        setEnabled(false);
      } else if (e.error === 'network' || e.error === 'service-not-allowed') {
        // e.g. Brave, or offline speech service — switch to clip mode.
        networkErrors += 1;
        if (networkErrors >= 2) {
          stopped = true;
          setUseClipFallback(true);
        }
      }
      // 'no-speech' / 'aborted' just restart via onend.
    };
    // Chrome ends continuous recognition every minute or so — keep it alive.
    recognition.onend = () => {
      if (stopped) return;
      setTimeout(() => {
        if (!stopped) {
          try {
            recognition.start();
          } catch {
            /* already started */
          }
        }
      }, 250);
    };

    setError(null);
    setState('listening');
    try {
      recognition.start();
    } catch {
      setUseClipFallback(true);
    }

    return () => {
      stopped = true;
      recognition.onend = null;
      recognition.abort();
      setState('idle');
    };
  }, [enabled, paused, useClipFallback]);

  // --- Fallback: Gemini-transcribed clips ---
  useEffect(() => {
    if (!enabled || paused || !useClipFallback) return;

    let cancelled = false;
    let byteChunks: Uint8Array[] = [];
    let capture: PcmCapture | null = null;
    let segmentTimer: ReturnType<typeof setInterval> | null = null;
    // Skip a tick while the previous transcription is still in flight so
    // slow responses can't stack up overlapping requests.
    let inFlight = false;

    async function flushSegment() {
      if (inFlight || byteChunks.length === 0) return;
      const chunksToSend = byteChunks;
      byteChunks = [];
      inFlight = true;
      try {
        const wavBase64 = pcm16ToWavBase64(chunksToSend, CAPTURE_SAMPLE_RATE);
        const { data } = await api.post('/ai/transcribe', { audio: wavBase64, purpose: 'wake' });
        const match = matchWakeWord(data.text || '', wakeWordRef.current);
        if (match && !cancelled) {
          playChime();
          onWakeRef.current(match.remainder);
        }
      } catch {
        // Transient network/API hiccup — skip this segment, keep listening.
      } finally {
        inFlight = false;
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
      setState('idle');
    };
  }, [enabled, paused, useClipFallback]);

  return {
    enabled,
    state,
    error,
    wakeWord,
    start: () => setEnabled(true),
    stop: () => setEnabled(false),
    pause: () => setPaused(true),
    resume: () => setPaused(false),
  };
}
