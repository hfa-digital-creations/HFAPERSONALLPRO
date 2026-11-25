import { type MutableRefObject, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import {
  Lock,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneOff,
  Radio,
  ShieldCheck,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useGeminiLiveVoice, type LiveVoiceStatus } from '@/hooks/useGeminiLiveVoice';

interface PublicCall {
  agentName: string;
  organizationName: string | null;
  clientName: string | null;
  language: 'ta' | 'en' | 'auto';
}

/* ─── Advanced Orange LED & Phone Call Keyframes ─── */
const LED_CALL_STYLES = `
  @keyframes ledSpin {
    to { transform: rotate(360deg); }
  }
  @keyframes ledReverseSpin {
    to { transform: rotate(-360deg); }
  }
  @keyframes ringRipple {
    0%   { transform: scale(0.88); opacity: 0.75; }
    100% { transform: scale(1.75); opacity: 0; }
  }
  @keyframes phoneShake {
    0%, 100% { transform: rotate(0deg); }
    10% { transform: rotate(-14deg); }
    20% { transform: rotate(14deg); }
    30% { transform: rotate(-12deg); }
    40% { transform: rotate(12deg); }
    50% { transform: rotate(-6deg); }
    60% { transform: rotate(6deg); }
    70%, 100% { transform: rotate(0deg); }
  }
  @keyframes answerPulse {
    0%, 100% {
      transform: scale(1);
      box-shadow: 0 0 0 0 rgba(255, 115, 0, 0.7), 0 0 32px 6px rgba(255, 95, 0, 0.45);
    }
    50% {
      transform: scale(1.06);
      box-shadow: 0 0 0 14px rgba(255, 115, 0, 0), 0 0 46px 10px rgba(255, 140, 0, 0.65);
    }
  }
  @keyframes ledBorderFlow {
    0%, 100% {
      box-shadow:
        0 0 28px 2px rgba(255, 102, 0, 0.28),
        0 0 80px 8px rgba(255, 68, 0, 0.14),
        inset 0 0 24px rgba(255, 115, 0, 0.06);
    }
    50% {
      box-shadow:
        0 0 42px 5px rgba(255, 136, 0, 0.45),
        0 0 110px 16px rgba(255, 85, 0, 0.22),
        inset 0 0 34px rgba(255, 136, 0, 0.11);
    }
  }
  @keyframes shimmerText {
    0%   { background-position: -200% center; }
    100% { background-position:  200% center; }
  }
  @keyframes emberRise {
    0%   { transform: translateY(0) scale(0.5); opacity: 0; }
    15%  { opacity: 0.7; }
    85%  { opacity: 0.35; }
    100% { transform: translateY(-110px) scale(1.35); opacity: 0; }
  }
  @keyframes slideHint {
    0%, 100% { transform: translateY(0px); opacity: 0.55; }
    50%      { transform: translateY(-4px); opacity: 1; }
  }
  .led-spin-fast   { animation: ledSpin 3.2s linear infinite; }
  .led-spin-slow   { animation: ledSpin 9s linear infinite; }
  .led-spin-rev    { animation: ledReverseSpin 12s linear infinite; }
  .phone-ring-icon { animation: phoneShake 1.8s ease-in-out infinite; }
  .answer-btn-glow { animation: answerPulse 1.8s ease-in-out infinite; }
  .frame-led-glow  { animation: ledBorderFlow 3s ease-in-out infinite; }
  .slide-hint      { animation: slideHint 2s ease-in-out infinite; }
  .shimmer-name {
    background: linear-gradient(90deg, #ffb366 0%, #ffffff 42%, #ff8800 65%, #ff5500 100%);
    background-size: 200% auto;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
    animation: shimmerText 4s linear infinite;
  }
`;

function formatClock(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getLocalTimeLabel() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/* ─── Ambient Floating Orange Embers ─── */
function AmbientEmbers() {
  const embers = Array.from({ length: 16 }).map((_, i) => ({
    id: i,
    left: `${6 + ((i * 6.1) % 88)}%`,
    bottom: `${(i * 8.3) % 45}%`,
    delay: `${(i * 0.42) % 3.5}s`,
    duration: `${3 + (i % 3) * 0.9}s`,
    size: 2 + (i % 3),
  }));

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {embers.map((e) => (
        <span
          key={e.id}
          className="absolute rounded-full"
          style={{
            left: e.left,
            bottom: e.bottom,
            width: e.size,
            height: e.size,
            background: e.id % 2 === 0 ? '#ff8c00' : '#ff4d00',
            boxShadow: '0 0 8px 1px rgba(255,120,0,0.65)',
            opacity: 0,
            animation: `emberRise ${e.duration} ease-out ${e.delay} infinite`,
          }}
        />
      ))}
    </div>
  );
}

/* ─── 60fps Audio-Reactive LED Equalizer Bars ─── */
function LedEqualizer({
  active,
  status,
  inputLevelRef,
  outputLevelRef,
}: {
  active: boolean;
  status: LiveVoiceStatus;
  inputLevelRef: MutableRefObject<number>;
  outputLevelRef: MutableRefObject<number>;
}) {
  const barsRef = useRef<(HTMLDivElement | null)[]>([]);
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let t = 0;
    let smooth = 0;

    const tick = () => {
      t += 0.14;
      const s = statusRef.current;
      const target = s === 'speaking' ? outputLevelRef.current : s === 'listening' ? inputLevelRef.current : 0.08;
      smooth += (target - smooth) * 0.28;

      const count = barsRef.current.length;
      for (let i = 0; i < count; i++) {
        const el = barsRef.current[i];
        if (!el) continue;
        const centerWeight = 1 - Math.abs(i - (count - 1) / 2) / (count / 2);
        const wave = 0.45 + 0.55 * Math.abs(Math.sin(t + i * 0.55));
        const level = s === 'connecting' || s === 'thinking'
          ? 0.18 + 0.22 * Math.abs(Math.sin(t * 0.8 + i * 0.4))
          : 0.12 + smooth * 1.15 * wave * (0.55 + 0.45 * centerWeight);

        const h = Math.min(34, Math.max(4, Math.round(level * 32)));
        el.style.height = `${h}px`;
        el.style.opacity = `${Math.min(1, 0.35 + level * 0.75).toFixed(2)}`;
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, inputLevelRef, outputLevelRef]);

  return (
    <div className="flex h-10 items-center justify-center gap-1.5" aria-hidden>
      {Array.from({ length: 13 }).map((_, i) => (
        <div
          key={i}
          ref={(el) => {
            barsRef.current[i] = el;
          }}
          className="w-1 rounded-full transition-[background-color] duration-200"
          style={{
            height: active ? 8 : 4,
            background:
              status === 'speaking'
                ? 'linear-gradient(180deg, #ffd27d 0%, #ff7b00 60%, #ff3d00 100%)'
                : 'linear-gradient(180deg, #ffae52 0%, #ff6a00 100%)',
            boxShadow: active ? '0 0 8px rgba(255, 120, 0, 0.6)' : 'none',
            opacity: active ? 0.8 : 0.25,
          }}
        />
      ))}
    </div>
  );
}

/* ─── Caller Avatar with Realistic Incoming Ripple & Audio-Reactive LED Halo ─── */
function CallerAvatar({
  initial,
  mode,
  status,
  inputLevelRef,
  outputLevelRef,
}: {
  initial: string;
  mode: 'incoming' | 'active' | 'ended';
  status: LiveVoiceStatus;
  inputLevelRef: MutableRefObject<number>;
  outputLevelRef: MutableRefObject<number>;
}) {
  const haloRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    if (mode !== 'active') return;
    let raf = 0;
    let smooth = 0;
    let t = 0;

    const loop = () => {
      t += 1;
      const s = statusRef.current;
      const target = s === 'speaking' ? outputLevelRef.current : s === 'listening' ? inputLevelRef.current : 0;
      smooth += (target - smooth) * 0.24;
      const breathe = Math.sin(t / 28) * 0.025;
      const scale = 1 + breathe + smooth * 0.18;

      if (avatarRef.current) {
        avatarRef.current.style.transform = `scale(${scale.toFixed(3)})`;
      }
      if (haloRef.current) {
        haloRef.current.style.opacity = `${Math.min(1, 0.45 + smooth * 0.65).toFixed(2)}`;
        haloRef.current.style.transform = `scale(${(1.06 + smooth * 0.35).toFixed(3)})`;
      }
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, inputLevelRef, outputLevelRef]);

  return (
    <div className="relative flex h-44 w-44 items-center justify-center sm:h-48 sm:w-48">
      {/* Incoming call sonar LED ripples */}
      {mode === 'incoming' && (
        <>
          <span
            className="pointer-events-none absolute inset-3 rounded-full border border-orange-500/45"
            style={{ animation: 'ringRipple 2.4s cubic-bezier(0.16, 1, 0.3, 1) infinite' }}
          />
          <span
            className="pointer-events-none absolute inset-3 rounded-full border border-amber-400/35"
            style={{ animation: 'ringRipple 2.4s cubic-bezier(0.16, 1, 0.3, 1) 0.8s infinite' }}
          />
          <span
            className="pointer-events-none absolute inset-3 rounded-full border border-orange-600/25"
            style={{ animation: 'ringRipple 2.4s cubic-bezier(0.16, 1, 0.3, 1) 1.6s infinite' }}
          />
        </>
      )}

      {/* Reactive orange LED aura */}
      <div
        ref={haloRef}
        className="pointer-events-none absolute inset-2 rounded-full blur-2xl"
        style={{
          background:
            mode === 'ended'
              ? 'radial-gradient(circle, rgba(255,100,0,0.14) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(255,115,0,0.45) 0%, rgba(255,60,0,0.18) 50%, transparent 75%)',
        }}
      />

      {/* Outer counter-rotating LED track */}
      <div
        className={`pointer-events-none absolute inset-3 rounded-full p-[1.5px] ${mode === 'ended' ? 'opacity-25' : 'led-spin-rev opacity-80'}`}
        style={{
          background: 'conic-gradient(from 180deg, transparent 35%, rgba(255,180,60,0.65) 50%, transparent 65%)',
        }}
      >
        <div className="h-full w-full rounded-full bg-[#0d0704]" />
      </div>

      {/* Primary spinning orange LED ring */}
      <div
        className={`pointer-events-none absolute inset-5 rounded-full p-[3px] ${
          mode === 'active' ? 'led-spin-fast' : mode === 'incoming' ? 'led-spin-slow' : 'opacity-30'
        }`}
        style={{
          background:
            'conic-gradient(from 0deg, transparent 15%, #ff4500 35%, #ff8c00 50%, #ffd066 58%, #ff5500 70%, transparent 88%)',
          boxShadow: mode === 'ended' ? 'none' : '0 0 22px rgba(255, 110, 0, 0.45)',
        }}
      >
        <div className="h-full w-full rounded-full bg-[#0e0703]" />
      </div>

      {/* 12 Precision LED Perimeter Dots */}
      {Array.from({ length: 12 }).map((_, i) => {
        const angle = ((i / 12) * 360 - 90) * (Math.PI / 180);
        const radius = 66;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        const lit = mode !== 'ended' && (mode === 'active' || i % 2 === 0);
        return (
          <span
            key={i}
            className="pointer-events-none absolute rounded-full"
            style={{
              width: lit ? 5 : 3,
              height: lit ? 5 : 3,
              transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`,
              background: lit ? '#ff9d2e' : 'rgba(255,120,0,0.22)',
              boxShadow: lit ? '0 0 8px 1px rgba(255,140,0,0.8)' : 'none',
            }}
          />
        );
      })}

      {/* Center Caller Avatar */}
      <div
        ref={avatarRef}
        className="relative flex h-24 w-24 items-center justify-center rounded-full text-4xl font-bold text-white shadow-2xl transition-transform duration-150 sm:h-28 sm:w-28"
        style={{
          background:
            mode === 'ended'
              ? 'radial-gradient(circle at 30% 30%, rgba(120,60,20,0.7), rgba(35,15,5,0.95))'
              : 'radial-gradient(circle at 30% 25%, #ffd28a 0%, #ff7b00 42%, #b83200 88%, #5c1600 100%)',
          boxShadow:
            mode === 'ended'
              ? 'inset 0 1px 4px rgba(255,255,255,0.1)'
              : '0 0 34px 4px rgba(255, 110, 0, 0.45), inset 0 2px 10px rgba(255, 255, 255, 0.3)',
        }}
      >
        <span className="drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]">{initial}</span>
      </div>
    </div>
  );
}

/* ─── Realistic Phone Call Screen ─── */
function RealisticPhoneCall({
  callToken,
  call,
}: {
  callToken: string;
  call: PublicCall;
}) {
  const tamil = call.language !== 'en';
  const socketRef = useRef<Socket | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [ended, setEnded] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [showCaptions, setShowCaptions] = useState(true);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [clockLabel, setClockLabel] = useState(getLocalTimeLabel);

  const voice = useGeminiLiveVoice({
    socket: () => socketRef.current,
    idleTimeoutMs: 90000,
    onEnd: () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setEnded(true);
    },
  });

  useEffect(() => {
    const t = setInterval(() => setClockLabel(getLocalTimeLabel()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!voice.isActive || voice.status === 'connecting') return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [voice.isActive, voice.status]);

  useEffect(() => () => {
    socketRef.current?.disconnect();
  }, []);

  function answerCall() {
    setDeclined(false);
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
    socket.once('connect', () => void voice.start());
  }

  const active = voice.isActive;
  const mode: 'incoming' | 'active' | 'ended' = active ? 'active' : ended || declined ? 'ended' : 'incoming';

  const liveStatusText = active
    ? voice.status === 'connecting'
      ? tamil ? 'இணைக்கப்படுகிறது…' : 'Connecting HD audio…'
      : voice.muted
      ? tamil ? 'Mic mute செய்யப்பட்டுள்ளது' : 'Microphone muted'
      : voice.status === 'listening'
      ? tamil ? 'உங்களைக் கேட்கிறேன்…' : 'Listening to you…'
      : voice.status === 'thinking'
      ? tamil ? 'சிறிது நேரம்…' : 'One moment…'
      : voice.status === 'speaking'
      ? tamil ? 'பேசுகிறேன்…' : 'Speaking…'
      : ''
    : ended
    ? tamil ? 'அழைப்பு முடிந்தது' : 'Call ended'
    : declined
    ? tamil ? 'அழைப்பு தவிர்க்கப்பட்டது' : 'Call declined'
    : tamil ? 'அழைப்பு வருகிறது…' : 'Incoming HD voice call…';

  return (
    <div className="flex min-h-[100dvh] w-full flex-col justify-between px-6 pb-8 pt-4 sm:min-h-[680px] sm:px-8 sm:pb-9 sm:pt-5">
      {/* Top Phone Status Bar */}
      <div className="flex items-center justify-between text-[11px] font-medium text-orange-200/65">
        <span className="tabular-nums">{clockLabel}</span>
        <div className="flex items-center gap-1.5 rounded-full border border-orange-500/25 bg-orange-500/10 px-2.5 py-0.5 text-[10px] tracking-wide text-orange-300">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              active ? 'bg-orange-400 shadow-[0_0_8px_#ff8c00]' : 'animate-pulse bg-orange-500'
            }`}
          />
          <span>HD VOICE</span>
        </div>
        <div className="flex items-center gap-1.5 text-orange-200/60">
          <Wifi size={12} />
          <Lock size={11} />
        </div>
      </div>

      {/* Center Caller Identity & LED Ring */}
      <div className="my-auto flex flex-col items-center py-4 text-center">
        {/* Call State Badge */}
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-orange-300/80">
          <Radio size={13} className={mode !== 'ended' ? 'animate-pulse text-orange-400' : 'text-orange-400/40'} />
          <span>
            {active
              ? formatClock(seconds)
              : ended
              ? `${tamil ? 'முடிந்தது' : 'Ended'} · ${formatClock(seconds)}`
              : declined
              ? tamil ? 'தவிர்க்கப்பட்டது' : 'Declined'
              : tamil ? 'உள்வரும் அழைப்பு' : 'Incoming Call'}
          </span>
        </div>

        {/* Organization */}
        {call.organizationName && (
          <p className="mb-0.5 text-xs font-medium tracking-wider text-orange-200/55 uppercase">
            {call.organizationName}
          </p>
        )}

        {/* Agent Name */}
        <h1 className="shimmer-name text-3xl font-bold tracking-tight sm:text-4xl">
          {call.agentName}
        </h1>

        {/* Client Greeting */}
        <p className="mt-1.5 text-xs text-orange-200/65">
          {call.clientName
            ? tamil
              ? `${call.clientName} அவர்களுக்கு AI அழைப்பு`
              : `Calling ${call.clientName} · AI Sales Assistant`
            : tamil
            ? 'AI விற்பனை உதவியாளர்'
            : 'AI Sales Assistant'}
        </p>

        {/* Caller Avatar + Orange LED Ring */}
        <div className="my-4 sm:my-5">
          <CallerAvatar
            initial={call.agentName.charAt(0).toUpperCase()}
            mode={mode}
            status={voice.status}
            inputLevelRef={voice.inputLevelRef}
            outputLevelRef={voice.outputLevelRef}
          />
        </div>

        {/* Audio-Reactive LED Equalizer + Status */}
        <LedEqualizer
          active={active}
          status={voice.status}
          inputLevelRef={voice.inputLevelRef}
          outputLevelRef={voice.outputLevelRef}
        />

        <p className="mt-2 min-h-[1.25rem] text-sm font-medium text-orange-100/90" aria-live="polite">
          {liveStatusText}
        </p>

        {/* Live Captions Panel */}
        {active && showCaptions && (voice.assistantCaption || voice.userCaption) && (
          <div className="mt-4 w-full max-w-xs rounded-2xl border border-orange-500/20 bg-orange-950/35 px-4 py-3 text-center backdrop-blur-md">
            {voice.assistantCaption && (
              <p className="line-clamp-3 text-sm leading-relaxed text-orange-50/95">{voice.assistantCaption}</p>
            )}
            {voice.userCaption && (
              <p className="mt-1.5 line-clamp-2 text-xs italic text-orange-300/65">“{voice.userCaption}”</p>
            )}
          </div>
        )}

        {/* Errors */}
        {(voice.error || connectError) && (
          <p className="mt-3 max-w-xs rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-300">
            {voice.error || connectError}
          </p>
        )}
      </div>

      {/* Bottom Realistic Phone Controls */}
      <div className="flex flex-col items-center gap-4">
        {active ? (
          /* Active In-Call Dock */
          <div className="flex w-full max-w-xs items-center justify-around">
            <button
              type="button"
              onClick={voice.toggleMute}
              aria-label={voice.muted ? 'Unmute' : 'Mute'}
              className="flex flex-col items-center gap-1.5"
            >
              <span
                className={`flex h-14 w-14 items-center justify-center rounded-full border transition-all ${
                  voice.muted
                    ? 'border-orange-400 bg-orange-500/25 text-orange-200 shadow-[0_0_20px_rgba(255,120,0,0.4)]'
                    : 'border-orange-500/25 bg-white/5 text-orange-100 hover:bg-orange-500/15'
                }`}
              >
                {voice.muted ? <MicOff size={22} /> : <Mic size={22} />}
              </span>
              <span className="text-[11px] text-orange-200/70">
                {voice.muted ? (tamil ? 'Unmute' : 'Unmute') : (tamil ? 'Mute' : 'Mute')}
              </span>
            </button>

            <button
              type="button"
              onClick={voice.stop}
              aria-label="Hang up"
              className="flex flex-col items-center gap-1.5"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-red-500 to-rose-700 text-white shadow-[0_0_28px_rgba(239,68,68,0.55)] transition-transform hover:scale-105 active:scale-95">
                <PhoneOff size={26} />
              </span>
              <span className="text-[11px] text-orange-200/70">{tamil ? 'முடி' : 'End'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCaptions((v) => !v)}
              aria-label={showCaptions ? 'Hide captions' : 'Show captions'}
              className="flex flex-col items-center gap-1.5"
            >
              <span
                className={`flex h-14 w-14 items-center justify-center rounded-full border transition-all ${
                  showCaptions
                    ? 'border-orange-500/40 bg-orange-500/15 text-orange-200'
                    : 'border-orange-500/20 bg-white/5 text-orange-200/50 hover:bg-orange-500/10'
                }`}
              >
                {showCaptions ? <Volume2 size={22} /> : <VolumeX size={22} />}
              </span>
              <span className="text-[11px] text-orange-200/70">{tamil ? 'எழுத்து' : 'Captions'}</span>
            </button>
          </div>
        ) : ended || declined ? (
          /* Call Ended / Declined Dock */
          <div className="flex flex-col items-center gap-3">
            <p className="text-center text-xs text-orange-200/70">
              {ended
                ? tamil
                  ? 'பேசியதற்கு நன்றி! எங்க team விரைவில் தொடர்பு கொள்ளும்.'
                  : 'Thanks for talking with us. Our team will follow up shortly.'
                : tamil
                ? 'நீங்க எப்போது வேண்டுமானாலும் மீண்டும் அழைப்பை ஏற்கலாம்.'
                : 'Changed your mind? You can still answer the call below.'}
            </p>
            <button
              type="button"
              onClick={answerCall}
              className="inline-flex items-center gap-2 rounded-full border border-orange-400/50 bg-gradient-to-r from-orange-600 to-amber-600 px-6 py-3 text-sm font-semibold text-white shadow-[0_0_24px_rgba(255,115,0,0.45)] transition-transform hover:scale-105 active:scale-95"
            >
              <PhoneCall size={16} />
              <span>{tamil ? 'மீண்டும் பேசுங்க' : 'Call Again'}</span>
            </button>
          </div>
        ) : (
          /* Realistic Incoming Call Answer / Decline Dock */
          <div className="flex w-full max-w-xs flex-col items-center gap-4">
            <p className="slide-hint text-xs font-medium text-orange-200/80">
              {tamil ? 'பேச Answer button-ஐ அழுத்துங்க' : 'Tap Answer to connect with voice'}
            </p>
            <div className="flex w-full items-center justify-around">
              <button
                type="button"
                onClick={() => setDeclined(true)}
                aria-label="Decline call"
                className="flex flex-col items-center gap-2"
              >
                <span className="flex h-16 w-16 items-center justify-center rounded-full border border-red-400/35 bg-gradient-to-br from-red-600/90 to-rose-800/95 text-white shadow-[0_0_22px_rgba(220,38,38,0.4)] transition-transform hover:scale-105 active:scale-95">
                  <PhoneOff size={25} />
                </span>
                <span className="text-xs font-medium text-orange-200/75">{tamil ? 'வேண்டாம்' : 'Decline'}</span>
              </button>

              <button
                type="button"
                onClick={answerCall}
                aria-label="Answer call"
                className="flex flex-col items-center gap-2"
              >
                <span className="answer-btn-glow flex h-[72px] w-[72px] items-center justify-center rounded-full border border-amber-300/60 bg-gradient-to-br from-orange-500 via-orange-600 to-amber-600 text-white transition-transform hover:scale-105 active:scale-95">
                  <Phone size={28} className="phone-ring-icon" />
                </span>
                <span className="text-xs font-semibold text-orange-200">{tamil ? 'பேசுங்க' : 'Answer'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Privacy / Recording Footer */}
        <div className="flex items-center justify-center gap-1.5 text-center text-[10px] leading-relaxed text-orange-200/40">
          <ShieldCheck size={12} className="shrink-0 text-orange-400/50" />
          <span>
            {tamil
              ? 'Mic அனுமதி தேவை · தரத்துக்காக call பதிவு செய்யப்படும்'
              : 'Mic required · Recorded for quality & shared only with our team'}
          </span>
        </div>
      </div>
    </div>
  );
}

/** The page a client opens from the call link — no login needed. */
export function CallPage() {
  const { token = '' } = useParams();
  const { data, isLoading, error } = useQuery<{ call: PublicCall }>({
    queryKey: ['public-call', token],
    queryFn: async () => (await api.get(`/sales-caller/public/${token}`)).data,
    retry: false,
  });
  const call = data?.call;

  return (
    <>
      <style>{LED_CALL_STYLES}</style>

      <div
        className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-hidden sm:px-4 sm:py-6"
        style={{
          background: 'radial-gradient(circle at 50% 18%, #261003 0%, #100602 48%, #060302 100%)',
          fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
        }}
      >
        {/* Subtle Tech Grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,115,0,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,115,0,0.05) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        {/* Top & Bottom LED Glow Flares */}
        <div
          className="pointer-events-none absolute -top-28 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(255,110,0,0.24) 0%, transparent 70%)' }}
        />
        <div
          className="pointer-events-none absolute -bottom-32 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(255,70,0,0.18) 0%, transparent 70%)' }}
        />

        <AmbientEmbers />

        {/* Realistic Smartphone / Call Console Frame */}
        <main
          className="frame-led-glow relative z-10 flex min-h-[100dvh] w-full flex-col overflow-hidden bg-gradient-to-b from-[#170b04]/95 via-[#0d0603]/98 to-[#090402] sm:min-h-0 sm:max-w-[410px] sm:rounded-[2.5rem] sm:border sm:border-orange-500/35"
        >
          {/* Top LED Speaker Notch Strip (visible on tablet/desktop frame) */}
          <div className="hidden justify-center pt-3 sm:flex" aria-hidden>
            <div className="h-1.5 w-20 rounded-full bg-orange-500/25 shadow-[0_0_10px_rgba(255,115,0,0.35)]" />
          </div>

          {isLoading ? (
            <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 px-6 sm:min-h-[640px]">
              <div className="relative flex h-28 w-28 items-center justify-center">
                <div
                  className="led-spin-fast absolute inset-0 rounded-full p-[3px]"
                  style={{
                    background: 'conic-gradient(from 0deg, transparent 20%, #ff6a00 50%, #ffbe3b 70%, transparent 90%)',
                  }}
                >
                  <div className="h-full w-full rounded-full bg-[#0e0703]" />
                </div>
                <PhoneCall size={28} className="animate-pulse text-orange-400" />
              </div>
              <p className="text-sm font-medium tracking-wide text-orange-200/75">Connecting call…</p>
            </div>
          ) : error || !call ? (
            <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-8 text-center sm:min-h-[640px]">
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-orange-500/40 bg-orange-500/10 text-orange-400 shadow-[0_0_24px_rgba(255,100,0,0.25)]">
                <PhoneOff size={26} />
              </div>
              <h1 className="text-xl font-bold text-orange-200">Call Link Expired</h1>
              <p className="max-w-xs text-sm leading-relaxed text-orange-200/60">
                This call link is no longer valid. Please ask our team for a fresh link.
              </p>
            </div>
          ) : (
            <RealisticPhoneCall callToken={token} call={call} />
          )}

          {/* Bottom Orange LED Accent Line */}
          <div
            className="h-[2px] w-full shrink-0"
            style={{
              background: 'linear-gradient(90deg, transparent, #ff5500 25%, #ffaa00 50%, #ff5500 75%, transparent)',
            }}
          />
        </main>
      </div>
    </>
  );
}
