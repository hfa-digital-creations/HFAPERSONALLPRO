import { type MutableRefObject, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import {
  Activity,
  Bell,
  BellOff,
  CheckCircle2,
  Cpu,
  Lock,
  MessageSquareText,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneOff,
  Radio,
  ShieldCheck,
  Sparkles,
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

/* ─── Minimal Soft Web-Audio Ringtone for Incoming Call ─── */
function useIncomingRingtone(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let ctx: AudioContext | null = null;
    let intervalId: number | null = null;
    let disposed = false;

    const playPulse = (startDelay: number, freq: number, duration: number) => {
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime + startDelay;
      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      harmonic.type = 'sine';
      harmonic.frequency.setValueAtTime(freq * 1.5, now);

      // Gentle minimal envelope — never harsh
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.045, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      harmonic.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      harmonic.start(now);
      osc.stop(now + duration + 0.02);
      harmonic.stop(now + duration + 0.02);
    };

    const ringOnce = () => {
      if (disposed || !ctx || ctx.state !== 'running') return;
      // Soft two-note minimal chime (F5 -> A5)
      playPulse(0, 698.46, 0.32);
      playPulse(0.24, 880, 0.48);
    };

    const startRing = async () => {
      if (disposed) return;
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          return;
        }
      }
      if (disposed || ctx.state !== 'running') return;
      ringOnce();
      if (intervalId === null) {
        intervalId = window.setInterval(ringOnce, 2600);
      }
    };

    void startRing();

    const unlock = () => {
      void startRing();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });

    return () => {
      disposed = true;
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      if (intervalId !== null) window.clearInterval(intervalId);
      if (ctx) void ctx.close().catch(() => {});
    };
  }, [enabled]);
}

type LedPreset = 'amber' | 'solar' | 'ember';

const LED_PRESETS: Record<
  LedPreset,
  { label: string; flareTop: string; flareBottom: string; dot: string; badge: string }
> = {
  amber: {
    label: 'Amber Pulse',
    flareTop: 'rgba(255,110,0,0.26)',
    flareBottom: 'rgba(255,70,0,0.18)',
    dot: '#ff8c00',
    badge: 'border-orange-500/40 bg-orange-500/15 text-orange-200',
  },
  solar: {
    label: 'Solar Flare',
    flareTop: 'rgba(255,165,0,0.3)',
    flareBottom: 'rgba(255,95,0,0.22)',
    dot: '#ffb300',
    badge: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
  },
  ember: {
    label: 'Ember Glow',
    flareTop: 'rgba(255,69,0,0.28)',
    flareBottom: 'rgba(200,40,0,0.2)',
    dot: '#ff4d00',
    badge: 'border-red-500/40 bg-orange-600/15 text-orange-200',
  },
};

const SUGGESTED_TOPICS = [
  {
    id: 'pricing',
    title: 'Pricing & Plans',
    prompt: '“What packages do you offer and what is the starting price?”',
  },
  {
    id: 'timeline',
    title: 'Delivery Timeline',
    prompt: '“How many days does it take to launch our project?”',
  },
  {
    id: 'demo',
    title: 'Custom Solution',
    prompt: '“Can you tailor a solution for our business requirements?”',
  },
  {
    id: 'support',
    title: 'Support & Care',
    prompt: '“What kind of post-launch support and maintenance is included?”',
  },
];

/* ─── Desktop Left Interactive Studio Panel ─── */
function DesktopLeftPanel({
  mode,
  ringMuted,
  onToggleRingMute,
  ledPreset,
  onChangePreset,
}: {
  mode: 'incoming' | 'active' | 'ended';
  ringMuted: boolean;
  onToggleRingMute: () => void;
  ledPreset: LedPreset;
  onChangePreset: (p: LedPreset) => void;
}) {
  const steps = [
    { num: '01', title: 'Tap Answer', desc: 'Allow microphone access when prompted' },
    { num: '02', title: 'Speak Naturally', desc: 'Real-time HD voice conversation with AI' },
    { num: '03', title: 'Instant Follow-Up', desc: 'Our team receives your summary right away' },
  ];
  const activeStep = mode === 'incoming' ? 0 : mode === 'active' ? 1 : 2;

  return (
    <aside className="hidden flex-col gap-4 lg:flex" aria-label="Call studio controls">
      {/* Audio & Signal Telemetry */}
      <div className="rounded-3xl border border-orange-500/25 bg-[#120804]/85 p-5 shadow-[0_0_40px_rgba(255,100,0,0.08)] backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-orange-300/90">
            <Activity size={14} className="text-orange-400" />
            <span>Voice Channel</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 py-0.5 text-[10px] font-medium text-orange-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-orange-400" />
            {mode === 'active' ? 'LIVE' : mode === 'ended' ? 'CLOSED' : 'READY'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-orange-500/15 bg-orange-950/25 p-3">
            <p className="text-[10px] uppercase tracking-wider text-orange-200/45">Audio Codec</p>
            <p className="mt-1 text-sm font-semibold text-orange-100">48 kHz · HD</p>
          </div>
          <div className="rounded-2xl border border-orange-500/15 bg-orange-950/25 p-3">
            <p className="text-[10px] uppercase tracking-wider text-orange-200/45">Security</p>
            <p className="mt-1 text-sm font-semibold text-orange-100">TLS Encrypted</p>
          </div>
        </div>

        {mode === 'incoming' && (
          <button
            type="button"
            onClick={onToggleRingMute}
            className="mt-3 flex w-full items-center justify-between rounded-2xl border border-orange-500/25 bg-orange-500/10 px-4 py-2.5 text-xs font-medium text-orange-200 transition-colors hover:bg-orange-500/20"
          >
            <span className="flex items-center gap-2">
              {ringMuted ? <BellOff size={14} className="text-orange-400" /> : <Bell size={14} className="text-orange-400" />}
              <span>{ringMuted ? 'Ringtone Muted' : 'Ringtone Active'}</span>
            </span>
            <span className="rounded-full bg-orange-500/20 px-2 py-0.5 text-[10px] text-orange-300">
              {ringMuted ? 'Unmute' : 'Mute'}
            </span>
          </button>
        )}
      </div>

      {/* Interactive LED Ambience Switcher */}
      <div className="rounded-3xl border border-orange-500/25 bg-[#120804]/85 p-5 shadow-[0_0_40px_rgba(255,100,0,0.08)] backdrop-blur-xl">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-orange-300/90">
          <Sparkles size={14} className="text-orange-400" />
          <span>LED Ambience</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {(Object.keys(LED_PRESETS) as LedPreset[]).map((key) => {
            const preset = LED_PRESETS[key];
            const selected = ledPreset === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onChangePreset(key)}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${
                  selected
                    ? `${preset.badge} shadow-[0_0_16px_rgba(255,115,0,0.3)]`
                    : 'border-orange-500/15 bg-white/[0.03] text-orange-200/60 hover:border-orange-500/30 hover:text-orange-200'
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: preset.dot }} />
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Call Flow Steps */}
      <div className="rounded-3xl border border-orange-500/25 bg-[#120804]/85 p-5 shadow-[0_0_40px_rgba(255,100,0,0.08)] backdrop-blur-xl">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-300/90">How This Call Works</p>
        <div className="mt-3.5 space-y-2.5">
          {steps.map((s, idx) => {
            const isCurrent = idx === activeStep;
            const isDone = idx < activeStep;
            return (
              <div
                key={s.num}
                className={`flex items-start gap-3 rounded-2xl border p-3 transition-all ${
                  isCurrent
                    ? 'border-orange-500/45 bg-orange-500/10 shadow-[0_0_18px_rgba(255,110,0,0.16)]'
                    : 'border-orange-500/10 bg-white/[0.02] opacity-70'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                    isDone || isCurrent
                      ? 'bg-orange-500 text-white shadow-[0_0_10px_rgba(255,115,0,0.5)]'
                      : 'bg-orange-500/15 text-orange-300'
                  }`}
                >
                  {isDone ? <CheckCircle2 size={13} /> : s.num}
                </span>
                <div>
                  <p className="text-xs font-semibold text-orange-100">{s.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-orange-200/55">{s.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

/* ─── Desktop Right Interactive Topics & Live Feed Panel ─── */
function DesktopRightPanel({
  call,
  mode,
  seconds,
  assistantCaption,
  userCaption,
}: {
  call: PublicCall;
  mode: 'incoming' | 'active' | 'ended';
  seconds: number;
  assistantCaption: string;
  userCaption: string;
}) {
  const [selectedTopic, setSelectedTopic] = useState(SUGGESTED_TOPICS[0].id);
  const currentTopic = SUGGESTED_TOPICS.find((t) => t.id === selectedTopic) || SUGGESTED_TOPICS[0];

  return (
    <aside className="hidden flex-col gap-4 lg:flex" aria-label="Call assistant context">
      {/* Assistant Profile Card */}
      <div className="rounded-3xl border border-orange-500/25 bg-[#120804]/85 p-5 shadow-[0_0_40px_rgba(255,100,0,0.08)] backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-orange-400/40 bg-gradient-to-br from-orange-500/30 to-amber-600/20 text-orange-300 shadow-[0_0_16px_rgba(255,110,0,0.25)]">
            <Cpu size={20} />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-orange-100">{call.agentName}</p>
            <p className="truncate text-xs text-orange-200/60">
              {call.organizationName || 'AI Voice Concierge'}
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-orange-200/65">
          {call.clientName ? `Prepared for ${call.clientName}. ` : ''}
          Ask about services, pricing, timelines, or next steps directly in natural voice.
        </p>
      </div>

      {/* Interactive Quick Topics */}
      <div className="rounded-3xl border border-orange-500/25 bg-[#120804]/85 p-5 shadow-[0_0_40px_rgba(255,100,0,0.08)] backdrop-blur-xl">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-orange-300/90">
          <MessageSquareText size={14} className="text-orange-400" />
          <span>Things You Can Ask</span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTED_TOPICS.map((topic) => {
            const activeTopic = topic.id === selectedTopic;
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => setSelectedTopic(topic.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${
                  activeTopic
                    ? 'border-orange-400/60 bg-orange-500/20 text-orange-100 shadow-[0_0_14px_rgba(255,115,0,0.28)]'
                    : 'border-orange-500/15 bg-white/[0.03] text-orange-200/65 hover:border-orange-500/35 hover:text-orange-100'
                }`}
              >
                {topic.title}
              </button>
            );
          })}
        </div>

        <div className="mt-3.5 rounded-2xl border border-orange-500/20 bg-orange-950/30 p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-orange-400/80">
            Sample Question
          </p>
          <p className="mt-1 text-xs italic leading-relaxed text-orange-100/90">{currentTopic.prompt}</p>
        </div>
      </div>

      {/* Live Session Feed */}
      <div className="rounded-3xl border border-orange-500/25 bg-[#120804]/85 p-5 shadow-[0_0_40px_rgba(255,100,0,0.08)] backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-300/90">Live Session</p>
          <span className="font-mono text-xs tabular-nums text-orange-300/75">{formatClock(seconds)}</span>
        </div>

        <div className="mt-3 space-y-2 text-xs">
          {mode === 'active' && (assistantCaption || userCaption) ? (
            <>
              {assistantCaption && (
                <div className="rounded-xl border border-orange-500/20 bg-orange-500/10 p-2.5 text-orange-100">
                  <span className="mr-1.5 font-semibold text-orange-300">{call.agentName}:</span>
                  {assistantCaption}
                </div>
              )}
              {userCaption && (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-orange-200/80">
                  <span className="mr-1.5 font-semibold text-orange-200/60">You:</span>
                  {userCaption}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-1.5 text-orange-200/65">
              <p className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                <span>Secure call link verified</span>
              </p>
              <p className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                <span>
                  {mode === 'incoming'
                    ? 'Waiting for you to tap Answer…'
                    : mode === 'active'
                    ? 'Voice stream connected'
                    : 'Call session completed'}
                </span>
              </p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

/* ─── Realistic Phone Call Screen ─── */
function RealisticPhoneCall({
  callToken,
  call,
  ringMuted,
  onToggleRingMute,
  onModeChange,
  onStatsChange,
}: {
  callToken: string;
  call: PublicCall;
  ringMuted: boolean;
  onToggleRingMute: () => void;
  onModeChange: (mode: 'incoming' | 'active' | 'ended') => void;
  onStatsChange: (stats: { seconds: number; assistantCaption: string; userCaption: string }) => void;
}) {
  const socketRef = useRef<Socket | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [ended, setEnded] = useState(false);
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

  const active = voice.isActive;
  const mode: 'incoming' | 'active' | 'ended' = active ? 'active' : ended ? 'ended' : 'incoming';

  useIncomingRingtone(mode === 'incoming' && !ringMuted);

  useEffect(() => {
    onModeChange(mode);
  }, [mode, onModeChange]);

  useEffect(() => {
    onStatsChange({
      seconds,
      assistantCaption: voice.assistantCaption,
      userCaption: voice.userCaption,
    });
  }, [seconds, voice.assistantCaption, voice.userCaption, onStatsChange]);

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

  const liveStatusText = active
    ? voice.status === 'connecting'
      ? 'Connecting HD audio…'
      : voice.muted
      ? 'Microphone muted'
      : voice.status === 'listening'
      ? 'Listening to you…'
      : voice.status === 'thinking'
      ? 'One moment…'
      : voice.status === 'speaking'
      ? 'Speaking…'
      : ''
    : ended
    ? 'Call ended'
    : 'Incoming HD voice call…';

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
        <div className="flex items-center gap-2 text-orange-200/60">
          {mode === 'incoming' && (
            <button
              type="button"
              onClick={onToggleRingMute}
              aria-label={ringMuted ? 'Unmute ringtone' : 'Mute ringtone'}
              title={ringMuted ? 'Unmute ringtone' : 'Mute ringtone'}
              className="rounded-full border border-orange-500/25 bg-orange-500/10 p-1 text-orange-300 transition-colors hover:bg-orange-500/20"
            >
              {ringMuted ? <BellOff size={11} /> : <Bell size={11} />}
            </button>
          )}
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
              ? `Ended · ${formatClock(seconds)}`
              : 'Incoming Call'}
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
            ? `Calling ${call.clientName} · AI Sales Assistant`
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
                {voice.muted ? 'Unmute' : 'Mute'}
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
              <span className="text-[11px] text-orange-200/70">End</span>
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
              <span className="text-[11px] text-orange-200/70">Captions</span>
            </button>
          </div>
        ) : ended ? (
          /* Call Ended Dock */
          <div className="flex flex-col items-center gap-3">
            <p className="text-center text-xs text-orange-200/70">
              Thanks for talking with us. Our team will follow up shortly.
            </p>
            <button
              type="button"
              onClick={answerCall}
              className="inline-flex items-center gap-2 rounded-full border border-orange-400/50 bg-gradient-to-r from-orange-600 to-amber-600 px-6 py-3 text-sm font-semibold text-white shadow-[0_0_24px_rgba(255,115,0,0.45)] transition-transform hover:scale-105 active:scale-95"
            >
              <PhoneCall size={16} />
              <span>Call Again</span>
            </button>
          </div>
        ) : (
          /* Realistic Incoming Call Answer Dock */
          <div className="flex w-full max-w-xs flex-col items-center gap-4">
            <p className="slide-hint text-xs font-medium text-orange-200/80">
              Tap Answer to connect with voice
            </p>
            <button
              type="button"
              onClick={answerCall}
              aria-label="Answer call"
              className="flex flex-col items-center gap-2"
            >
              <span className="answer-btn-glow flex h-[74px] w-[74px] items-center justify-center rounded-full border border-amber-300/60 bg-gradient-to-br from-orange-500 via-orange-600 to-amber-600 text-white transition-transform hover:scale-105 active:scale-95">
                <Phone size={28} className="phone-ring-icon" />
              </span>
              <span className="text-xs font-semibold text-orange-200">Answer</span>
            </button>
          </div>
        )}

        {/* Privacy / Recording Footer */}
        <div className="flex items-center justify-center gap-1.5 text-center text-[10px] leading-relaxed text-orange-200/40">
          <ShieldCheck size={12} className="shrink-0 text-orange-400/50" />
          <span>Mic required · Recorded for quality &amp; shared only with our team</span>
        </div>
      </div>
    </div>
  );
}

const PREVIEW_CALL: PublicCall = {
  agentName: 'Priya',
  organizationName: 'HFA Digital Creations',
  clientName: 'Alex',
  language: 'en',
};

/** The page a client opens from the call link — no login needed. */
export function CallPage() {
  const { token = '' } = useParams();
  const isPreview = token === 'preview';
  const [ledPreset, setLedPreset] = useState<LedPreset>('amber');
  const [ringMuted, setRingMuted] = useState(false);
  const [callMode, setCallMode] = useState<'incoming' | 'active' | 'ended'>('incoming');
  const [callStats, setCallStats] = useState({ seconds: 0, assistantCaption: '', userCaption: '' });

  const { data, isLoading, error } = useQuery<{ call: PublicCall }>({
    queryKey: ['public-call', token],
    queryFn: async () => (await api.get(`/sales-caller/public/${token}`)).data,
    retry: false,
    enabled: !isPreview,
  });
  const call = isPreview ? PREVIEW_CALL : data?.call;
  const preset = LED_PRESETS[ledPreset];

  return (
    <>
      <style>{LED_CALL_STYLES}</style>

      <div
        className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-hidden lg:px-8 lg:py-8"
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
          className="pointer-events-none absolute -top-28 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full blur-3xl transition-colors duration-500"
          style={{ background: `radial-gradient(circle, ${preset.flareTop} 0%, transparent 70%)` }}
        />
        <div
          className="pointer-events-none absolute -bottom-32 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full blur-3xl transition-colors duration-500"
          style={{ background: `radial-gradient(circle, ${preset.flareBottom} 0%, transparent 70%)` }}
        />

        <AmbientEmbers />

        <div className="relative z-10 w-full max-w-7xl lg:grid lg:grid-cols-[minmax(0,1fr)_410px_minmax(0,1fr)] lg:items-center lg:gap-8 xl:gap-12">
          {/* Left Interactive Panel (Desktop) */}
          {call ? (
            <DesktopLeftPanel
              mode={callMode}
              ringMuted={ringMuted}
              onToggleRingMute={() => setRingMuted((m) => !m)}
              ledPreset={ledPreset}
              onChangePreset={setLedPreset}
            />
          ) : (
            <div className="hidden lg:block" />
          )}

          {/* Center Realistic Smartphone / Call Console Frame */}
          <main className="frame-led-glow relative mx-auto flex min-h-[100dvh] w-full flex-col overflow-hidden bg-gradient-to-b from-[#170b04]/95 via-[#0d0603]/98 to-[#090402] sm:min-h-0 sm:max-w-[410px] sm:rounded-[2.5rem] sm:border sm:border-orange-500/35">
            {/* Top LED Speaker Notch Strip (visible on tablet/desktop frame) */}
            <div className="hidden justify-center pt-3 sm:flex" aria-hidden>
              <div className="h-1.5 w-20 rounded-full bg-orange-500/25 shadow-[0_0_10px_rgba(255,115,0,0.35)]" />
            </div>

            {isLoading && !isPreview ? (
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
            ) : (!isPreview && error) || !call ? (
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
              <RealisticPhoneCall
                callToken={token}
                call={call}
                ringMuted={ringMuted}
                onToggleRingMute={() => setRingMuted((m) => !m)}
                onModeChange={setCallMode}
                onStatsChange={setCallStats}
              />
            )}

            {/* Bottom Orange LED Accent Line */}
            <div
              className="h-[2px] w-full shrink-0"
              style={{
                background: 'linear-gradient(90deg, transparent, #ff5500 25%, #ffaa00 50%, #ff5500 75%, transparent)',
              }}
            />
          </main>

          {/* Right Interactive Panel (Desktop) */}
          {call ? (
            <DesktopRightPanel
              call={call}
              mode={callMode}
              seconds={callStats.seconds}
              assistantCaption={callStats.assistantCaption}
              userCaption={callStats.userCaption}
            />
          ) : (
            <div className="hidden lg:block" />
          )}
        </div>
      </div>
    </>
  );
}
