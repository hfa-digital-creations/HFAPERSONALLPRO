import { useEffect, useRef, useState } from 'react';
import { getSocket } from '@/lib/socket';
import { startPcmCapture, type PcmCapture } from '@/lib/pcmCapture';
import { createPcmPlayer, type PcmPlayer } from '@/lib/pcmPlayer';

export type LiveVoiceStatus = 'idle' | 'connecting' | 'listening' | 'speaking';

interface VoiceContext {
  route?: string;
  routeLabel?: string;
  entity?: { type: string; id: string; label?: string } | null;
}

interface UseGeminiLiveVoiceOptions {
  onTranscript?: (turn: { role: 'user' | 'assistant'; text: string }) => void;
  /** Called whenever an active session ends, for any reason (idle timeout,
   * error, or an explicit stop()) — the wake-word listener
   * (useWakeWordListener.ts) uses this to know when to resume its own
   * passive listening after handing the mic off for the active
   * conversation. */
  onEnd?: () => void;
  /** How long to wait after the last real activity (a transcript or a
   * completed turn) before auto-ending the session and — when this was a
   * wake-word-triggered session — dropping back to passive wake-word
   * listening. Matches the "2-3 seconds of silence ends the conversation"
   * product spec. */
  idleTimeoutMs?: number;
}

const DEFAULT_IDLE_TIMEOUT_MS = 2500;
// Generous one-time grace window for the very first response after
// connecting — covers the Live API WebSocket handshake + the greeting
// turn's generation time, which can comfortably exceed the 2.5s
// conversational idle window on its own. Only used once, before any audio
// has ever played in this session; every arm after that uses the tight
// idleTimeoutMs. Without this the session was closing itself before the
// greeting ever got a chance to start playing (confirmed live: the
// original code's initial arm used the same 2.5s window and was only
// saved by resetting on *any* transcript event, a side effect removed
// when the idle-timer-during-playback fix narrowed that reset to user
// speech only — this restores the grace period explicitly instead of
// depending on that coincidence).
const INITIAL_CONNECT_TIMEOUT_MS = 15000;

/**
 * Owns one Gemini Live voice session end to end: mic capture, the
 * voice:* socket protocol (server/src/sockets/index.js), audio playback,
 * barge-in, and an idle auto-end. Started either by useWakeWordListener.ts
 * detecting "Hi Dude" or by clicking the mic directly; symmetric start/
 * stop, since Gemini Live's own server-side VAD handles turn-taking and
 * interruption within the session itself.
 */
export function useGeminiLiveVoice({ onTranscript, onEnd, idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS }: UseGeminiLiveVoiceOptions = {}) {
  const [status, setStatus] = useState<LiveVoiceStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const captureRef = useRef<PcmCapture | null>(null);
  const playerRef = useRef<PcmPlayer | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(false);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  function resetIdleTimer(stop: () => void, timeoutMs = idleTimeoutMs) {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(stop, timeoutMs);
  }

  async function start(context?: VoiceContext) {
    const socket = getSocket();
    if (!socket || activeRef.current) return;

    activeRef.current = true;
    setError(null);
    setStatus('connecting');

    // Whether audio is actively coming out of the speaker right now — the
    // idle countdown must never run while this is true. It used to reset
    // (only) on turnComplete/transcript events, both of which fire when
    // the model *finishes generating*, not when playback actually
    // *finishes sounding* — pcmPlayer's queued chunks can keep playing for
    // several more seconds after that. For any reply longer than the
    // idle timeout, the session was closing itself mid-sentence or the
    // instant it stopped talking, leaving the user no real window to
    // reply (confirmed live: reported as "not listening and responding
    // after it speaks"). Gating on the player's own speaking state fixes
    // this at the source instead of just padding the timeout.
    let isSpeaking = false;

    function stop() {
      if (!activeRef.current) return;
      activeRef.current = false;
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      socket?.emit('voice:stop');
      captureRef.current?.stop();
      captureRef.current = null;
      playerRef.current?.close();
      playerRef.current = null;
      cleanupListeners();
      setStatus('idle');
      onEndRef.current?.();
    }
    stopRef.current = stop;

    // Only actually arms the countdown while nothing is audibly playing —
    // called from both the "just stopped speaking" transition and
    // turnComplete (a defensive second trigger for the rare turn that
    // produces no audio, e.g. tool-call-only steps), so neither path can
    // start the clock while the other says audio is still live.
    function armIdleTimerIfQuiet() {
      if (isSpeaking) return;
      resetIdleTimer(stop);
    }

    const player = createPcmPlayer((speaking) => {
      isSpeaking = speaking;
      setStatus((s) => (s === 'idle' ? s : speaking ? 'speaking' : 'listening'));
      if (speaking) {
        // Audio genuinely playing — a countdown armed before this chunk
        // started must not fire underneath it.
        if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      } else {
        // Playback just genuinely finished — this is the moment the "did
        // the user respond in time" window should start, not whenever the
        // model happened to finish generating.
        armIdleTimerIfQuiet();
      }
    });
    playerRef.current = player;

    function onAudioOut(base64Pcm16: string) {
      playerRef.current?.enqueue(base64Pcm16);
    }
    function onTranscriptEvent(turn: { role: 'user' | 'assistant'; text: string }) {
      onTranscriptRef.current?.(turn);
      // Real user speech should always refresh the countdown immediately,
      // even mid-playback (barge-in already clears playback via
      // onInterrupted below, but this covers the gap before that lands).
      if (turn.role === 'user') resetIdleTimer(stop);
    }
    function onInterrupted() {
      playerRef.current?.clear();
    }
    function onTurnComplete() {
      armIdleTimerIfQuiet();
    }
    function onSessionEnded() {
      stop();
    }
    function onVoiceError(message: string) {
      setError(message || 'Voice session error.');
      stop();
    }

    function cleanupListeners() {
      socket?.off('voice:audio-out', onAudioOut);
      socket?.off('voice:transcript', onTranscriptEvent);
      socket?.off('voice:interrupted', onInterrupted);
      socket?.off('voice:turn-complete', onTurnComplete);
      socket?.off('voice:session-ended', onSessionEnded);
      socket?.off('voice:error', onVoiceError);
    }

    socket.on('voice:audio-out', onAudioOut);
    socket.on('voice:transcript', onTranscriptEvent);
    socket.on('voice:interrupted', onInterrupted);
    socket.on('voice:turn-complete', onTurnComplete);
    socket.on('voice:session-ended', onSessionEnded);
    socket.on('voice:error', onVoiceError);

    try {
      const capture = await startPcmCapture((chunk) => socket.emit('voice:audio-in', chunk));
      captureRef.current = capture;
      socket.emit('voice:start', { context });
      setStatus('listening');
      resetIdleTimer(stop, INITIAL_CONNECT_TIMEOUT_MS);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not access the microphone.');
      stop();
    }
  }

  const stopRef = useRef<() => void>(() => {});

  useEffect(() => {
    return () => stopRef.current();
  }, []);

  return {
    status,
    error,
    isActive: status !== 'idle',
    start,
    stop: () => stopRef.current(),
  };
}
