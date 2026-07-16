import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { confirmAction } from '@/store/confirm.store';
import { useAuthStore } from '@/store/auth.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface ChatMessage {
  id: string;
  author_id: string | null;
  author_name: string | null;
  body: string;
  created_at: string;
}

interface ChatViewProps {
  projectId: string;
}

export function ChatView({ projectId }: ChatViewProps) {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data } = useQuery<{ messages: ChatMessage[] }>({
    queryKey: ['project-chat', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/chat`)).data,
  });

  // The server broadcasts every new message (including the sender's own)
  // back over the socket — this listener is the only place messages get
  // added to the cache, so there's one source of truth instead of the
  // REST response and the socket event racing to both append the same
  // message.
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    socket.emit('project:join', projectId);
    const handler = (message: ChatMessage & { project_id: string }) => {
      if (message.project_id !== projectId) return;
      queryClient.setQueryData<{ messages: ChatMessage[] }>(['project-chat', projectId], (prev) => ({
        messages: [...(prev?.messages ?? []), message],
      }));
    };
    const deleteHandler = ({ id }: { id: string }) => {
      queryClient.setQueryData<{ messages: ChatMessage[] }>(['project-chat', projectId], (prev) => ({
        messages: (prev?.messages ?? []).filter((m) => m.id !== id),
      }));
    };
    socket.on('project:chat:message', handler);
    socket.on('project:chat:delete', deleteHandler);

    return () => {
      socket.emit('project:leave', projectId);
      socket.off('project:chat:message', handler);
      socket.off('project:chat:delete', deleteHandler);
    };
  }, [projectId, queryClient]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [data?.messages.length]);

  const sendMessage = useMutation({
    mutationFn: async () => (await api.post(`/projects/${projectId}/chat`, { body: draft })).data,
    onSuccess: () => setDraft(''),
  });

  const deleteMessage = useMutation({
    mutationFn: async (messageId: string) => api.delete(`/projects/chat/${messageId}`),
    // Own removal is applied via the socket broadcast (deleteHandler above),
    // which the server sends back to every room member including the sender.
  });

  async function handleDeleteMessage(message: ChatMessage) {
    if (
      await confirmAction({
        title: 'Delete message?',
        message: 'This message will be permanently deleted for everyone in the chat.',
      })
    ) {
      deleteMessage.mutate(message.id);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    sendMessage.mutate();
  }

  const messages = data?.messages ?? [];

  return (
    <div className="flex h-[60vh] flex-col">
      <Card className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.length === 0 && <p className="text-sm text-slate-500">No messages yet. Say something.</p>}
        {messages.map((m) => {
          const isMine = m.author_id === currentUser?.id;
          return (
            <div key={m.id} className={`group flex items-end gap-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
              {isMine && (
                <button
                  onClick={() => handleDeleteMessage(m)}
                  className="mb-1 shrink-0 text-slate-600 opacity-0 hover:text-red-400 group-hover:opacity-100"
                >
                  <Trash2 size={12} />
                </button>
              )}
              <div className={`max-w-[70%] rounded-lg px-3 py-2 ${isMine ? 'bg-accent/15' : 'bg-surface-raised'}`}>
                {!isMine && <p className="mb-0.5 text-xs font-medium text-accent-hover">{m.author_name || 'Unknown'}</p>}
                <p className="text-sm text-slate-200">{m.body}</p>
                <p className="mt-0.5 text-[10px] text-slate-600">
                  {new Date(m.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </Card>

      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <Input
          placeholder="Message the project team…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="flex-1"
        />
        <Button type="submit" disabled={!draft.trim() || sendMessage.isPending}>
          <Send size={14} />
        </Button>
      </form>
    </div>
  );
}
