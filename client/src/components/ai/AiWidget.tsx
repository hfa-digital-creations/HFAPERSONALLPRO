import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { useAuthStore } from '@/store/auth.store';
import { useAiChatStore, WELCOME_MESSAGE, type ToolResult } from '@/store/aiChat.store';
import { useAiWidgetStore, type AiStatus } from '@/store/aiWidget.store';
import { useAiContextStore } from '@/store/aiContext.store';
import { useGeminiLiveVoice, type VoiceLanguage } from '@/hooks/useGeminiLiveVoice';
import { useWakeWordListener } from '@/hooks/useWakeWordListener';
import { useAiWidgetShortcut } from '@/hooks/useAiWidgetShortcut';
import { useAiContextRoute } from '@/hooks/useAiContextRoute';
import { useAiSocketEvents } from '@/hooks/useAiSocketEvents';
import { DEFAULT_WAKE_WORD } from '@/lib/voiceText';
import { getVoiceLanguage, setVoiceLanguage } from '@/lib/voicePrefs';
import { AiWidgetBubble } from './AiWidgetBubble';
import { BUBBLE_SIZE, useKeepBubbleOnScreen, useWidgetDrag } from './useWidgetDrag';
import { AiChatPanel } from './AiChatPanel';
import { VoiceModeOverlay } from './VoiceModeOverlay';

const MODE_CONTAINER_CLASS: Record<'compact' | 'fullscreen' | 'dock', string> = {
  compact:
    'fixed z-40 flex h-[560px] w-[380px] max-h-[80vh] flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-raised/90 shadow-2xl backdrop-blur-xl',
  dock: 'fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col overflow-hidden border-l border-surface-border bg-surface shadow-2xl',
  fullscreen:
    'fixed inset-4 z-40 flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface-raised/95 shadow-2xl backdrop-blur-xl md:inset-10',
};

const HANDS_FREE_KEY = 'hfa-ai-hands-free';
const LANGUAGE_CYCLE: VoiceLanguage[] = ['ta', 'en', 'auto'];

function readHandsFree(): boolean {
  try {
    return localStorage.getItem(HANDS_FREE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeHandsFree(on: boolean) {
  try {
    localStorage.setItem(HANDS_FREE_KEY, on ? '1' : '0');
  } catch {
    // Private mode etc. — just won't be remembered.
  }
}

// Mounted once in AppShell (outside <Outlet/>) so the conversation and any
// active voice session survive route navigation.
export function AiWidget() {
  useAiWidgetShortcut();
  useAiContextRoute();
  const navigate = useNavigate();

  const user = useAuthStore((s) => s.user);
  const wakeWordText = user?.wake_word?.trim() || DEFAULT_WAKE_WORD;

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
  const appendVoiceText = useAiChatStore((s) => s.appendVoiceText);
  const attachVoiceToolResult = useAiChatStore((s) => s.attachVoiceToolResult);
  const setConversationId = useAiChatStore((s) => s.setConversationId);
  const setConversations = useAiChatStore((s) => s.setConversations);
  const setSending = useAiChatStore((s) => s.setSending);
  const setLoadingHistory = useAiChatStore((s) => s.setLoadingHistory);
  const clearStreamingDraft = useAiChatStore((s) => s.clearStreamingDraft);
  const resetToNewChat = useAiChatStore((s) => s.resetToNewChat);
  const bumpGeneration = useAiChatStore((s) => s.bumpGeneration);

  const [voiceMinimized, setVoiceMinimized] = useState(false);
  const [voiceLanguage, setVoiceLanguageState] = useState<VoiceLanguage>(getVoiceLanguage);

  useAiSocketEvents();

  function refreshConversations() {
    api
      .get('/ai/conversations')
      .then(({ data }) => setConversations(data.conversations))
      .catch(() => {});
  }

  // Realtime speech-to-speech (Gemini Live). Captions stream into the chat
  // as one growing message per turn; the server saves the transcript as a
  // normal conversation.
  const liveVoice = useGeminiLiveVoice({
    onTranscript: ({ role, text }) => appendVoiceText(role, text),
    onToolResult: (result) => {
      if (result.meta) attachVoiceToolResult({ tool: result.toolName, meta: result.meta });
      const navigateTo = typeof result.meta?.navigate === 'string' ? result.meta.navigate : null;
      if (navigateTo) {
        navigate(navigateTo);
        // Let the user see the page it opened while the conversation goes on.
        setVoiceMinimized(true);
      }
    },
    onConversation: (id) => {
      setConversationId(id);
      refreshConversations();
    },
    onEnd: () => {
      setVoiceMinimized(false);
      wakeWord.resume();
      refreshConversations();
    },
  });

  function startVoice(initialCommand?: string) {
    if (liveVoice.isActive) return;
    wakeWord.pause();
    // A voice chat is its own conversation (the server saves it as one).
    resetToNewChat();
    setVoiceMinimized(false);
    const { route, routeLabel, entity } = useAiContextStore.getState();
    void liveVoice.start({ context: { route, routeLabel, entity }, language: voiceLanguage, initialCommand });
  }

  const wakeWord = useWakeWordListener({
    wakeWord: wakeWordText,
    onWake: (remainder) => {
      // "Hey HFA, show me today's leads" -> act on it right away;
      // just "Hey HFA" -> it greets you and asks what to do.
      const saidCommand = remainder.trim().split(/\s+/).filter(Boolean).length >= 2;
      startVoice(saidCommand ? remainder : undefined);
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
    if (readHandsFree()) wakeWord.start();
    // Runs once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadConversation(id: string) {
    // Switching context while something async is in flight for the
    // *previous* context must not let that stale work land here.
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

  function applyToolResults(toolResults?: ToolResult[]) {
    const navigateTo = toolResults?.find((r) => typeof r.meta?.navigate === 'string')?.meta?.navigate as
      | string
      | undefined;
    if (navigateTo) navigate(navigateTo);
  }

  async function sendMessage(text: string) {
    // Snapshot the conversation "generation": if the user starts a new chat
    // or loads other history before this resolves, bail out of every
    // state-mutating step instead of letting a stale reply land on screen.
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
        const approved = await confirmAction({ title: 'Confirm action', message: data.summary, danger: true });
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

      if (isNewConversation) refreshConversations();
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
    if (liveVoice.isActive) liveVoice.stop();
    else startVoice();
  }

  // Ctrl+Alt (pressed together, nothing else) toggles the voice agent from
  // anywhere. Fires on release, and only if no other key was pressed while
  // they were held, so Ctrl+Alt+Del / AltGr typing never trigger it.
  const micClickRef = useRef(handleMicClick);
  micClickRef.current = handleMicClick;
  useEffect(() => {
    let armed = false;
    let spoiled = false;
    function onKeyDown(e: KeyboardEvent) {
      const isModifier = e.key === 'Control' || e.key === 'Alt' || e.key === 'AltGraph';
      if (!isModifier) {
        spoiled = true;
        return;
      }
      if (e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey) {
        if (!armed) spoiled = false;
        armed = true;
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.key !== 'Control' && e.key !== 'Alt' && e.key !== 'AltGraph') return;
      if (armed && !spoiled) micClickRef.current();
      armed = false;
      spoiled = false;
    }
    const reset = () => {
      armed = false;
      spoiled = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', reset);
    };
  }, []);

  function toggleHandsFree() {
    if (wakeWord.enabled) {
      wakeWord.stop();
      writeHandsFree(false);
    } else {
      wakeWord.start();
      writeHandsFree(true);
    }
  }

  function cycleLanguage() {
    const next = LANGUAGE_CYCLE[(LANGUAGE_CYCLE.indexOf(voiceLanguage) + 1) % LANGUAGE_CYCLE.length];
    setVoiceLanguageState(next);
    setVoiceLanguage(next);
  }

  // A voice session that failed closes its overlay — surface the error in
  // the chat panel instead of failing silently.
  useEffect(() => {
    if (liveVoice.error && !liveVoice.isActive) open();
  }, [liveVoice.error, liveVoice.isActive, open]);

  // Single derived status drives the bubble's animation.
  useEffect(() => {
    let next: AiStatus = 'idle';
    if (liveVoice.status === 'speaking') next = 'speaking';
    else if (liveVoice.status === 'listening' || liveVoice.status === 'connecting') next = 'listening';
    else if (liveVoice.status === 'thinking' || sending) next = 'thinking';
    else if (wakeWord.enabled && wakeWord.state === 'listening') next = 'listening';
    setStatus(next);
  }, [sending, liveVoice.status, wakeWord.enabled, wakeWord.state, setStatus]);

  const status = useAiWidgetStore((s) => s.status);

  // Drag-to-move: the bubble and (in compact mode) the panel's header both move the widget.
  useKeepBubbleOnScreen();
  const headerDrag = useWidgetDrag();
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Open the compact panel wherever it fits next to the bubble — above it
  // normally, below it when the bubble has been dragged near the top, and
  // shifted sideways so it never runs off the left edge.
  const compactStyle = (() => {
    const panelH = Math.min(560, viewport.h * 0.8);
    const panelW = Math.min(380, viewport.w - 16);
    const right = Math.max(8, Math.min(position.right, viewport.w - panelW - 8));
    const spaceAbove = viewport.h - (position.bottom + BUBBLE_SIZE) - 12;
    if (spaceAbove >= panelH) return { bottom: position.bottom + BUBBLE_SIZE + 12, right };
    const top = viewport.h - position.bottom + 12;
    if (viewport.h - top - 8 >= panelH) return { top, right };
    return { top: 8, right: position.right + BUBBLE_SIZE + 12 + panelW <= viewport.w ? position.right + BUBBLE_SIZE + 12 : right };
  })();

  // Docked / full-screen panels cover the bubble's area and have their own
  // minimise button, so the bubble steps aside while they're open.
  const showBubble = !(isOpen && mode !== 'compact');

  return (
    <>
      {showBubble && <AiWidgetBubble status={status} onClick={() => (isOpen ? close() : open())} />}
      {isOpen && (
        <div
          className={MODE_CONTAINER_CLASS[mode]}
          style={mode === 'compact' ? compactStyle : undefined}
        >
          <AiChatPanel
            onSendText={sendMessage}
            onMicClick={handleMicClick}
            voiceStatus={liveVoice.status}
            voiceError={liveVoice.isActive ? null : liveVoice.error}
            wakeWordEnabled={wakeWord.enabled}
            wakeWordError={wakeWord.error}
            wakeWordLabel={wakeWordText}
            onToggleWakeWord={toggleHandsFree}
            onLoadConversation={loadConversation}
            onStartNewChat={resetToNewChat}
            onMinimize={close}
            dragHandleProps={mode === 'compact' ? headerDrag : undefined}
          />
        </div>
      )}
      {liveVoice.isActive && (
        <VoiceModeOverlay
          status={liveVoice.status}
          muted={liveVoice.muted}
          minimized={voiceMinimized}
          userCaption={liveVoice.userCaption}
          assistantCaption={liveVoice.assistantCaption}
          pendingConfirmation={liveVoice.pendingConfirmation}
          error={liveVoice.error}
          language={voiceLanguage}
          wakeWord={wakeWordText}
          inputLevelRef={liveVoice.inputLevelRef}
          outputLevelRef={liveVoice.outputLevelRef}
          onToggleMute={liveVoice.toggleMute}
          onEnd={liveVoice.stop}
          onMinimize={() => setVoiceMinimized(true)}
          onExpand={() => setVoiceMinimized(false)}
          onConfirm={liveVoice.confirm}
          onCycleLanguage={cycleLanguage}
        />
      )}
    </>
  );
}
