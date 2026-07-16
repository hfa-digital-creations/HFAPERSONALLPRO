import { type FormEvent, type MouseEvent, useEffect, useRef, useState } from 'react';
import { Mic, Square, Send, Bot, User, Volume2, VolumeX, Loader2, Plus, History, Ear, EarOff, Trash2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { useAuthStore } from '@/store/auth.store';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { useWakeWordListener } from '@/hooks/useWakeWordListener';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface VoiceStatus {
  sttAvailable: boolean;
  ttsAvailable: boolean;
}

interface ConversationSummary {
  id: string;
  title: string;
  updated_at: string;
}

const WELCOME_MESSAGE: ChatMessage = {
  role: 'assistant',
  content: "I'm the HFA OS CEO Agent. Ask me about clients, projects, or say things like \"Show pending quotations.\"",
};

export function AiAssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null);
  const [speakReplies, setSpeakReplies] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const { isRecording, start, stop } = useVoiceRecorder();
  const user = useAuthStore((s) => s.user);
  const wakeWord = user?.wake_word || 'Hi Dude';
  const wakeListener = useWakeWordListener({
    wakeWord,
    onCommand: (text) => sendMessage(text),
  });

  useEffect(() => {
    api
      .get('/voice/status')
      .then(({ data }) => setVoiceStatus(data))
      .catch(() => setVoiceStatus({ sttAvailable: false, ttsAvailable: false }));
  }, []);

  // Chat history was already being persisted server-side (conversations +
  // messages tables) — this page just never loaded it back on mount, so
  // every visit looked like data was being thrown away. Load the most
  // recent conversation, if any, instead of always starting fresh.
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
    setShowHistory(false);
    setTimeout(() => bottomRef.current?.scrollIntoView(), 50);
  }

  function startNewChat() {
    setConversationId(null);
    setMessages([WELCOME_MESSAGE]);
    setShowHistory(false);
  }

  async function handleDeleteConversation(e: MouseEvent, conversation: ConversationSummary) {
    e.stopPropagation();
    if (
      !(await confirmAction({
        title: 'Delete conversation?',
        message: `"${conversation.title}" and its message history will be permanently deleted. This cannot be undone.`,
      }))
    )
      return;

    await api.delete(`/ai/conversations/${conversation.id}`);
    const { data } = await api.get('/ai/conversations');
    setConversations(data.conversations);
    if (conversation.id === conversationId) {
      startNewChat();
    }
  }

  async function playReply(text: string) {
    if (!speakReplies || !voiceStatus?.ttsAvailable) return;
    try {
      const { data } = await api.post('/voice/speak', { text }, { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      audioRef.current?.pause();
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.play();
    } catch {
      // Non-critical — chat still works without audio playback.
    }
  }

  async function sendMessage(text: string) {
    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setSending(true);

    try {
      const { data } = await api.post('/ai/chat', { conversationId, message: text });
      const isNewConversation = !conversationId;
      setConversationId(data.conversationId);
      setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
      playReply(data.reply);
      if (isNewConversation) {
        api
          .get('/ai/conversations')
          .then(({ data }) => setConversations(data.conversations))
          .catch(() => {});
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Something went wrong reaching the AI engine. Please try again.' },
      ]);
    } finally {
      setSending(false);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setInput('');
    await sendMessage(text);
  }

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
      setMessages((prev) => [...prev, { role: 'assistant', content: "I couldn't hear that clearly — try again?" }]);
    } finally {
      setTranscribing(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="shrink-0">
          <h1 className="text-xl font-semibold text-slate-100">AI Assistant</h1>
          <p className="text-sm text-slate-500">Jarvis-style CEO agent for HFA Digital Creations.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <button
              onClick={() => setShowHistory((v) => !v)}
              title="Conversation history"
              className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-surface-border px-3 py-2 text-xs text-slate-400 hover:bg-surface-raised"
            >
              <History size={14} />
              History
            </button>
            {showHistory && (
              <div className="absolute right-0 z-30 mt-2 w-72 rounded-lg border border-surface-border bg-surface-raised shadow-lg">
                <div className="scrollbar-thin max-h-80 overflow-y-auto p-1">
                  {conversations.length === 0 && (
                    <p className="px-3 py-3 text-xs text-slate-500">No past conversations yet.</p>
                  )}
                  {conversations.map((c) => (
                    <div key={c.id} className="flex items-center gap-1 rounded-md hover:bg-surface">
                      <button
                        onClick={() => loadConversation(c.id)}
                        className={`block flex-1 truncate px-3 py-2 text-left text-xs ${
                          c.id === conversationId ? 'text-accent-hover' : 'text-slate-300'
                        }`}
                      >
                        {c.title}
                      </button>
                      <button
                        onClick={(e) => handleDeleteConversation(e, c)}
                        className="mr-1 shrink-0 text-slate-600 hover:text-red-400"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button
            onClick={startNewChat}
            title="Start a new conversation"
            className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-surface-border px-3 py-2 text-xs text-slate-400 hover:bg-surface-raised"
          >
            <Plus size={14} />
            New Chat
          </button>
          {voiceStatus?.ttsAvailable && (
            <button
              onClick={() => setSpeakReplies((v) => !v)}
              title={speakReplies ? 'Mute spoken replies' : 'Speak replies aloud'}
              className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-surface-border px-3 py-2 text-xs text-slate-400 hover:bg-surface-raised"
            >
              {speakReplies ? <Volume2 size={14} /> : <VolumeX size={14} />}
              {speakReplies ? 'Voice on' : 'Voice off'}
            </button>
          )}
          {voiceStatus?.sttAvailable && (
            <button
              onClick={() => (wakeListener.enabled ? wakeListener.stop() : wakeListener.start())}
              title={
                wakeListener.enabled
                  ? `Listening for "${wakeWord}" — click to stop`
                  : `Say "${wakeWord}" to activate hands-free (customize in Settings)`
              }
              className={`flex items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-2 text-xs transition-colors ${
                wakeListener.enabled
                  ? 'border-accent bg-accent/15 text-accent-hover'
                  : 'border-surface-border text-slate-400 hover:bg-surface-raised'
              }`}
            >
              {wakeListener.enabled ? (
                <Ear size={14} className={wakeListener.state !== 'idle' ? 'animate-pulse' : ''} />
              ) : (
                <EarOff size={14} />
              )}
              {wakeListener.enabled
                ? wakeListener.state === 'awake'
                  ? 'Woke up!'
                  : wakeListener.state === 'capturing'
                    ? 'Listening…'
                    : `"${wakeWord}"`
                : 'Wake word off'}
            </button>
          )}
        </div>
      </div>

      {wakeListener.error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-300">
          {wakeListener.error}
        </div>
      )}
      {wakeListener.enabled && !wakeListener.error && (
        <div className="mb-4 rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-xs text-slate-500">
          {wakeListener.lastHeard ? (
            <>
              Last heard: <span className="text-slate-300">"{wakeListener.lastHeard}"</span>
            </>
          ) : (
            `Listening for "${wakeWord}"… nothing heard yet.`
          )}
        </div>
      )}

      <Card className="flex flex-1 flex-col overflow-hidden p-0">
        <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto p-5">
          {loadingHistory && <p className="text-xs text-slate-500">Loading conversation…</p>}
          {messages.map((m, i) => (
            <div key={i} className={`flex gap-3 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                  m.role === 'user' ? 'bg-accent/20 text-accent-hover' : 'bg-surface-border text-slate-300'
                }`}
              >
                {m.role === 'user' ? <User size={16} /> : <Bot size={16} />}
              </div>
              <div
                className={`max-w-[75%] rounded-xl px-4 py-2 text-sm ${
                  m.role === 'user' ? 'bg-accent text-white' : 'bg-surface-border text-slate-200'
                }`}
              >
                {m.role === 'assistant' ? (
                  <div className="prose-chat">
                    <ReactMarkdown>{m.content}</ReactMarkdown>
                  </div>
                ) : (
                  m.content
                )}
              </div>
            </div>
          ))}
          {transcribing && <p className="text-xs text-slate-500">Transcribing…</p>}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-surface-border p-4">
          <button
            type="button"
            onClick={handleMicClick}
            disabled={!voiceStatus?.sttAvailable || transcribing || wakeListener.enabled}
            title={
              wakeListener.enabled
                ? 'Push-to-talk is off while wake word listening is on'
                : voiceStatus?.sttAvailable
                  ? isRecording
                    ? 'Stop recording'
                    : 'Speak to the assistant'
                  : 'Voice input not set up — run scripts/setup-voice.sh'
            }
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
              isRecording
                ? 'border-red-500 bg-red-500/15 text-red-400'
                : 'border-surface-border text-slate-400 hover:bg-surface-raised'
            } disabled:opacity-40`}
          >
            {transcribing ? (
              <Loader2 size={18} className="animate-spin" />
            ) : isRecording ? (
              <Square size={16} />
            ) : (
              <Mic size={18} />
            )}
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='Try: "Create quotation for Ecommerce Website."'
            className="flex-1 rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <Button type="submit" disabled={sending || !input.trim()}>
            <Send size={16} />
          </Button>
        </form>
      </Card>
    </div>
  );
}
