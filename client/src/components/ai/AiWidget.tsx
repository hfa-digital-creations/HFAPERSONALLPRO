import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { useAuthStore } from '@/store/auth.store';
import { useAiChatStore, WELCOME_MESSAGE, type ToolResult } from '@/store/aiChat.store';
import { useAiWidgetStore, type AiStatus } from '@/store/aiWidget.store';
import { useAiContextStore } from '@/store/aiContext.store';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { useWakeWordListener } from '@/hooks/useWakeWordListener';
import { useAiWidgetShortcut } from '@/hooks/useAiWidgetShortcut';
import { useAiContextRoute } from '@/hooks/useAiContextRoute';
import { useAiSocketEvents } from '@/hooks/useAiSocketEvents';
import { createAudioQueue } from '@/lib/audioQueue';
import { AiWidgetBubble } from './AiWidgetBubble';
import { AiChatPanel } from './AiChatPanel';

interface VoiceStatus {
  sttAvailable: boolean;
  ttsAvailable: boolean;
}

const MODE_CONTAINER_CLASS: Record<'compact' | 'fullscreen' | 'dock', string> = {
  compact:
    'fixed z-40 flex h-[560px] w-[380px] max-h-[80vh] flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-raised/90 shadow-2xl backdrop-blur-xl',
  dock: 'fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col overflow-hidden border-l border-surface-border bg-surface shadow-2xl',
  fullscreen:
    'fixed inset-4 z-40 flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-raised/95 shadow-2xl backdrop-blur-xl md:inset-10',
};

// Mounted once in AppShell (outside <Outlet/>) so the conversation, mic
// stream, and wake-word listener all survive route navigation — the bug
// this phase fixes was AiAssistantPage tearing all of this down on unmount.
export function AiWidget() {
  useAiWidgetShortcut();
  useAiContextRoute();
  const navigate = useNavigate();

  const isOpen = useAiWidgetStore((s) => s.isOpen);
  const mode = useAiWidgetStore((s) => s.mode);
  const close = useAiWidgetStore((s) => s.close);
  const open = useAiWidgetStore((s) => s.open);
  const setStatus = useAiWidgetStore((s) => s.setStatus);
  const speakReplies = useAiWidgetStore((s) => s.speakReplies);
  const position = useAiWidgetStore((s) => s.position);
  const setThinkingStatus = useAiWidgetStore((s) => s.setThinkingStatus);

  const conversationId = useAiChatStore((s) => s.conversationId);
  const sending = useAiChatStore((s) => s.sending);
  const transcribing = useAiChatStore((s) => s.transcribing);
  const setMessages = useAiChatStore((s) => s.setMessages);
  const appendMessage = useAiChatStore((s) => s.appendMessage);
  const setConversationId = useAiChatStore((s) => s.setConversationId);
  const setConversations = useAiChatStore((s) => s.setConversations);
  const setSending = useAiChatStore((s) => s.setSending);
  const setTranscribing = useAiChatStore((s) => s.setTranscribing);
  const setLoadingHistory = useAiChatStore((s) => s.setLoadingHistory);
  const clearStreamingDraft = useAiChatStore((s) => s.clearStreamingDraft);
  const resetToNewChat = useAiChatStore((s) => s.resetToNewChat);

  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const { isRecording, start, stop } = useVoiceRecorder();
  const user = useAuthStore((s) => s.user);
  const wakeWord = user?.wake_word || 'Hi Dude';

  // Lazily-created once per mount — a stateful queue instance, not
  // reactive data, so it lives in a ref rather than a store (mirrors how
  // this codebase avoids putting non-serializable objects in Zustand).
  const audioQueueRef = useRef(createAudioQueue(setIsSpeaking));
  const audioChunksThisTurnRef = useRef(0);

  useAiSocketEvents(audioQueueRef.current, () => {
    audioChunksThisTurnRef.current += 1;
  });

  useEffect(() => {
    api
      .get('/voice/status')
      .then(({ data }) => setVoiceStatus(data))
      .catch(() => setVoiceStatus({ sttAvailable: false, ttsAvailable: false }));
  }, []);

  useEffect(() => {
    api
      .get('/ai/conversations')
      .then(async ({ data }) => {
        setConversations(data.conversations);
        const mostRecent = data.conversations[0];
        if (mostRecent) {
          await loadConversation(mostRecent.id);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingHistory(false));
    // Runs once on mount, same as the page it replaces.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadConversation(id: string) {
    const { data } = await api.get(`/ai/conversations/${id}`);
    setConversationId(id);
    setMessages(
      data.messages.length > 0
        ? data.messages.map((m: { role: 'user' | 'assistant'; content: string }) => ({
            role: m.role,
            content: m.content,
          }))
        : [WELCOME_MESSAGE]
    );
  }

  function startNewChat() {
    resetToNewChat();
  }

  // Fallback for turns that streamed no audio at all — the stub AI
  // provider (no streaming support) and any turn where Piper synthesis
  // failed mid-stream both land here. Reuses the same audio queue so
  // playback/barge-in behavior stays identical either way; the common
  // case (ollama provider, Piper healthy) never reaches this because
  // streamingSpeaker.js already pushed every sentence during generation.
  async function ensureSpoken(text: string, shouldSpeak: boolean) {
    if (!shouldSpeak || audioChunksThisTurnRef.current > 0) return;
    try {
      const { data } = await api.post('/voice/speak', { text }, { responseType: 'blob' });
      audioQueueRef.current.enqueue(data as Blob);
    } catch {
      // Non-critical — chat still works without audio playback.
    }
  }

  function applyToolResults(toolResults?: ToolResult[]) {
    const navigateTo = toolResults?.find((r) => typeof r.meta?.navigate === 'string')?.meta?.navigate as
      | string
      | undefined;
    if (navigateTo) navigate(navigateTo);
  }

  async function sendMessage(text: string) {
    appendMessage({ role: 'user', content: text });
    setSending(true);
    clearStreamingDraft();
    audioChunksThisTurnRef.current = 0;
    const shouldSpeak = speakReplies && !!voiceStatus?.ttsAvailable;

    try {
      const { route, routeLabel, entity } = useAiContextStore.getState();
      const { data } = await api.post('/ai/chat', {
        conversationId,
        message: text,
        speak: shouldSpeak,
        context: { route, routeLabel, entity },
      });
      const isNewConversation = !conversationId;
      setConversationId(data.conversationId);

      if (data.status === 'pending_confirmation') {
        clearStreamingDraft();
        const approved = await confirmAction({
          title: 'Confirm action',
          message: data.summary,
          danger: true,
        });
        audioChunksThisTurnRef.current = 0;
        const { data: confirmData } = await api.post('/ai/chat/confirm', {
          conversationId: data.conversationId,
          confirmationId: data.confirmationId,
          approved,
          speak: shouldSpeak,
        });
        clearStreamingDraft();
        appendMessage({ role: 'assistant', content: confirmData.reply, toolResults: confirmData.toolResults });
        await ensureSpoken(confirmData.reply, shouldSpeak);
        applyToolResults(confirmData.toolResults);
      } else {
        clearStreamingDraft();
        appendMessage({ role: 'assistant', content: data.reply, toolResults: data.toolResults });
        await ensureSpoken(data.reply, shouldSpeak);
        applyToolResults(data.toolResults);
      }

      if (isNewConversation) {
        api
          .get('/ai/conversations')
          .then(({ data }) => setConversations(data.conversations))
          .catch(() => {});
      }
    } catch {
      clearStreamingDraft();
      appendMessage({ role: 'assistant', content: 'Something went wrong reaching the AI engine. Please try again.' });
    } finally {
      setSending(false);
      setThinkingStatus(null);
    }
  }

  const wakeListener = useWakeWordListener({
    wakeWord,
    onWake: open,
    onCommand: (text) => sendMessage(text),
    onBargeIn: () => audioQueueRef.current.clear(),
    isBusy: () => sending,
  });

  async function handleMicClick() {
    if (!voiceStatus?.sttAvailable) return;

    if (!isRecording) {
      await start();
      return;
    }

    const blob = await stop();
    setTranscribing(true);
    try {
      const form = new FormData();
      form.append('audio', blob, 'recording.webm');
      const { data } = await api.post('/voice/transcribe', form);
      if (data.text?.trim()) {
        await sendMessage(data.text.trim());
      }
    } catch {
      appendMessage({ role: 'assistant', content: "I couldn't hear that clearly — try again?" });
    } finally {
      setTranscribing(false);
    }
  }

  // Single derived status drives the bubble's pulse/wave/glow animation —
  // priority order matters: an in-flight request always shows "thinking"
  // even if the mic is technically still "recording" from the moment before.
  useEffect(() => {
    let next: AiStatus = 'idle';
    if (sending || transcribing) next = 'thinking';
    else if (isRecording || (wakeListener.enabled && wakeListener.state !== 'idle')) next = 'listening';
    else if (isSpeaking) next = 'speaking';
    setStatus(next);
  }, [sending, transcribing, isRecording, isSpeaking, wakeListener.enabled, wakeListener.state, setStatus]);

  const status = useAiWidgetStore((s) => s.status);

  return (
    <>
      <AiWidgetBubble status={status} onClick={() => (isOpen ? close() : open())} />
      {isOpen && (
        <div
          className={MODE_CONTAINER_CLASS[mode]}
          style={mode === 'compact' ? { bottom: position.bottom + 68, right: position.right } : undefined}
        >
          <AiChatPanel
            onSendText={sendMessage}
            onMicClick={handleMicClick}
            isRecording={isRecording}
            wakeListener={wakeListener}
            wakeWord={wakeWord}
            voiceStatus={voiceStatus}
            onLoadConversation={loadConversation}
            onStartNewChat={startNewChat}
            onMinimize={close}
          />
        </div>
      )}
    </>
  );
}
