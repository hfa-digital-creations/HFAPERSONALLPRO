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
  /** How long to wait after the last real activity (a transcript or a
   * completed turn) before auto-ending the session. There's no wake word
   * to re-arm listening anymore (Phase 45 retired passive wake-word
   * listening — a Gemini Live connection is metered and capped at 15
   * minutes, a poor fit for an always-on background listener), so this is
   * deliberately more generous than the old hands-free session's 3s. */
  idleTimeoutMs?: number;
}

const DEFAULT_IDLE_TIMEOUT_MS = 30000;

/**
 * Owns one Gemini Live voice session end to end: mic capture, the
 * voice:* socket protocol (server/src/sockets/index.js), audio playback,
 * barge-in, and an idle auto-end. Replaces useWakeWordListener.ts +
 * useVoiceRecorder.ts's voice-input role — this is press-to-talk (no
 * passive wake-word listening), symmetric start/stop instead of a
 * multi-state wake/active/capturing machine, since Gemini Live's own
 * server-side VAD now handles turn-taking and interruption.
 */
export function useGeminiLiveVoice({ onTranscript, idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS }: UseGeminiLiveVoiceOptions = {}) {
  const [status, setStatus] = useState<LiveVoiceStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const captureRef = useRef<PcmCapture | null>(null);
  const playerRef = useRef<PcmPlayer | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(false);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  function resetIdleTimer(stop: () => void) {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(stop, idleTimeoutMs);
  }

  async function start(context?: VoiceContext) {
    const socket = getSocket();
    if (!socket || activeRef.current) return;

    activeRef.current = true;
    setError(null);
    setStatus('connecting');

    const player = createPcmPlayer((speaking) => setStatus((s) => (s === 'idle' ? s : speaking ? 'speaking' : 'listening')));
    playerRef.current = player;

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
    }
    stopRef.current = stop;

    function onAudioOut(base64Pcm16: string) {
      playerRef.current?.enqueue(base64Pcm16);
    }
    function onTranscriptEvent(turn: { role: 'user' | 'assistant'; text: string }) {
      onTranscriptRef.current?.(turn);
      resetIdleTimer(stop);
    }
    function onInterrupted() {
      playerRef.current?.clear();
    }
    function onTurnComplete() {
      resetIdleTimer(stop);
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
      resetIdleTimer(stop);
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
