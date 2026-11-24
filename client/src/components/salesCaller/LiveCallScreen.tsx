import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import clsx from 'clsx';
import { useGeminiLiveVoice } from '@/hooks/useGeminiLiveVoice';
import { VoiceOrb } from '@/components/ai/VoiceModeOverlay';

const STATUS_TEXT = {
  idle: '',
  connecting: 'Connecting…',
  listening: 'Listening',
  thinking: 'One moment…',
  speaking: 'Speaking',
} as const;

function formatClock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * A phone-call style screen for one AI sales call: tap to call, a live
 * timer, the voice orb, captions, mute and hang up. Talks to the
 * /sales-call socket namespace with the call-link token, so the same
 * screen serves an admin's practice call and a client's real one.
 */
export function LiveCallScreen({
  callToken,
  agentName,
  organizationName,
  subtitle,
  showCaptions = true,
  onEnded,
}: {
  callToken: string;
  agentName: string;
  organizationName?: string | null;
  subtitle?: string;
  showCaptions?: boolean;
  onEnded?: () => void;
}) {
  const socketRef = useRef<Socket | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [ended, setEnded] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const voice = useGeminiLiveVoice({
    socket: () => socketRef.current,
    // A real call shouldn't hang up while the client thinks.
    idleTimeoutMs: 90000,
    onEnd: () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setEnded(true);
      onEnded?.();
    },
  });

  useEffect(() => {
    if (!voice.isActive || voice.status === 'connecting') return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [voice.isActive, voice.status]);

  useEffect(() => () => {
    socketRef.current?.disconnect();
  }, []);

  function startCall() {
    setEnded(false);
    setSeconds(0);
    setConnectError(null);
    const socket = io(`${import.meta.env.VITE_SOCKET_URL || window.location.origin}/sales-call`, {
      auth: { callToken },
      transports: ['websocket'],
    });
    socketRef.current = socket;
    socket.on('connect_error', (err) => {
      socket.disconnect();
      socketRef.current = null;
      setConnectError(err.message || 'Could not connect the call.');
    });
    // Start once connected so the voice:start event isn't lost.
    socket.once('connect', () => void voice.start());
  }

  const active = voice.isActive;

  return (
    <div className="flex w-full flex-col items-center gap-6 text-center">
      <div>
        <p className="text-lg font-semibold text-slate-100">{agentName}</p>
        {organizationName && <p className="text-sm text-slate-400">{organizationName}</p>}
        <p className="mt-1 h-5 text-sm text-slate-400">
          {active ? (
            voice.status === 'connecting' ? 'Connecting…' : <>{formatClock(seconds)} · {STATUS_TEXT[voice.status]}</>
          ) : ended ? (
            `Call ended${seconds ? ` · ${formatClock(seconds)}` : ''}`
          ) : (
            subtitle
          )}
        </p>
      </div>

      <div className="flex h-48 items-center justify-center">
        {active ? (
          <VoiceOrb status={voice.status} size={150} inputLevelRef={voice.inputLevelRef} outputLevelRef={voice.outputLevelRef} />
        ) : (
          <div className="flex h-32 w-32 items-center justify-center rounded-full bg-accent/15 text-4xl font-bold text-accent-hover">
            {agentName.charAt(0).toUpperCase()}
          </div>
        )}
      </div>

      {showCaptions && active && (
        <div className="min-h-[4.5rem] w-full max-w-md space-y-1 px-2 text-sm">
          {voice.userCaption && <p className="text-slate-400">“{voice.userCaption}”</p>}
          {voice.assistantCaption && <p className="text-slate-100">{voice.assistantCaption}</p>}
        </div>
      )}

      {(voice.error || connectError) && <p className="max-w-sm text-sm text-red-400">{voice.error || connectError}</p>}

      <div className="flex items-center gap-6">
        {active ? (
          <>
            <button
              type="button"
              onClick={voice.toggleMute}
              aria-label={voice.muted ? 'Unmute' : 'Mute'}
              className={clsx(
                'flex h-14 w-14 items-center justify-center rounded-full border transition-colors',
                voice.muted ? 'border-amber-500 bg-amber-500/20 text-amber-300' : 'border-surface-border bg-surface-raised text-slate-200'
              )}
            >
              {voice.muted ? <MicOff size={22} /> : <Mic size={22} />}
            </button>
            <button
              type="button"
              onClick={voice.stop}
              aria-label="Hang up"
              className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition-colors hover:bg-red-500"
            >
              <PhoneOff size={26} />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={startCall}
            aria-label="Start call"
            className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg transition-colors hover:bg-emerald-500"
          >
            <Phone size={26} />
          </button>
        )}
      </div>
    </div>
  );
}
