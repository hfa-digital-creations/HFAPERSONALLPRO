import { type FormEvent, useRef, useState } from 'react';
import { Mic, Send, Bot, User } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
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
  const bottomRef = useRef<HTMLDivElement>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;

    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setInput('');
    setSending(true);

    try {
      const { data } = await api.post('/ai/chat', { conversationId, message: text });
      setConversationId(data.conversationId);
      setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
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

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-slate-100">AI Assistant</h1>
        <p className="text-sm text-slate-500">Jarvis-style CEO agent for HFA Digital Creations.</p>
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
          <div ref={bottomRef} />
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-surface-border p-4">
          <button
            type="button"
            title="Voice input (coming soon — Whisper.cpp integration)"
            disabled
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-surface-border text-slate-500 opacity-50"
          >
            <Mic size={18} />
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
