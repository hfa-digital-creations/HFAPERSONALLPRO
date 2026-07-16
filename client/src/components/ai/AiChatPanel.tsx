import { type FormEvent, useEffect, useRef, useState } from 'react';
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
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { useAiChatStore } from '@/store/aiChat.store';
import { useAiWidgetStore, type AiWidgetMode } from '@/store/aiWidget.store';
import type { WakeListenerState } from '@/hooks/useWakeWordListener';
import { Button } from '@/components/ui/Button';
import { ToolResultCard } from './ToolResultCard';

interface VoiceStatus {
  sttAvailable: boolean;
  ttsAvailable: boolean;
}

interface WakeListenerView {
  enabled: boolean;
  state: WakeListenerState;
  lastHeard: string;
  error: string | null;
  start: () => void;
  stop: () => void;
}

interface AiChatPanelProps {
  onSendText: (text: string) => void;
  onMicClick: () => void;
  isRecording: boolean;
  wakeListener: WakeListenerView;
  wakeWord: string;
  voiceStatus: VoiceStatus | null;
  onLoadConversation: (id: string) => void;
  onStartNewChat: () => void;
  onMinimize: () => void;
}

const MODE_OPTIONS: { mode: AiWidgetMode; icon: typeof Minimize2; label: string }[] = [
  { mode: 'compact', icon: Minimize2, label: 'Compact' },
  { mode: 'dock', icon: PanelRight, label: 'Dock' },
  { mode: 'fullscreen', icon: Maximize2, label: 'Full screen' },
];

export function AiChatPanel({
  onSendText,
  onMicClick,
  isRecording,
  wakeListener,
  wakeWord,
  voiceStatus,
  onLoadConversation,
  onStartNewChat,
  onMinimize,
}: AiChatPanelProps) {
  const [input, setInput] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const messages = useAiChatStore((s) => s.messages);
  const conversations = useAiChatStore((s) => s.conversations);
  const conversationId = useAiChatStore((s) => s.conversationId);
  const sending = useAiChatStore((s) => s.sending);
  const transcribing = useAiChatStore((s) => s.transcribing);
  const loadingHistory = useAiChatStore((s) => s.loadingHistory);
  const streamingDraft = useAiChatStore((s) => s.streamingDraft);

  const mode = useAiWidgetStore((s) => s.mode);
  const setMode = useAiWidgetStore((s) => s.setMode);
  const speakReplies = useAiWidgetStore((s) => s.speakReplies);
  const setSpeakReplies = useAiWidgetStore((s) => s.setSpeakReplies);
  const thinkingStatus = useAiWidgetStore((s) => s.thinkingStatus);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingDraft]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setInput('');
    onSendText(text);
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-surface-border px-4 py-3">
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
        {voiceStatus?.ttsAvailable && (
          <button
            onClick={() => setSpeakReplies(!speakReplies)}
            title={speakReplies ? 'Mute spoken replies' : 'Speak replies aloud'}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-surface-border px-2.5 py-1.5 text-xs text-slate-400 hover:bg-surface-raised"
          >
            {speakReplies ? <Volume2 size={13} /> : <VolumeX size={13} />}
          </button>
        )}
        {voiceStatus?.sttAvailable && (
          <button
            onClick={() => (wakeListener.enabled ? wakeListener.stop() : wakeListener.start())}
            title={
              wakeListener.enabled
                ? `Listening for "${wakeWord}" — click to stop`
                : `Say "${wakeWord}" to activate hands-free`
            }
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
              wakeListener.enabled
                ? 'border-accent bg-accent/15 text-accent-hover'
                : 'border-surface-border text-slate-400 hover:bg-surface-raised'
            }`}
          >
            {wakeListener.enabled ? (
              <Ear size={13} className={wakeListener.state !== 'idle' ? 'animate-pulse' : ''} />
            ) : (
              <EarOff size={13} />
            )}
          </button>
        )}
      </div>

      {wakeListener.error && (
        <div className="mx-3 mt-2 rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-300">
          {wakeListener.error}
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
        {transcribing && <p className="text-xs text-slate-500">Transcribing…</p>}
        {thinkingStatus && sending && (
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
            {thinkingStatus}
          </p>
        )}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-surface-border p-3">
        <button
          type="button"
          onClick={onMicClick}
          disabled={!voiceStatus?.sttAvailable || transcribing || wakeListener.enabled}
          title={
            wakeListener.enabled
              ? 'Push-to-talk is off while wake word listening is on'
              : voiceStatus?.sttAvailable
                ? isRecording
                  ? 'Stop recording'
                  : 'Speak to the assistant'
                : 'Voice input not set up'
          }
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
            isRecording
              ? 'border-red-500 bg-red-500/15 text-red-400'
              : 'border-surface-border text-slate-400 hover:bg-surface-raised'
          } disabled:opacity-40`}
        >
          {transcribing ? (
            <Loader2 size={16} className="animate-spin" />
          ) : isRecording ? (
            <Square size={14} />
          ) : (
            <Mic size={16} />
          )}
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Try: "Create quotation for Ecommerce Website."'
          className="flex-1 rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <Button type="submit" disabled={sending || !input.trim()}>
          <Send size={15} />
        </Button>
      </form>
    </div>
  );
}
