import { type PointerEvent, useRef } from 'react';
import { Bot, Loader2, Mic, Volume2 } from 'lucide-react';
import { useAiWidgetStore, type AiStatus } from '@/store/aiWidget.store';

interface AiWidgetBubbleProps {
  status: AiStatus;
  onClick: () => void;
}

const DRAG_THRESHOLD_PX = 4;
const BUBBLE_SIZE = 56;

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

// Plain pointer-event drag (no drag library) — click vs. drag is
// disambiguated by total pointer travel, matching the no-new-dependency
// approach the Whiteboard phase used for its own canvas interactions.
export function AiWidgetBubble({ status, onClick }: AiWidgetBubbleProps) {
  const position = useAiWidgetStore((s) => s.position);
  const setPosition = useAiWidgetStore((s) => s.setPosition);
  const dragRef = useRef<{ startX: number; startY: number; startBottom: number; startRight: number; moved: boolean } | null>(
    null
  );

  function handlePointerDown(e: PointerEvent<HTMLButtonElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startBottom: position.bottom,
      startRight: position.right,
      moved: false,
    };
  }

  function handlePointerMove(e: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) drag.moved = true;
    if (!drag.moved) return;

    const maxRight = window.innerWidth - BUBBLE_SIZE;
    const maxBottom = window.innerHeight - BUBBLE_SIZE;
    setPosition({
      right: Math.min(maxRight, Math.max(8, drag.startRight - dx)),
      bottom: Math.min(maxBottom, Math.max(8, drag.startBottom - dy)),
    });
  }

  function handlePointerUp(e: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    dragRef.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    if (!drag?.moved) onClick();
  }

  const Icon = STATUS_ICON[status];

  return (
    <button
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      style={{ bottom: position.bottom, right: position.right }}
      title="AI CEO Assistant (Ctrl+Space)"
      className={`fixed z-40 flex h-14 w-14 touch-none items-center justify-center rounded-full border border-white/10 bg-surface-raised/70 text-accent-hover shadow-2xl backdrop-blur-xl transition-transform hover:scale-105 ${STATUS_ANIMATION[status]}`}
    >
      <Icon size={24} className={status === 'thinking' ? 'animate-spin' : ''} />
    </button>
  );
}
