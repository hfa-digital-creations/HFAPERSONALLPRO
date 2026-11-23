import { type ChangeEvent, type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import type { useWidgetDrag } from './useWidgetDrag';
import {
  Bot,
  Ear,
  EarOff,
  History,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  PanelRight,
  Plus,
  Send,
  Square,
  User,
  Wand2,
  X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { useAiChatStore } from '@/store/aiChat.store';
import { useAiWidgetStore, type AiWidgetMode } from '@/store/aiWidget.store';
import type { LiveVoiceStatus } from '@/hooks/useGeminiLiveVoice';
import { Button } from '@/components/ui/Button';
import { ToolResultCard } from './ToolResultCard';

interface AiChatPanelProps {
  onSendText: (text: string) => void;
  onMicClick: () => void;
  voiceStatus: LiveVoiceStatus;
  voiceError: string | null;
  wakeWordEnabled: boolean;
  wakeWordError: string | null;
  wakeWordLabel: string;
  onToggleWakeWord: () => void;
  onLoadConversation: (id: string) => void;
  onStartNewChat: () => void;
  onMinimize: () => void;
  /** Compact mode only: dragging the header moves the whole widget. */
  dragHandleProps?: ReturnType<typeof useWidgetDrag>;
}

const MODE_OPTIONS: { mode: AiWidgetMode; icon: typeof Minimize2; label: string }[] = [
  { mode: 'compact', icon: Minimize2, label: 'Compact' },
  { mode: 'dock', icon: PanelRight, label: 'Dock' },
  { mode: 'fullscreen', icon: Maximize2, label: 'Full screen' },
];

// Wispr Flow (desktop app) types dictated text into whatever box has
// focus by pasting it in. When this is on, text that arrives that way is
// sent automatically after a short pause — no Enter needed.
const AUTO_SEND_KEY = 'hfa-ai-auto-send-dictation';
const AUTO_SEND_DELAY_MS = 1200;

function readAutoSend(): boolean {
  try {
    return localStorage.getItem(AUTO_SEND_KEY) !== '0';
  } catch {
    return true;
  }
}

export function AiChatPanel({
  onSendText,
  onMicClick,
  voiceStatus,
  voiceError,
  wakeWordEnabled,
  wakeWordError,
  wakeWordLabel,
  onToggleWakeWord,
  onLoadConversation,
  onStartNewChat,
  onMinimize,
  dragHandleProps,
}: AiChatPanelProps) {
  const [input, setInput] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [autoSendDictation, setAutoSendDictation] = useState(readAutoSend);
  const [dictationPending, setDictationPending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const autoSendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef(input);
  inputRef.current = input;

  const messages = useAiChatStore((s) => s.messages);
  const conversations = useAiChatStore((s) => s.conversations);
  const conversationId = useAiChatStore((s) => s.conversationId);
  const sending = useAiChatStore((s) => s.sending);
  const loadingHistory = useAiChatStore((s) => s.loadingHistory);
  const streamingDraft = useAiChatStore((s) => s.streamingDraft);

  const mode = useAiWidgetStore((s) => s.mode);
  const setMode = useAiWidgetStore((s) => s.setMode);
  const thinkingStatus = useAiWidgetStore((s) => s.thinkingStatus);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingDraft]);

  useEffect(() => () => {
    if (autoSendTimer.current) clearTimeout(autoSendTimer.current);
  }, []);

  function cancelAutoSend() {
    if (autoSendTimer.current) clearTimeout(autoSendTimer.current);
    autoSendTimer.current = null;
    setDictationPending(false);
  }

  function submitText(raw: string) {
    cancelAutoSend();
    const text = raw.trim();
    if (!text || sending) return;
    setInput('');
    onSendText(text);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submitText(input);
  }

  // Real typing cancels a pending auto-send (you're editing the dictation).
  // Ctrl/Cmd combos are ignored — Wispr Flow inserts text via a simulated
  // Ctrl+V, which must not count as "the user is typing".
  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.ctrlKey || e.metaKey || e.key === 'Control' || e.key === 'Meta') return;
    if (e.key !== 'Enter') cancelAutoSend();
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const next = e.target.value;
    const inputType = (e.nativeEvent as InputEvent).inputType;
    const addedChars = next.length - input.length;
    setInput(next);
    if (!autoSendDictation) return;
    // Keystrokes add one character at a time; a dictation lands as a paste
    // or as one multi-character insert.
    const looksDictated = inputType === 'insertFromPaste' || inputType === 'insertFromDrop' || addedChars > 3;
    if (looksDictated && next.trim()) {
      if (autoSendTimer.current) clearTimeout(autoSendTimer.current);
      setDictationPending(true);
      autoSendTimer.current = setTimeout(() => submitText(inputRef.current), AUTO_SEND_DELAY_MS);
    }
  }

  function toggleAutoSend() {
    const next = !autoSendDictation;
    setAutoSendDictation(next);
    if (!next) cancelAutoSend();
    try {
      localStorage.setItem(AUTO_SEND_KEY, next ? '1' : '0');
    } catch {
      // Not remembered in private mode — fine.
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div
        {...dragHandleProps}
        title={dragHandleProps ? 'Drag to move' : undefined}
        className={`flex items-center justify-between border-b border-surface-border px-4 py-3 ${dragHandleProps ? 'cursor-grab touch-none select-none active:cursor-grabbing' : ''}`}
      >
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/15 text-accent-hover">
            <Bot size={16} />
          </div>
          <p className="text-sm font-semibold text-slate-100">AI CEO</p>
        </div>
        <div className="flex items-center gap-1">
          {MODE_OPTIONS.filter((o) => o.mode !== mode).map(({ mode: m, icon: Icon, label }) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              title={label}
              className="rounded-md p-1.5 text-slate-500 hover:bg-surface-raised hover:text-slate-200"
            >
              <Icon size={14} />
            </button>
          ))}
          <button
            onClick={onMinimize}
            title="Minimize"
            className="rounded-md p-1.5 text-slate-500 hover:bg-surface-raised hover:text-slate-200"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-surface-border px-3 py-2">
        <div className="relative">
          <button
            onClick={() => setShowHistory((v) => !v)}
            title="Conversation history"
            className="flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-surface-border px-2.5 py-1.5 text-xs text-slate-400 hover:bg-surface-raised"
          >
            <History size={13} />
            History
          </button>
          {showHistory && (
            <div className="absolute left-0 z-30 mt-2 w-64 rounded-lg border border-surface-border bg-surface-raised shadow-lg">
              <div className="scrollbar-thin max-h-72 overflow-y-auto p-1">
                {conversations.length === 0 && (
                  <p className="px-3 py-3 text-xs text-slate-500">No past conversations yet.</p>
                )}
                {conversations.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      onLoadConversation(c.id);
                      setShowHistory(false);
                    }}
                    className={`block w-full truncate rounded-md px-3 py-2 text-left text-xs hover:bg-surface ${
                      c.id === conversationId ? 'text-accent-hover' : 'text-slate-300'
                    }`}
                  >
                    {c.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <button
          onClick={onStartNewChat}
          title="Start a new conversation"
          className="flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-surface-border px-2.5 py-1.5 text-xs text-slate-400 hover:bg-surface-raised"
        >
          <Plus size={13} />
          New
        </button>
        <button
          onClick={onToggleWakeWord}
          title={
            wakeWordEnabled
              ? `Hands-free is on — say "${wakeWordLabel}" anytime. Click to turn off.`
              : `Turn on hands-free: say "${wakeWordLabel}" to talk to me`
          }
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
            wakeWordEnabled
              ? 'border-accent bg-accent/15 text-accent-hover'
              : 'border-surface-border text-slate-400 hover:bg-surface-raised'
          }`}
        >
          {wakeWordEnabled ? <Ear size={13} className="animate-pulse" /> : <EarOff size={13} />}
          {wakeWordEnabled ? `"${wakeWordLabel}"` : 'Hands-free'}
        </button>
        <button
          onClick={toggleAutoSend}
          title={
            autoSendDictation
              ? 'Auto-send dictation is on: text dictated with Wispr Flow (or pasted) is sent automatically. Click to turn off.'
              : 'Auto-send dictation is off. Click to send Wispr Flow dictation automatically.'
          }
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
            autoSendDictation
              ? 'border-accent/60 text-accent-hover'
              : 'border-surface-border text-slate-500 hover:bg-surface-raised'
          }`}
        >
          <Wand2 size={13} />
          Auto-send
        </button>
      </div>

      {(voiceError || wakeWordError) && (
        <div className="mx-3 mt-2 rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-300">
          {voiceError || wakeWordError}
        </div>
      )}

      <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto p-4">
        {loadingHistory && <p className="text-xs text-slate-500">Loading conversation…</p>}
        {messages.map((m, i) => (
          <div key={i} className={`flex gap-2 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                m.role === 'user' ? 'bg-accent/20 text-accent-hover' : 'bg-surface-border text-slate-300'
              }`}
            >
              {m.role === 'user' ? <User size={14} /> : <Bot size={14} />}
            </div>
            <div
              className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${
                m.role === 'user' ? 'bg-accent text-white' : 'bg-surface-border text-slate-200'
              }`}
            >
              {m.role === 'assistant' ? (
                <div className="prose-chat">
                  <ReactMarkdown>{m.content}</ReactMarkdown>
                  {m.toolResults?.map((r, ri) => <ToolResultCard key={ri} result={r} />)}
                </div>
              ) : (
                m.content
              )}
            </div>
          </div>
        ))}
        {sending && streamingDraft && (
          <div className="flex gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-border text-slate-300">
              <Bot size={14} />
            </div>
            <div className="max-w-[80%] rounded-xl bg-surface-border px-3 py-2 text-sm text-slate-200">
              <div className="prose-chat">
                <ReactMarkdown>{streamingDraft}</ReactMarkdown>
              </div>
            </div>
          </div>
        )}
        {thinkingStatus && sending && (
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
            {thinkingStatus}
          </p>
        )}
        <div ref={bottomRef} />
      </div>

      {dictationPending && (
        <p className="border-t border-surface-border px-3 pt-2 text-[11px] text-slate-500">
          Sending your dictation… start typing to edit instead.
        </p>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-surface-border p-3">
        <button
          type="button"
          onClick={onMicClick}
          title={voiceStatus === 'idle' ? 'Talk to me (voice conversation) — Ctrl+Alt' : 'End voice conversation — Ctrl+Alt'}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
            voiceStatus !== 'idle'
              ? 'border-red-500 bg-red-500/15 text-red-400'
              : 'border-surface-border text-slate-400 hover:bg-surface-raised'
          }`}
        >
          {voiceStatus === 'connecting' ? (
            <Loader2 size={16} className="animate-spin" />
          ) : voiceStatus !== 'idle' ? (
            <Square size={14} />
          ) : (
            <Mic size={16} />
          )}
        </button>
        <input
          value={input}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={`Type, dictate with Wispr Flow, or tap the mic and talk`}
          className="flex-1 rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <Button type="submit" disabled={sending || !input.trim()}>
          <Send size={15} />
        </Button>
      </form>
    </div>
  );
}
