import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { useAiChatStore, WELCOME_MESSAGE, type ToolResult } from '@/store/aiChat.store';
import { useAiWidgetStore, type AiStatus } from '@/store/aiWidget.store';
import { useAiContextStore } from '@/store/aiContext.store';
import { useGeminiLiveVoice } from '@/hooks/useGeminiLiveVoice';
import { useWakeWordListener } from '@/hooks/useWakeWordListener';
import { useAiWidgetShortcut } from '@/hooks/useAiWidgetShortcut';
import { useAiContextRoute } from '@/hooks/useAiContextRoute';
import { useAiSocketEvents } from '@/hooks/useAiSocketEvents';
import { AiWidgetBubble } from './AiWidgetBubble';
import { AiChatPanel } from './AiChatPanel';

const MODE_CONTAINER_CLASS: Record<'compact' | 'fullscreen' | 'dock', string> = {
  compact:
    'fixed z-40 flex h-[560px] w-[380px] max-h-[80vh] flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-raised/90 shadow-2xl backdrop-blur-xl',
  dock: 'fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col overflow-hidden border-l border-surface-border bg-surface shadow-2xl',
  fullscreen:
    'fixed inset-4 z-40 flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-raised/95 shadow-2xl backdrop-blur-xl md:inset-10',
};

// Mounted once in AppShell (outside <Outlet/>) so the conversation and any
// active voice session survive route navigation.
export function AiWidget() {
  useAiWidgetShortcut();
  useAiContextRoute();
  const navigate = useNavigate();

  const isOpen = useAiWidgetStore((s) => s.isOpen);
  const mode = useAiWidgetStore((s) => s.mode);
  const close = useAiWidgetStore((s) => s.close);
  const open = useAiWidgetStore((s) => s.open);
  const setStatus = useAiWidgetStore((s) => s.setStatus);
  const position = useAiWidgetStore((s) => s.position);
  const setThinkingStatus = useAiWidgetStore((s) => s.setThinkingStatus);

  const conversationId = useAiChatStore((s) => s.conversationId);
  const sending = useAiChatStore((s) => s.sending);
  const setMessages = useAiChatStore((s) => s.setMessages);
  const appendMessage = useAiChatStore((s) => s.appendMessage);
  const setConversationId = useAiChatStore((s) => s.setConversationId);
  const setConversations = useAiChatStore((s) => s.setConversations);
  const setSending = useAiChatStore((s) => s.setSending);
  const setLoadingHistory = useAiChatStore((s) => s.setLoadingHistory);
  const clearStreamingDraft = useAiChatStore((s) => s.clearStreamingDraft);
  const resetToNewChat = useAiChatStore((s) => s.resetToNewChat);
  const bumpGeneration = useAiChatStore((s) => s.bumpGeneration);

  useAiSocketEvents();

  // Voice turns aren't persisted to the conversations/messages tables the
  // way typed chat is (Gemini Live sessions don't round-trip through
  // ai.controller.js) — transcripts are appended here purely for live
  // display during the session. Reloading history afterward won't show
  // them; a real gap, named rather than silently glossed over.
  const liveVoice = useGeminiLiveVoice({
    onTranscript: ({ role, text }) => appendMessage({ role, content: text }),
    // Whether or not wake-word listening happens to be on, resuming it is
    // a no-op unless it actually is (useWakeWordListener's effect only
    // runs when both enabled and !paused) — safe to call unconditionally.
    onEnd: () => wakeWord.resume(),
  });

  // Passive "Hi Dude" detection — cheap, clip-based, independent of the
  // (metered, 15-minute-capped) Live connection above. Firing pauses
  // itself and hands off to the Live session for the actual multi-command
  // conversation; the Live session's own idle timeout drops back here via
  // onEnd once the user goes quiet for a couple seconds.
  const wakeWord = useWakeWordListener({
    onWake: () => {
      wakeWord.pause();
      const { route, routeLabel, entity } = useAiContextStore.getState();
      open();
      liveVoice.start({ route, routeLabel, entity });
    },
  });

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
    // Same staleness class as sendMessage below — switching context while
    // something else async is in flight for the *previous* context must
    // not let that stale work land here once it resolves.
    bumpGeneration();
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

  function applyToolResults(toolResults?: ToolResult[]) {
    const navigateTo = toolResults?.find((r) => typeof r.meta?.navigate === 'string')?.meta?.navigate as
      | string
      | undefined;
    if (navigateTo) navigate(navigateTo);
  }

  async function sendMessage(text: string) {
    // Snapshot which "conversation context" this call belongs to. If the
    // user starts a new chat or loads different history before this
    // resolves, chatGeneration will have moved on — bail out of every
    // state-mutating step below rather than let a reply to an old question
    // silently land in whatever's on screen now. Confirmed live before
    // this fix: clicking "New" mid-request let the stale reply leak into
    // the fresh, supposedly-empty conversation (and silently reverted
    // conversationId back to the old thread).
    const generation = useAiChatStore.getState().chatGeneration;
    const isCurrent = () => useAiChatStore.getState().chatGeneration === generation;

    appendMessage({ role: 'user', content: text });
    setSending(true);
    clearStreamingDraft();

    try {
      const { route, routeLabel, entity } = useAiContextStore.getState();
      const { data } = await api.post('/ai/chat', {
        conversationId,
        message: text,
        context: { route, routeLabel, entity },
      });
      if (!isCurrent()) return;

      const isNewConversation = !conversationId;
      setConversationId(data.conversationId);

      if (data.status === 'pending_confirmation') {
        clearStreamingDraft();
        const approved = await confirmAction({
          title: 'Confirm action',
          message: data.summary,
          danger: true,
        });
        if (!isCurrent()) return;
        const { data: confirmData } = await api.post('/ai/chat/confirm', {
          conversationId: data.conversationId,
          confirmationId: data.confirmationId,
          approved,
        });
        if (!isCurrent()) return;
        clearStreamingDraft();
        appendMessage({ role: 'assistant', content: confirmData.reply, toolResults: confirmData.toolResults });
        applyToolResults(confirmData.toolResults);
      } else {
        clearStreamingDraft();
        appendMessage({ role: 'assistant', content: data.reply, toolResults: data.toolResults });
        applyToolResults(data.toolResults);
      }

      if (isNewConversation) {
        api
          .get('/ai/conversations')
          .then(({ data }) => setConversations(data.conversations))
          .catch(() => {});
      }
    } catch {
      if (!isCurrent()) return;
      clearStreamingDraft();
      appendMessage({ role: 'assistant', content: 'Something went wrong reaching the AI engine. Please try again.' });
    } finally {
      if (isCurrent()) {
        setSending(false);
        setThinkingStatus(null);
      }
    }
  }

  function handleMicClick() {
    if (liveVoice.isActive) {
      liveVoice.stop();
    } else {
      wakeWord.pause();
      const { route, routeLabel, entity } = useAiContextStore.getState();
      liveVoice.start({ route, routeLabel, entity });
    }
  }

  // Single derived status drives the bubble's pulse/wave/glow animation —
  // priority order matters: an in-flight typed-chat request always shows
  // "thinking" even if a voice session happens to be idle-listening at the
  // same moment, and an active Live conversation outranks passive
  // wake-word listening.
  useEffect(() => {
    let next: AiStatus = 'idle';
    if (sending) next = 'thinking';
    else if (liveVoice.status === 'connecting' || liveVoice.status === 'listening') next = 'listening';
    else if (liveVoice.status === 'speaking') next = 'speaking';
    else if (wakeWord.enabled && wakeWord.state === 'listening') next = 'listening';
    setStatus(next);
  }, [sending, liveVoice.status, wakeWord.enabled, wakeWord.state, setStatus]);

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
            liveVoiceStatus={liveVoice.status}
            liveVoiceError={liveVoice.error}
            wakeWordEnabled={wakeWord.enabled}
            wakeWordError={wakeWord.error}
            onToggleWakeWord={() => (wakeWord.enabled ? wakeWord.stop() : wakeWord.start())}
            onLoadConversation={loadConversation}
            onStartNewChat={startNewChat}
            onMinimize={close}
          />
        </div>
      )}
    </>
  );
}
