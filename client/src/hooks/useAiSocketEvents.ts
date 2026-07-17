import { useEffect } from 'react';
import { getSocket } from '@/lib/socket';
import { useAiWidgetStore } from '@/store/aiWidget.store';
import { useAiChatStore } from '@/store/aiChat.store';

interface ThinkingEvent {
  conversationId: string;
  status: string;
}

interface TokenEvent {
  conversationId: string;
  delta: string;
}

// Listens for the typed-chat orchestrator's one-way progress/streaming
// pushes (server/src/ai-engine/orchestrator.js emits these to the user's
// existing auto-joined socket room while a turn is in flight). None of
// these are filtered by conversationId: for a brand-new conversation the
// events fire with a server-assigned id the client doesn't have yet (only
// learned from the REST response after the whole turn completes), and
// since the widget only ever runs one turn at a time (send/mic disabled
// while `sending` is true), any event received here is unambiguously for
// the in-flight turn. Spoken replies are a separate, symmetric mode
// (Phase 45's Gemini Live voice sessions, see useGeminiLiveVoice.ts) with
// their own voice:* socket events, not bolted onto this typed-chat stream
// the way the old ai:audio-chunk event was.
export function useAiSocketEvents() {
  const setThinkingStatus = useAiWidgetStore((s) => s.setThinkingStatus);
  const appendStreamingDraft = useAiChatStore((s) => s.appendStreamingDraft);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const thinkingHandler = (event: ThinkingEvent) => setThinkingStatus(event.status);
    // The first real content token means tool execution (if any) is done
    // and the final reply has started — the "Checking your pipeline…"
    // label from a moment ago would otherwise sit stale above the input
    // for the whole rest of the streaming reply.
    const tokenHandler = (event: TokenEvent) => {
      setThinkingStatus(null);
      appendStreamingDraft(event.delta);
    };

    socket.on('ai:thinking', thinkingHandler);
    socket.on('ai:token', tokenHandler);
    return () => {
      socket.off('ai:thinking', thinkingHandler);
      socket.off('ai:token', tokenHandler);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setThinkingStatus, appendStreamingDraft]);
}
