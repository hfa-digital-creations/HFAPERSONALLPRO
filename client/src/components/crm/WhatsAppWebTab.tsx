import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Smartphone, Plus, LogOut, Trash2, Send, Tag, Zap, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

// Deliberately its own visual shape (accounts rail + chat list + thread,
// like a real WhatsApp Web client) rather than WhatsAppTab.tsx's
// card-stack layout — the two channels are different enough in kind
// (an internal/low-volume personal number vs. the official Business
// Platform account) that looking alike would invite mixing them up.

interface WhatsAppWebAccount {
  id: string;
  label: string;
  phone_number: string | null;
  status: 'initializing' | 'qr_pending' | 'connected' | 'disconnected';
  qr_code: string | null;
  connected_at: string | null;
}

interface WhatsAppWebChat {
  id: string;
  whatsapp_web_account_id: string;
  is_group: boolean;
  name: string | null;
  unread_count: number;
  last_message_at: string | null;
  pinned: boolean;
  contact_name: string | null;
  contact_phone: string | null;
  client_id: string | null;
  client_name: string | null;
  account_label: string;
}

interface WhatsAppWebMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  sender_type: 'contact' | 'user' | 'ai';
  message_type: string;
  body: string | null;
  status: string;
  created_at: string;
}

function timeAgo(iso: string | null) {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

const STATUS_LABEL: Record<WhatsAppWebAccount['status'], string> = {
  initializing: 'Starting…',
  qr_pending: 'Scan QR code',
  connected: 'Connected',
  disconnected: 'Disconnected',
};

export function WhatsAppWebTab() {
  const queryClient = useQueryClient();
  const [newLabel, setNewLabel] = useState('');
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const threadEndRef = useRef<HTMLDivElement>(null);

  const { data: accountsData } = useQuery<{ accounts: WhatsAppWebAccount[] }>({
    queryKey: ['whatsapp-web-accounts'],
    queryFn: async () => (await api.get('/whatsapp-web/accounts')).data,
    // Falls back to polling if the socket event is ever missed — QR
    // codes and status only change during setup, so this is cheap.
    refetchInterval: 5000,
  });

  const { data: chatsData } = useQuery<{ chats: WhatsAppWebChat[] }>({
    queryKey: ['whatsapp-web-chats'],
    queryFn: async () => (await api.get('/whatsapp-web/chats')).data,
  });

  const { data: threadData } = useQuery<{ messages: WhatsAppWebMessage[] }>({
    queryKey: ['whatsapp-web-messages', activeChatId],
    queryFn: async () => (await api.get(`/whatsapp-web/chats/${activeChatId}/messages`)).data,
    enabled: !!activeChatId,
  });

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onAccount = () => queryClient.invalidateQueries({ queryKey: ['whatsapp-web-accounts'] });
    const onMessage = (payload: { chatId: string }) => {
      queryClient.invalidateQueries({ queryKey: ['whatsapp-web-chats'] });
      if (payload.chatId === activeChatId) {
        queryClient.invalidateQueries({ queryKey: ['whatsapp-web-messages', activeChatId] });
      }
    };
    socket.on('crm:whatsapp-web-account', onAccount);
    socket.on('crm:whatsapp-web-message', onMessage);
    return () => {
      socket.off('crm:whatsapp-web-account', onAccount);
      socket.off('crm:whatsapp-web-message', onMessage);
    };
  }, [queryClient, activeChatId]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threadData]);

  const createAccount = useMutation({
    mutationFn: async () => (await api.post('/whatsapp-web/accounts', { label: newLabel })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['whatsapp-web-accounts'] });
      setNewLabel('');
      setShowAddAccount(false);
    },
  });

  const disconnectAccount = useMutation({
    mutationFn: async (id: string) => api.post(`/whatsapp-web/accounts/${id}/disconnect`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp-web-accounts'] }),
  });

  const deleteAccount = useMutation({
    mutationFn: async (id: string) => api.delete(`/whatsapp-web/accounts/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp-web-accounts'] }),
  });

  const markRead = useMutation({
    mutationFn: async (chatId: string) => api.post(`/whatsapp-web/chats/${chatId}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp-web-chats'] }),
  });

  const sendMessage = useMutation({
    mutationFn: async () => (await api.post(`/whatsapp-web/chats/${activeChatId}/send`, { body: draft })).data,
    onSuccess: () => {
      setDraft('');
      queryClient.invalidateQueries({ queryKey: ['whatsapp-web-messages', activeChatId] });
      queryClient.invalidateQueries({ queryKey: ['whatsapp-web-chats'] });
    },
  });

  async function handleDeleteAccount(account: WhatsAppWebAccount) {
    if (
      await confirmAction({
        title: 'Remove this WhatsApp Web number?',
        message: `"${account.label}" will be logged out and its session data deleted. You'll need to scan a QR code again to reconnect.`,
        confirmLabel: 'Remove',
        danger: true,
      })
    ) {
      deleteAccount.mutate(account.id);
    }
  }

  function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !activeChatId) return;
    sendMessage.mutate();
  }

  function openChat(chat: WhatsAppWebChat) {
    setActiveChatId(chat.id);
    if (chat.unread_count > 0) markRead.mutate(chat.id);
  }

  const accounts = accountsData?.accounts || [];
  const chats = chatsData?.chats || [];
  const activeChat = chats.find((c) => c.id === activeChatId);

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Smartphone size={18} className="text-accent-hover" />
            <h2 className="text-sm font-semibold text-slate-200">Connected Numbers</h2>
            <span className="text-xs text-slate-500">— internal/low-volume, not for bulk messaging</span>
          </div>
          <Button onClick={() => setShowAddAccount((v) => !v)}>
            <Plus size={14} /> Connect Number
          </Button>
        </div>

        {showAddAccount && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createAccount.mutate();
            }}
            className="mt-3 flex gap-2"
          >
            <Input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="e.g. Ashek's Ops Phone"
              required
            />
            <Button type="submit" disabled={createAccount.isPending || !newLabel.trim()}>
              {createAccount.isPending ? 'Starting…' : 'Start'}
            </Button>
          </form>
        )}

        {accounts.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No numbers connected yet. Connect one to scan a QR code with WhatsApp on your phone.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {accounts.map((account) => (
              <div key={account.id} className="rounded-lg border border-surface-border p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-200">{account.label}</p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] uppercase ${
                      account.status === 'connected'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : account.status === 'qr_pending'
                          ? 'bg-amber-500/15 text-amber-400'
                          : 'bg-slate-700 text-slate-400'
                    }`}
                  >
                    {STATUS_LABEL[account.status]}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{account.phone_number || '—'}</p>

                {account.status === 'qr_pending' && account.qr_code && (
                  <div className="mt-3 flex justify-center rounded-md bg-white p-2">
                    <img src={account.qr_code} alt="Scan with WhatsApp" className="h-40 w-40" />
                  </div>
                )}
                {account.status === 'initializing' && (
                  <p className="mt-3 text-xs text-slate-500">Starting a session — a QR code will appear shortly…</p>
                )}

                <div className="mt-3 flex gap-3">
                  {account.status === 'connected' && (
                    <button
                      onClick={() => disconnectAccount.mutate(account.id)}
                      className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-amber-400"
                    >
                      <LogOut size={12} /> Disconnect
                    </button>
                  )}
                  <button
                    onClick={() => handleDeleteAccount(account)}
                    className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-400"
                  >
                    <Trash2 size={12} /> Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-0">
        <div className="grid grid-cols-1 md:grid-cols-[280px_1fr]">
          <div className="max-h-[520px] overflow-y-auto border-b border-surface-border md:border-b-0 md:border-r">
            <div className="border-b border-surface-border px-3 py-2 text-xs font-medium text-slate-400">Chats</div>
            {chats.length === 0 ? (
              <p className="px-3 py-4 text-sm text-slate-500">No chats yet.</p>
            ) : (
              chats.map((chat) => (
                <button
                  key={chat.id}
                  onClick={() => openChat(chat)}
                  className={`flex w-full items-center justify-between border-b border-surface-border px-3 py-2.5 text-left hover:bg-surface ${
                    activeChatId === chat.id ? 'bg-surface' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-200">
                      {chat.name || chat.contact_name || chat.contact_phone || 'Unknown'}
                      {chat.client_name && <span className="ml-1.5 text-xs text-accent-hover">({chat.client_name})</span>}
                    </p>
                    <p className="truncate text-xs text-slate-500">{timeAgo(chat.last_message_at)}</p>
                  </div>
                  {chat.unread_count > 0 && (
                    <span className="ml-2 shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[10px] text-white">
                      {chat.unread_count}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>

          <div className="flex max-h-[520px] flex-col">
            {!activeChat ? (
              <div className="flex flex-1 items-center justify-center p-6 text-sm text-slate-500">
                Select a chat to view the conversation.
              </div>
            ) : (
              <>
                <div className="border-b border-surface-border px-4 py-2.5">
                  <p className="text-sm font-medium text-slate-200">
                    {activeChat.name || activeChat.contact_name || activeChat.contact_phone}
                  </p>
                  <p className="text-xs text-slate-500">{activeChat.account_label}</p>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-4">
                  {(threadData?.messages.length ?? 0) === 0 ? (
                    <p className="text-sm text-slate-500">No messages yet.</p>
                  ) : (
                    threadData?.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${
                          m.direction === 'inbound' ? 'bg-surface text-slate-300' : 'ml-auto bg-accent/15 text-slate-200'
                        }`}
                      >
                        <p>{m.body || `(${m.message_type})`}</p>
                        <p className="mt-1 text-[10px] text-slate-500">
                          {m.direction === 'outbound' && m.sender_type === 'ai' ? 'AI · ' : ''}
                          {timeAgo(m.created_at)}
                        </p>
                      </div>
                    ))
                  )}
                  <div ref={threadEndRef} />
                </div>
                <form onSubmit={handleSend} className="flex gap-2 border-t border-surface-border p-3">
                  <Input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Type a message…"
                    className="flex-1"
                  />
                  <Button type="submit" disabled={sendMessage.isPending || !draft.trim()}>
                    <Send size={14} />
                  </Button>
                </form>
              </>
            )}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <div className="flex items-center gap-2">
            <Tag size={16} className="text-accent-hover" />
            <h3 className="text-sm font-semibold text-slate-200">Labels &amp; Quick Replies</h3>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Organize chats and speed up replies — managed from within a chat once one is open.
          </p>
        </Card>
        <Card>
          <div className="flex items-center gap-2">
            <Zap size={16} className="text-accent-hover" />
            <h3 className="text-sm font-semibold text-slate-200">AI Auto-Reply &amp; Automation</h3>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Uses the same Gemini-based AI engine as every other module. Automation workflows built in the Automation
            tab can send messages through a connected number as a step.
          </p>
        </Card>
      </div>

      <div className="flex items-center gap-1.5 text-xs text-slate-600">
        <Users size={12} />
        Scoped for internal/low-volume use — no bulk broadcast or campaign features by design.
      </div>
    </div>
  );
}
