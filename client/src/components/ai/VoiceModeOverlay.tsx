import { type MutableRefObject, useEffect, useRef } from 'react';
import { Check, ChevronDown, Maximize2, Mic, MicOff, X } from 'lucide-react';
import type { LiveVoiceStatus, VoiceLanguage } from '@/hooks/useGeminiLiveVoice';
import { VOICE_LANGUAGE_LABEL } from '@/lib/voicePrefs';

interface VoiceModeOverlayProps {
  status: LiveVoiceStatus;
  muted: boolean;
  minimized: boolean;
  userCaption: string;
  assistantCaption: string;
  pendingConfirmation: string | null;
  error: string | null;
  language: VoiceLanguage;
  wakeWord: string;
  inputLevelRef: MutableRefObject<number>;
  outputLevelRef: MutableRefObject<number>;
  onToggleMute: () => void;
  onEnd: () => void;
  onMinimize: () => void;
  onExpand: () => void;
  onConfirm: (approved: boolean) => void;
  onCycleLanguage: () => void;
}

const STATUS_TEXT: Record<LiveVoiceStatus, { ta: string; en: string }> = {
  idle: { ta: '', en: '' },
  connecting: { ta: 'இணைக்கிறேன்…', en: 'Connecting…' },
  listening: { ta: 'கேட்டுக்கிட்டு இருக்கேன்…', en: 'Listening…' },
  thinking: { ta: 'பாக்கறேன்…', en: 'Checking…' },
  speaking: { ta: 'பேசுறேன் — interrupt பண்ணலாம்', en: 'Speaking — talk to interrupt' },
};

/**
 * The orb: one element whose size and glow follow whichever side is
 * talking. Driven straight from the level refs in an animation frame loop,
 * so it moves at 60fps without re-rendering React.
 */
export function VoiceOrb({
  status,
  size,
  inputLevelRef,
  outputLevelRef,
}: {
  status: LiveVoiceStatus;
  size: number;
  inputLevelRef: MutableRefObject<number>;
  outputLevelRef: MutableRefObject<number>;
}) {
  const orbRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    let frame = 0;
    let smooth = 0;
    let t = 0;
    const loop = () => {
      t += 1;
      const s = statusRef.current;
      const target = s === 'speaking' ? outputLevelRef.current : s === 'listening' ? inputLevelRef.current : 0;
      smooth += (target - smooth) * 0.25;
      // Gentle breathing so it never looks frozen.
      const breathe = s === 'connecting' || s === 'thinking' ? Math.sin(t / 12) * 0.04 : Math.sin(t / 40) * 0.02;
      const scale = 1 + breathe + smooth * 0.45;
      if (orbRef.current) orbRef.current.style.transform = `scale(${scale.toFixed(3)})`;
      if (glowRef.current) {
        glowRef.current.style.opacity = String(0.35 + smooth * 0.65);
        glowRef.current.style.transform = `scale(${(1.1 + smooth * 0.6).toFixed(3)})`;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [inputLevelRef, outputLevelRef]);

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }} aria-hidden>
      <div ref={glowRef} className="absolute inset-0 rounded-full bg-accent/40 blur-2xl transition-opacity" />
      <div
        ref={orbRef}
        className={`relative h-full w-full rounded-full shadow-2xl ${status === 'thinking' || status === 'connecting' ? 'animate-pulse' : ''}`}
        style={{
          background:
            'radial-gradient(circle at 30% 28%, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.15) 22%, transparent 45%), radial-gradient(circle at 70% 75%, rgb(var(--color-accent-hover-rgb, 79 70 229) / 0.9), transparent 60%), rgb(var(--color-accent-rgb, 99 102 241))',
        }}
      />
    </div>
  );
}

export function VoiceModeOverlay({
  status,
  muted,
  minimized,
  userCaption,
  assistantCaption,
  pendingConfirmation,
  error,
  language,
  wakeWord,
  inputLevelRef,
  outputLevelRef,
  onToggleMute,
  onEnd,
  onMinimize,
  onExpand,
  onConfirm,
  onCycleLanguage,
}: VoiceModeOverlayProps) {
  const lang = language === 'en' ? 'en' : 'ta';
  const statusText = muted ? (lang === 'ta' ? 'Mic off — tap to unmute' : 'Mic off — tap to unmute') : STATUS_TEXT[status][lang];

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onEnd();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onEnd]);

  const confirmCard = pendingConfirmation && (
    <div className="w-full max-w-md rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-left">
      <p className="text-sm text-amber-100">{pendingConfirmation}</p>
      <p className="mt-1 text-xs text-amber-200/70">
        {lang === 'ta' ? 'சொல்லுங்க “சரி” / “வேணாம்” — அல்லது இங்கே தட்டுங்க.' : 'Say “yes” or “no” — or tap below.'}
      </p>
      <div className="mt-3 flex gap-2">
        <button
          onClick={() => onConfirm(true)}
          className="flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-amber-300"
        >
          <Check size={14} /> {lang === 'ta' ? 'சரி, செய்' : 'Confirm'}
        </button>
        <button
          onClick={() => onConfirm(false)}
          className="rounded-lg border border-white/15 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/5"
        >
          {lang === 'ta' ? 'வேணாம்' : 'Cancel'}
        </button>
      </div>
    </div>
  );

  if (minimized) {
    return (
      <div className="fixed bottom-6 left-1/2 z-50 flex w-[min(92vw,480px)] -translate-x-1/2 flex-col gap-2">
        {confirmCard}
        <div className="flex items-center gap-3 rounded-full border border-white/10 bg-surface-raised/95 py-2 pl-2 pr-3 shadow-2xl backdrop-blur-xl">
          <button onClick={onExpand} title="Open voice view" className="shrink-0">
            <VoiceOrb status={status} size={36} inputLevelRef={inputLevelRef} outputLevelRef={outputLevelRef} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-slate-100">{assistantCaption || statusText}</p>
            {assistantCaption && <p className="truncate text-[11px] text-slate-500">{statusText}</p>}
          </div>
          <button
            onClick={onToggleMute}
            title={muted ? 'Unmute' : 'Mute'}
            className={`rounded-full p-2 ${muted ? 'bg-red-500/20 text-red-300' : 'text-slate-400 hover:bg-white/5'}`}
          >
            {muted ? <MicOff size={16} /> : <Mic size={16} />}
          </button>
          <button onClick={onExpand} title="Expand" className="rounded-full p-2 text-slate-400 hover:bg-white/5">
            <Maximize2 size={15} />
          </button>
          <button onClick={onEnd} title="End voice chat" className="rounded-full bg-red-500/90 p-2 text-white hover:bg-red-500">
            <X size={15} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center bg-surface/95 px-4 py-6 backdrop-blur-xl"
      role="dialog"
      aria-label="Voice conversation"
    >
      <div className="flex w-full max-w-3xl items-center justify-between">
        <button
          onClick={onCycleLanguage}
          title="Reply language (used from your next voice chat)"
          className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300 hover:bg-white/5"
        >
          {VOICE_LANGUAGE_LABEL[language]}
        </button>
        <button
          onClick={onMinimize}
          title="Minimize — keep talking while you look at the screen"
          className="flex items-center gap-1 rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300 hover:bg-white/5"
        >
          <ChevronDown size={14} /> {lang === 'ta' ? 'திரை பார்க்க' : 'Show screen'}
        </button>
      </div>

      <div className="flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-8 text-center">
        <VoiceOrb status={status} size={180} inputLevelRef={inputLevelRef} outputLevelRef={outputLevelRef} />

        <p className="text-sm text-slate-400" aria-live="polite">
          {statusText}
        </p>

        <div className="min-h-[7rem] space-y-3">
          {assistantCaption && (
            <p className="line-clamp-4 text-xl leading-relaxed text-slate-100 md:text-2xl">{assistantCaption}</p>
          )}
          {userCaption && <p className="line-clamp-2 text-sm italic text-slate-500">“{userCaption}”</p>}
          {!assistantCaption && !userCaption && status === 'listening' && (
            <p className="text-sm text-slate-500">
              {lang === 'ta' ? 'எதுவேணாலும் கேளுங்க — leads, projects, invoices…' : 'Ask anything — leads, projects, invoices…'}
            </p>
          )}
        </div>

        {confirmCard}
        {error && <p className="max-w-md text-sm text-red-300">{error}</p>}
      </div>

      <div className="flex items-center gap-6 pb-2">
        <button
          onClick={onToggleMute}
          title={muted ? 'Unmute' : 'Mute'}
          className={`flex h-14 w-14 items-center justify-center rounded-full border transition-colors ${
            muted ? 'border-red-500/50 bg-red-500/20 text-red-300' : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
          }`}
        >
          {muted ? <MicOff size={22} /> : <Mic size={22} />}
        </button>
        <button
          onClick={onEnd}
          title="End voice chat (Esc)"
          className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500 text-white shadow-lg hover:bg-red-400"
        >
          <X size={24} />
        </button>
      </div>
      <p className="text-[11px] text-slate-600">
        {lang === 'ta'
          ? `முடிக்க “போதும்” சொல்லுங்க · அடுத்த தடவை “${wakeWord}” சொல்லுங்க`
          : `Say “that's all” to finish · Say “${wakeWord}” anytime`}
      </p>
    </div>
  );
}
