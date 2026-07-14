import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Mic, Square, Send, Bot, User, Volume2, VolumeX, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api } from '@/lib/api';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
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

export function AiAssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        "I'm the HFA OS CEO Agent. Ask me about clients, projects, or say things like \"Show pending quotations.\"",
    },
  ]);
  const [input, setInput] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null);
  const [speakReplies, setSpeakReplies] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const { isRecording, start, stop } = useVoiceRecorder();

  useEffect(() => {
    api
      .get('/voice/status')
      .then(({ data }) => setVoiceStatus(data))
      .catch(() => setVoiceStatus({ sttAvailable: false, ttsAvailable: false }));
  }, []);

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
      setConversationId(data.conversationId);
      setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
      playReply(data.reply);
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
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">AI Assistant</h1>
          <p className="text-sm text-slate-500">Jarvis-style CEO agent for HFA Digital Creations.</p>
        </div>
        {voiceStatus?.ttsAvailable && (
          <button
            onClick={() => setSpeakReplies((v) => !v)}
            title={speakReplies ? 'Mute spoken replies' : 'Speak replies aloud'}
            className="flex items-center gap-2 rounded-lg border border-surface-border px-3 py-2 text-xs text-slate-400 hover:bg-surface-raised"
          >
            {speakReplies ? <Volume2 size={14} /> : <VolumeX size={14} />}
            {speakReplies ? 'Voice on' : 'Voice off'}
          </button>
        )}
      </div>

      <Card className="flex flex-1 flex-col overflow-hidden p-0">
        <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto p-5">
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
            disabled={!voiceStatus?.sttAvailable || transcribing}
            title={
              voiceStatus?.sttAvailable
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
