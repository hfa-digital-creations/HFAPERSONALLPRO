import { type PointerEvent, useEffect, useRef } from 'react';
import { useAiWidgetStore } from '@/store/aiWidget.store';

export const BUBBLE_SIZE = 56;
const DRAG_THRESHOLD_PX = 4;
const MARGIN = 8;

/** Keeps the bubble fully inside the window (position is distance from bottom-right). */
export function clampBubble(pos: { bottom: number; right: number }) {
  return {
    right: Math.min(window.innerWidth - BUBBLE_SIZE - MARGIN, Math.max(MARGIN, pos.right)),
    bottom: Math.min(window.innerHeight - BUBBLE_SIZE - MARGIN, Math.max(MARGIN, pos.bottom)),
  };
}

/**
 * Drag-to-move for the AI widget — used by the round bubble and by the open
 * chat panel's header, so the whole widget can be dragged anywhere. A press
 * that travels less than a few pixels is a click, not a drag. Pointer events
 * cover mouse, touch and pen alike.
 */
export function useWidgetDrag({ onClick }: { onClick?: () => void } = {}) {
  const position = useAiWidgetStore((s) => s.position);
  const setPosition = useAiWidgetStore((s) => s.setPosition);
  const dragRef = useRef<{ startX: number; startY: number; startBottom: number; startRight: number; moved: boolean; id: number } | null>(null);

  function onPointerDown(e: PointerEvent<HTMLElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // In the panel header, let its own buttons (mode, minimise…) work normally.
    const interactive = (e.target as HTMLElement).closest('button, a, input, select, textarea');
    if (interactive && interactive !== e.currentTarget) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startY: e.clientY, startBottom: position.bottom, startRight: position.right, moved: false, id: e.pointerId };
  }

  function onPointerMove(e: PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) drag.moved = true;
    if (!drag.moved) return;
    e.preventDefault();
    setPosition(clampBubble({ right: drag.startRight - dx, bottom: drag.startBottom - dy }));
  }

  function onPointerUp(e: PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!drag.moved) onClick?.();
  }

  function onPointerCancel() {
    dragRef.current = null;
  }

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}

/** Pulls the bubble back on-screen whenever the window is resized. */
export function useKeepBubbleOnScreen() {
  const setPosition = useAiWidgetStore((s) => s.setPosition);
  useEffect(() => {
    const fit = () => {
      const pos = useAiWidgetStore.getState().position;
      const next = clampBubble(pos);
      if (next.right !== pos.right || next.bottom !== pos.bottom) setPosition(next);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [setPosition]);
}
