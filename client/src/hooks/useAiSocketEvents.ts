import { useEffect } from 'react';
import { getSocket } from '@/lib/socket';
import { useAiWidgetStore } from '@/store/aiWidget.store';
import { useAiChatStore } from '@/store/aiChat.store';
import type { AudioQueue } from '@/lib/audioQueue';

interface ThinkingEvent {
  conversationId: string;
  status: string;
}

interface TokenEvent {
  conversationId: string;
  delta: string;
}

interface AudioChunkEvent {
  conversationId: string;
  index: number;
  audio: ArrayBuffer;
}

// Listens for the orchestrator's one-way progress/streaming pushes
// (server/src/ai-engine/orchestrator.js + streamingSpeaker.js emit these
// to the user's existing auto-joined socket room while a turn is in
// flight). None of these are filtered by conversationId: for a brand-new
// conversation the events fire with a server-assigned id the client
// doesn't have yet (only learned from the REST response after the whole
// turn completes), and since the widget only ever runs one turn at a time
// (send/mic disabled while `sending` is true), any event received here is
// unambiguously for the in-flight turn.
export function useAiSocketEvents(audioQueue: AudioQueue, onAudioChunk?: () => void) {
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
    const audioChunkHandler = (event: AudioChunkEvent) => {
      audioQueue.enqueue(new Blob([event.audio], { type: 'audio/wav' }));
      onAudioChunk?.();
    };

    socket.on('ai:thinking', thinkingHandler);
    socket.on('ai:token', tokenHandler);
    socket.on('ai:audio-chunk', audioChunkHandler);
    return () => {
      socket.off('ai:thinking', thinkingHandler);
      socket.off('ai:token', tokenHandler);
      socket.off('ai:audio-chunk', audioChunkHandler);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setThinkingStatus, appendStreamingDraft, audioQueue]);
}
