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
      onEndRef.current?.();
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
