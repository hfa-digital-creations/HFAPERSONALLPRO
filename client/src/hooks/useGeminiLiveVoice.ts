import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { getSocket } from '@/lib/socket';
import { startPcmCapture, type PcmCapture } from '@/lib/pcmCapture';
import { createPcmPlayer, type PcmPlayer } from '@/lib/pcmPlayer';
import { isEndOfConversation } from '@/lib/voiceText';

export type LiveVoiceStatus = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking';
export type VoiceLanguage = 'ta' | 'en' | 'auto';

interface VoiceContext {
  route?: string;
  routeLabel?: string;
  entity?: { type: string; id: string; label?: string } | null;
}

export interface VoiceToolResult {
  toolName: string;
  content?: string;
  meta?: Record<string, unknown>;
}

interface UseGeminiLiveVoiceOptions {
  /** Streaming captions — fragments of words as they're heard/spoken. */
  onTranscript?: (turn: { role: 'user' | 'assistant'; text: string }) => void;
  onToolResult?: (result: VoiceToolResult) => void;
  /** The server saved this session's transcript under this conversation id. */
  onConversation?: (conversationId: string) => void;
  /** Fires when a session ends for any reason, so wake listening can resume. */
  onEnd?: () => void;
  /** Use a different socket (e.g. the public /sales-call namespace). Defaults to the app socket. */
  socket?: () => Socket | null;
  /** Silence before the session hangs up on its own. */
  idleTimeoutMs?: number;
}

// A real conversation, not a walkie-talkie: stays open while you think.
// Only a long stretch with nobody talking ends it.
const IDLE_TIMEOUT_MS = 45000;
const CONNECT_TIMEOUT_MS = 15000;

function rmsOfBase64Pcm16(base64: string): number {
  const binary = atob(base64);
  const n = Math.floor(binary.length / 2);
  if (n === 0) return 0;
  let sum = 0;
  // Sample every 4th frame — plenty for a level meter.
  let count = 0;
  for (let i = 0; i < n; i += 4) {
    let v = binary.charCodeAt(i * 2) | (binary.charCodeAt(i * 2 + 1) << 8);
    if (v >= 0x8000) v -= 0x10000;
    const s = v / 0x8000;
    sum += s * s;
    count++;
  }
  return Math.sqrt(sum / count);
}

/**
 * One realtime voice conversation over Gemini Live (speech in, speech out,
 * ~0.6s to first audio): mic capture -> voice:* socket protocol
 * (server/src/sockets/index.js) -> audio playback, with server-side
 * barge-in, on-screen confirmation for actions that change data, and
 * live mic/voice levels for the visualizer.
 */
export function useGeminiLiveVoice({
  onTranscript,
  onToolResult,
  onConversation,
  onEnd,
  socket: socketGetter,
  idleTimeoutMs = IDLE_TIMEOUT_MS,
}: UseGeminiLiveVoiceOptions = {}) {
  const resolveSocket = () => (socketGetter ? socketGetter() : getSocket());
  const [status, setStatus] = useState<LiveVoiceStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [userCaption, setUserCaption] = useState('');
  const [assistantCaption, setAssistantCaption] = useState('');
  const [pendingConfirmation, setPendingConfirmation] = useState<string | null>(null);

  /** 0..1, read by the visualizer every animation frame (no re-renders). */
  const inputLevelRef = useRef(0);
  const outputLevelRef = useRef(0);

  const callbacksRef = useRef({ onTranscript, onToolResult, onConversation, onEnd });
  callbacksRef.current = { onTranscript, onToolResult, onConversation, onEnd };
  const mutedRef = useRef(false);
  const stopRef = useRef<() => void>(() => {});
  const activeRef = useRef(false);

  async function start(opts: { context?: VoiceContext; language?: VoiceLanguage; initialCommand?: string } = {}) {
    const socket = resolveSocket();
    if (!socket || activeRef.current) return;
    activeRef.current = true;
    setError(null);
    setStatus('connecting');
    setUserCaption('');
    setAssistantCaption('');
    setPendingConfirmation(null);

    let capture: PcmCapture | null = null;
    let player: PcmPlayer | null = null;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let isSpeaking = false;
    let userTurnText = '';
    let endAfterReply = false;
    // Captions reset per turn: the next words from a speaker after the
    // other one spoke start a fresh caption.
    let lastCaptionRole: 'user' | 'assistant' | null = null;

    const armIdle = (ms = idleTimeoutMs) => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(stop, ms);
    };

    function stop() {
      if (!activeRef.current) return;
      activeRef.current = false;
      if (idleTimer) clearTimeout(idleTimer);
      socket?.emit('voice:stop');
      capture?.stop();
      player?.close();
      cleanupListeners();
      inputLevelRef.current = 0;
      outputLevelRef.current = 0;
      setPendingConfirmation(null);
      setStatus('idle');
      callbacksRef.current.onEnd?.();
    }
    stopRef.current = stop;

    player = createPcmPlayer((speaking) => {
      isSpeaking = speaking;
      if (!activeRef.current) return;
      setStatus(speaking ? 'speaking' : 'listening');
      if (speaking) {
        if (idleTimer) clearTimeout(idleTimer);
      } else {
        outputLevelRef.current = 0;
        if (endAfterReply) setTimeout(stop, 300);
        else armIdle();
      }
    });

    function onReady() {
      setStatus((s) => (s === 'connecting' ? 'listening' : s));
      armIdle(CONNECT_TIMEOUT_MS);
    }
    function onAudioOut(base64Pcm16: string) {
      player?.enqueue(base64Pcm16);
      outputLevelRef.current = Math.min(1, rmsOfBase64Pcm16(base64Pcm16) * 4);
    }
    function onTranscriptEvent(turn: { role: 'user' | 'assistant'; text: string }) {
      callbacksRef.current.onTranscript?.(turn);
      if (turn.role === 'user') {
        if (lastCaptionRole !== 'user') {
          userTurnText = '';
          setUserCaption('');
        }
        userTurnText += turn.text;
        setUserCaption(userTurnText.trim());
        armIdle();
      } else {
        if (lastCaptionRole !== 'assistant') setAssistantCaption('');
        setAssistantCaption((c) => (c + turn.text).trimStart());
      }
      lastCaptionRole = turn.role;
    }
    function onInterrupted() {
      // You started talking over it — cut its audio immediately.
      player?.clear();
      outputLevelRef.current = 0;
    }
    function onThinking() {
      if (!isSpeaking) setStatus('thinking');
    }
    function onTurnComplete() {
      // "Thanks, that's all" / "போதும்" -> let it say bye, then hang up.
      if (userTurnText && isEndOfConversation(userTurnText)) endAfterReply = true;
      if (!isSpeaking) {
        if (endAfterReply) stop();
        else armIdle();
      }
    }
    function onToolResultEvent(result: VoiceToolResult) {
      callbacksRef.current.onToolResult?.(result);
    }
    function onConfirmRequest(req: { summary: string }) {
      setPendingConfirmation(req.summary);
    }
    function onConfirmResolved() {
      setPendingConfirmation(null);
    }
    function onConversationEvent(payload: { conversationId: string }) {
      callbacksRef.current.onConversation?.(payload.conversationId);
    }
    function onSessionEnded() {
      stop();
    }
    function onVoiceError(message: string) {
      setError(
        /quota|429|RESOURCE_EXHAUSTED/i.test(message || '')
          ? 'The voice service is out of quota right now. Please try again in a little while.'
          : message || 'Voice session error.'
      );
      stop();
    }

    const handlers: [string, (...args: never[]) => void][] = [
      ['voice:ready', onReady],
      ['voice:audio-out', onAudioOut],
      ['voice:transcript', onTranscriptEvent],
      ['voice:interrupted', onInterrupted],
      ['voice:thinking', onThinking],
      ['voice:turn-complete', onTurnComplete],
      ['voice:tool-result', onToolResultEvent],
      ['voice:confirm-request', onConfirmRequest],
      ['voice:confirm-resolved', onConfirmResolved],
      ['voice:conversation', onConversationEvent],
      ['voice:session-ended', onSessionEnded],
      ['voice:error', onVoiceError],
    ];
    function cleanupListeners() {
      for (const [event, fn] of handlers) socket?.off(event, fn as never);
    }
    for (const [event, fn] of handlers) socket.on(event, fn as never);

    // Open the Gemini connection and the mic in parallel — mic startup
    // shouldn't add to the time before the greeting starts playing.
    socket.emit('voice:start', {
      context: opts.context,
      language: opts.language || 'ta',
      initialCommand: opts.initialCommand || undefined,
    });
    armIdle(CONNECT_TIMEOUT_MS);

    try {
      capture = await startPcmCapture((chunk) => {
        if (mutedRef.current) {
          inputLevelRef.current = 0;
          return;
        }
        inputLevelRef.current = Math.min(1, rmsOfBase64Pcm16(chunk) * 6);
        socket.emit('voice:audio-in', chunk);
      });
      if (!activeRef.current) capture.stop();
    } catch (err) {
      setError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? "Microphone access was blocked — allow it in your browser's site settings and try again."
          : err instanceof Error
            ? err.message
            : 'Could not access the microphone.'
      );
      stop();
    }
  }

  useEffect(() => () => stopRef.current(), []);

  function toggleMute() {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
  }

  function confirm(approved: boolean) {
    resolveSocket()?.emit('voice:confirm', { approved });
    setPendingConfirmation(null);
  }

  return {
    status,
    error,
    muted,
    userCaption,
    assistantCaption,
    pendingConfirmation,
    inputLevelRef,
    outputLevelRef,
    isActive: status !== 'idle',
    start,
    stop: () => stopRef.current(),
    toggleMute,
    confirm,
  };
}
