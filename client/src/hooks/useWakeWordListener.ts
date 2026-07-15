import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

const SEGMENT_MS = 4000;
const COMMAND_MS = 6000;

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

async function recordSegment(stream: MediaStream, durationMs: number): Promise<Blob> {
  return new Promise((resolve) => {
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
    recorder.start();
    setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop();
    }, durationMs);
  });
}

async function transcribe(blob: Blob): Promise<string> {
  const form = new FormData();
  form.append('audio', blob, 'segment.webm');
  const { data } = await api.post('/voice/transcribe', form);
  return (data.text || '').trim();
}

// Strips punctuation and collapses whitespace so minor transcription
// variance ("Hi, dude!" / "hi  dude") still matches a plain "Hi Dude"
// wake phrase — whisper.cpp's base.en model isn't perfectly consistent
// about punctuation, especially on a real mic vs. clean synthesized audio.
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:'"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface UseWakeWordListenerOptions {
  wakeWord: string;
  onCommand: (text: string) => void;
  onWake?: () => void;
}

/**
 * Continuous local wake-word detection. Not a dedicated tiny wake-word net
 * (openWakeWord/Porcupine) — it loops fixed-length clips through the same
 * local whisper.cpp pipeline used for push-to-talk and does plain substring
 * matching on the transcript. That's the only approach that trivially
 * supports an arbitrary user-chosen phrase ("Hi Dude") without training or
 * an external model per-phrase, at the cost of running STT continuously
 * (real, sustained CPU use) rather than a lightweight always-on detector.
 */
export function useWakeWordListener({ wakeWord, onCommand, onWake }: UseWakeWordListenerOptions) {
  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState<'idle' | 'listening' | 'awake' | 'capturing'>('idle');
  const [lastHeard, setLastHeard] = useState('');
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stopRequestedRef = useRef(false);

  // Refs so the running loop always sees the latest values without the
  // effect below re-running (and re-requesting the mic stream) on every
  // render just because onCommand/onWake are fresh closures each time.
  const wakeWordRef = useRef(wakeWord);
  const onCommandRef = useRef(onCommand);
  const onWakeRef = useRef(onWake);
  wakeWordRef.current = wakeWord;
  onCommandRef.current = onCommand;
  onWakeRef.current = onWake;

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    stopRequestedRef.current = false;
    setError(null);

    async function runLoop(stream: MediaStream) {
      while (!stopRequestedRef.current) {
        setState('listening');
        const segment = await recordSegment(stream, SEGMENT_MS);
        if (stopRequestedRef.current) break;

        let text = '';
        try {
          text = await transcribe(segment);
        } catch {
          continue;
        }
        if (stopRequestedRef.current) break;
        if (text) setLastHeard(text);

        const normalizedText = normalize(text);
        const normalizedWake = normalize(wakeWordRef.current);
        const wakeIndex = normalizedText.indexOf(normalizedWake);
        if (wakeIndex === -1) continue;

        onWakeRef.current?.();
        playChime();
        setState('awake');

        const remainder = normalizedText.slice(wakeIndex + normalizedWake.length).trim();
        if (remainder.length > 2) {
          onCommandRef.current(remainder);
          continue;
        }

        // Wake word alone — capture a dedicated follow-up segment for the command.
        setState('capturing');
        const commandSegment = await recordSegment(stream, COMMAND_MS);
        if (stopRequestedRef.current) break;
        try {
          const commandText = await transcribe(commandSegment);
          if (commandText) {
            setLastHeard(commandText);
            onCommandRef.current(commandText);
          }
        } catch {
          // Skip — back to listening.
        }
      }

      setState('idle');
    }

    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        runLoop(stream);
      })
      .catch((err) => {
        setError(
          err?.name === 'NotAllowedError'
            ? 'Microphone access was blocked — allow it in your browser\'s site settings and try again.'
            : `Could not access the microphone: ${err?.message || err}`
        );
        setEnabled(false);
      });

    return () => {
      cancelled = true;
      stopRequestedRef.current = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setState('idle');
    };
  }, [enabled]);

  return {
    enabled,
    state,
    lastHeard,
    error,
    start: () => setEnabled(true),
    stop: () => setEnabled(false),
  };
}
