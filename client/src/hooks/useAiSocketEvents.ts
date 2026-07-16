import { useEffect } from 'react';
import { getSocket } from '@/lib/socket';
import { useAiWidgetStore } from '@/store/aiWidget.store';

interface ThinkingEvent {
  conversationId: string;
  status: string;
}

// Listens for the orchestrator's one-way "thinking…" progress pushes
// (server/src/ai-engine/orchestrator.js emits ai:thinking to the user's
// existing auto-joined socket room while a tool call is in flight).
// Not filtered by conversationId: for a brand-new conversation the events
// fire with a server-assigned id the client doesn't have yet (it only
// learns it from the REST response after the whole turn completes), and
// since the widget only ever runs one turn at a time (send/mic disabled
// while `sending` is true), any event received here is unambiguously for
// the in-flight turn. AiWidget.tsx clears thinkingStatus once that REST
// call resolves — this hook only ever sets it.
export function useAiSocketEvents() {
  const setThinkingStatus = useAiWidgetStore((s) => s.setThinkingStatus);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const handler = (event: ThinkingEvent) => setThinkingStatus(event.status);
    socket.on('ai:thinking', handler);
    return () => {
      socket.off('ai:thinking', handler);
    };
  }, [setThinkingStatus]);
}
