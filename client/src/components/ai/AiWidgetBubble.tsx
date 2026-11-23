import { Bot, Loader2, Mic, Volume2 } from 'lucide-react';
import { useAiWidgetStore, type AiStatus } from '@/store/aiWidget.store';
import { useWidgetDrag } from './useWidgetDrag';

interface AiWidgetBubbleProps {
  status: AiStatus;
  onClick: () => void;
}

const STATUS_ANIMATION: Record<AiStatus, string> = {
  idle: 'animate-ai-pulse',
  listening: 'animate-ai-wave',
  thinking: 'animate-ai-thinking',
  speaking: 'animate-ai-glow',
};

const STATUS_ICON: Record<AiStatus, typeof Bot> = {
  idle: Bot,
  listening: Mic,
  thinking: Loader2,
  speaking: Volume2,
};

/** The floating AI button — click to open/close, drag to move it anywhere. */
export function AiWidgetBubble({ status, onClick }: AiWidgetBubbleProps) {
  const position = useAiWidgetStore((s) => s.position);
  const drag = useWidgetDrag({ onClick });
  const Icon = STATUS_ICON[status];

  return (
    <button
      {...drag}
      // A keyboard "click" still toggles (pointer handlers only cover pointer input).
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      style={{ bottom: position.bottom, right: position.right }}
      title="AI CEO Assistant — click to open, drag to move (Ctrl+Space · Ctrl+Alt for voice)"
      aria-label="AI assistant"
      className={`fixed z-40 flex h-14 w-14 cursor-grab touch-none select-none items-center justify-center rounded-full border border-white/10 bg-surface-raised/70 text-accent-hover shadow-2xl backdrop-blur-xl transition-transform hover:scale-105 active:cursor-grabbing ${STATUS_ANIMATION[status]}`}
    >
      <Icon size={24} className={status === 'thinking' ? 'animate-spin' : ''} />
    </button>
  );
}
