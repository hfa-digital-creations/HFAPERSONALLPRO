import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { startVadMonitor, type VadMonitor } from '@/lib/vad';

const SEGMENT_MS = 4000;

// Two distinct silence windows, easy to conflate but serving different
// purposes: UTTERANCE_SILENCE_MS ends a single command's recording (how
// long a pause has to be before we consider the user done with *this*
// sentence); SESSION_TIMEOUT_MS ends the whole hands-free session (how
// long the user can go without saying anything at all before we drop back
// to low-power wake-word listening). The product spec only gives a number
// for the latter ("2-3 seconds... default 3").
const UTTERANCE_SILENCE_MS = 1000;
const DEFAULT_SESSION_TIMEOUT_MS = 3000;
const HEARTBEAT_MS = 250;
const MAX_UTTERANCE_MS = 20000;

// Starting point tuned by ear, not against real hardware in this
// environment — the RMS deviation (0-127 scale off the Web Audio API's
// byte time-domain data) that counts as "someone is talking" vs. room
// noise. Expect to recalibrate per-machine/mic.
const VAD_VOLUME_THRESHOLD = 12;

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

// whisper.cpp emits bracketed/parenthesized placeholder tokens instead of
// an empty string for a clip with no discernible speech — a plain
// `if (text)` check doesn't catch these since they're non-empty. Without
// this, a VAD false-trigger on room noise (RMS briefly over threshold,
// nothing actually said) gets transcribed to "[BLANK_AUDIO]" and dispatched
// as a real command — reproduced live during verification.
const NON_SPEECH_RE = /^[[(].*[\])]$/;

async function transcribe(blob: Blob): Promise<string> {
  const form = new FormData();
  form.append('audio', blob, 'segment.webm');
  const { data } = await api.post('/voice/transcribe', form);
  const text = (data.text || '').trim();
  return NON_SPEECH_RE.test(text) ? '' : text;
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
  /** Called the instant speech is detected during an active session — the
   * caller should stop any TTS audio it's playing. Safe to call when
   * nothing is playing. */
  onBargeIn?: () => void;
  /** Whether a previous command is still being processed/spoken. While
   * true, new speech is ignored rather than captured — avoids overlapping
   * recordings and keeps the session-idle countdown from running during
   * the (often 10s+) model round-trip. */
  isBusy?: () => boolean;
  /** Default 3000ms per the product spec; how long the session waits for
   * the next utterance after the assistant finishes before dropping back
   * to wake-word-only listening. */
  sessionTimeoutMs?: number;
}

export type WakeListenerState = 'idle' | 'listening' | 'awake' | 'active' | 'capturing';

/**
 * Continuous local wake-word detection (loops fixed clips through the
 * local whisper.cpp pipeline, plain substring match on the transcript —
 * not a dedicated tiny wake-word net like openWakeWord/Porcupine) that,
 * once the wake word is heard, opens a hands-free "active session": VAD
 * (server/../lib/vad.ts) gates recording so the user can give multiple
 * commands without repeating the wake word, and the session itself times
 * out back to passive listening after a few seconds of silence following
 * the assistant's last reply.
 */
export function useWakeWordListener({
  wakeWord,
  onCommand,
  onWake,
  onBargeIn,
  isBusy,
  sessionTimeoutMs = DEFAULT_SESSION_TIMEOUT_MS,
}: UseWakeWordListenerOptions) {
  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState<WakeListenerState>('idle');
  const [lastHeard, setLastHeard] = useState('');
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stopRequestedRef = useRef(false);

  // Refs so the running loop always sees the latest values without the
  // effect below re-running (and re-requesting the mic stream) on every
  // render just because these are fresh closures each time.
  const wakeWordRef = useRef(wakeWord);
  const onCommandRef = useRef(onCommand);
  const onWakeRef = useRef(onWake);
  const onBargeInRef = useRef(onBargeIn);
  const isBusyRef = useRef(isBusy);
  const sessionTimeoutRef = useRef(sessionTimeoutMs);
  wakeWordRef.current = wakeWord;
  onCommandRef.current = onCommand;
  onWakeRef.current = onWake;
  onBargeInRef.current = onBargeIn;
  isBusyRef.current = isBusy;
  sessionTimeoutRef.current = sessionTimeoutMs;

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    stopRequestedRef.current = false;
    setError(null);

    // --- Active session: VAD-gated multi-command listening ------------
    // Runs after the wake word fires. Resolves once the session should
    // end (silence >= sessionTimeoutMs with nothing in flight), so the
    // caller can drop back into the passive wake-word loop.
    function runActiveSession(stream: MediaStream): Promise<void> {
      return new Promise((resolveSession) => {
        setState('active');

        let recorder: MediaRecorder | null = null;
        let chunks: Blob[] = [];
        let maxUtteranceTimer: ReturnType<typeof setTimeout> | null = null;
        let lastActivityAt = Date.now();
        let wasBusy = isBusyRef.current?.() ?? false;
        let ended = false;
        // True from the moment a recording stops until its transcription
        // settles (dispatched or dropped) — without this, the idle-timeout
        // heartbeat below sees `recorder === null` during that gap and, if
        // the user happened to start talking close to the timeout edge,
        // can end the session mid-transcription and silently drop an
        // utterance that was actually captured.
        let awaitingTranscription = false;

        function endSession() {
          if (ended) return;
          ended = true;
          vad.stop();
          clearInterval(heartbeat);
          if (maxUtteranceTimer) clearTimeout(maxUtteranceTimer);
          if (recorder && recorder.state !== 'inactive') recorder.stop();
          resolveSession();
        }

        function startRecording() {
          const newRecorder = new MediaRecorder(stream);
          chunks = [];
          newRecorder.ondataavailable = (e) => {
            if (e.data.size > 0) chunks.push(e.data);
          };
          try {
            newRecorder.start();
          } catch {
            // A previous recorder on this stream can still be mid-teardown
            // in some browsers even after its own stop() resolved — the
            // awaitingTranscription guard on the caller is the primary
            // defense; this is a last-resort so a transient failure here
            // degrades to "missed one utterance" instead of an uncaught
            // exception inside the VAD's poll loop.
            return;
          }
          recorder = newRecorder;
          setState('capturing');
          maxUtteranceTimer = setTimeout(() => {
            if (recorder && recorder.state !== 'inactive') recorder.stop();
          }, MAX_UTTERANCE_MS);
        }

        async function finishRecording() {
          const finishedRecorder = recorder;
          if (!finishedRecorder) return;
          recorder = null;
          awaitingTranscription = true;
          if (maxUtteranceTimer) {
            clearTimeout(maxUtteranceTimer);
            maxUtteranceTimer = null;
          }

          try {
            const blob = await new Promise<Blob>((resolve) => {
              finishedRecorder.onstop = () =>
                resolve(new Blob(chunks, { type: finishedRecorder.mimeType || 'audio/webm' }));
              if (finishedRecorder.state !== 'inactive') finishedRecorder.stop();
              else resolve(new Blob(chunks, { type: finishedRecorder.mimeType || 'audio/webm' }));
            });

            if (ended) return;
            setState('active');

            const text = await transcribe(blob);
            if (ended) return;
            if (text) {
              setLastHeard(text);
              if (!isBusyRef.current?.()) {
                onCommandRef.current(text);
              }
            }
          } catch {
            // Transcription failed — stay in the session, just missed this utterance.
          } finally {
            awaitingTranscription = false;
            lastActivityAt = Date.now();
          }
        }

        const vad: VadMonitor = startVadMonitor(stream, {
          volumeThreshold: VAD_VOLUME_THRESHOLD,
          silenceMs: UTTERANCE_SILENCE_MS,
          onSpeechStart: () => {
            if (ended || isBusyRef.current?.()) return;
            onBargeInRef.current?.();
            // The awaitingTranscription check matters: without it, speech
            // detected while the previous utterance's recorder is still
            // mid-stop (stop() is async) can start a second MediaRecorder
            // on the same stream before the browser has released the
            // first, which throws NotSupportedError — reproduced during
            // verification with back-to-back synthesized utterances.
            if (!recorder && !awaitingTranscription) startRecording();
          },
          onSpeechEnd: () => {
            if (ended) return;
            finishRecording();
          },
        });

        // Polls rather than reacting to an event because isBusy() is a
        // plain getter (backed by Zustand state in the caller) — cheap
        // enough at 250ms, and simpler than wiring a "reply finished"
        // callback through the whole send/confirm/speak flow.
        const heartbeat = setInterval(() => {
          if (ended || stopRequestedRef.current) {
            endSession();
            return;
          }
          const busyNow = isBusyRef.current?.() ?? false;
          if (wasBusy && !busyNow) {
            // The assistant just finished (reply written, TTS starting) —
            // the "silence after the assistant finishes speaking" window
            // starts now, not whenever the request happened to be sent.
            lastActivityAt = Date.now();
          }
          wasBusy = busyNow;

          if (!recorder && !awaitingTranscription && !busyNow && Date.now() - lastActivityAt >= sessionTimeoutRef.current) {
            endSession();
          }
        }, HEARTBEAT_MS);
      });
    }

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
        }

        // Whether or not the wake word carried an immediate command, drop
        // into the active session — this is what lets every command after
        // the first skip re-saying "Hi Dude".
        await runActiveSession(stream);
        if (stopRequestedRef.current) break;
      }

      setState('idle');
    }

    navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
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
