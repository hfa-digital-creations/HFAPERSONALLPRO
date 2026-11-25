import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Smartphone, Plus, LogOut, Trash2, Send, Tag, Zap, Users, Star, Check, Ban, FileText, Bot, Eye, Download, ExternalLink, X } from 'lucide-react';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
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
  pairing_code: string | null;
  connected_at: string | null;
  is_automation_default: boolean;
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
  status: 'bot_active' | 'pending_human' | 'human_active' | 'closed';
  follow_up_stage: number;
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

interface ProposalLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
}

interface WhatsAppWebDraft {
  id: string;
  chat_id: string;
  drafted_body: string;
  media_path: string | null;
  media_filename: string | null;
  proposal_id: string | null;
  client_name: string | null;
  contact_phone: string | null;
  proposal_title?: string | null;
  proposal_items?: ProposalLineItem[] | string | null;
  proposal_subtotal?: string | number | null;
  proposal_tax_rate?: string | number | null;
  proposal_tax_amount?: string | number | null;
  proposal_total_amount?: string | number | null;
  proposal_discount_percent?: string | number | null;
  proposal_notes?: string | null;
  proposal_timeline?: string | null;
  created_at: string;
}

function parseProposalItems(raw: WhatsAppWebDraft['proposal_items']): ProposalLineItem[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function formatMoney(value: string | number | null | undefined) {
  const num = Number(value);
  return Number.isFinite(num) ? `₹${num.toLocaleString('en-IN')}` : null;
}

const CHAT_STATUS_LABEL: Record<WhatsAppWebChat['status'], string> = {
  bot_active: 'AI active',
  pending_human: 'Awaiting human',
  human_active: 'Human active',
  closed: 'Closed',
};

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
  const [linkMethod, setLinkMethod] = useState<'qr' | 'phone'>('qr');
  const [newPhoneNumber, setNewPhoneNumber] = useState('');
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [previewDraft, setPreviewDraft] = useState<WhatsAppWebDraft | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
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

  const { data: draftsData } = useQuery<{ drafts: WhatsAppWebDraft[] }>({
    queryKey: ['whatsapp-web-drafts'],
    queryFn: async () => (await api.get('/whatsapp-web/drafts')).data,
    refetchInterval: 15000,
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
    const onDraft = () => queryClient.invalidateQueries({ queryKey: ['whatsapp-web-drafts'] });
    socket.on('crm:whatsapp-web-account', onAccount);
    socket.on('crm:whatsapp-web-message', onMessage);
    socket.on('crm:whatsapp-web-draft', onDraft);
    return () => {
      socket.off('crm:whatsapp-web-account', onAccount);
      socket.off('crm:whatsapp-web-message', onMessage);
      socket.off('crm:whatsapp-web-draft', onDraft);
    };
  }, [queryClient, activeChatId]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threadData]);

  useEffect(() => {
    if (!previewDraft) {
      setPreviewUrl(null);
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewUrl(null);

    const loadPdf = async () => {
      try {
        return await api.get(`/whatsapp-web/drafts/${previewDraft.id}/preview`, { responseType: 'blob' });
      } catch (err) {
        if (previewDraft.proposal_id) {
          return await api.get(`/proposals/${previewDraft.proposal_id}/download/pdf`, { responseType: 'blob' });
        }
        throw err;
      }
    };

    loadPdf()
      .then((res) => {
        if (cancelled) return;
        objectUrl = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
        setPreviewUrl(objectUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        setPreviewError(err?.response?.data?.error || 'Could not load quotation PDF preview.');
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) window.URL.revokeObjectURL(objectUrl);
    };
  }, [previewDraft]);

  const createAccount = useMutation({
    mutationFn: async () =>
      (
        await api.post('/whatsapp-web/accounts', {
          label: newLabel,
          phoneNumber: linkMethod === 'phone' ? newPhoneNumber : undefined,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['whatsapp-web-accounts'] });
      setNewLabel('');
      setNewPhoneNumber('');
      setLinkMethod('qr');
      setShowAddAccount(false);
    },
  });

  const setAutomationDefault = useMutation({
    mutationFn: async (id: string) => api.post(`/whatsapp-web/accounts/${id}/set-automation-default`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp-web-accounts'] }),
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

  const approveDraft = useMutation({
    mutationFn: async (id: string) => api.post(`/whatsapp-web/drafts/${id}/approve`),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ['whatsapp-web-drafts'] });
      queryClient.invalidateQueries({ queryKey: ['whatsapp-web-chats'] });
      if (previewDraft?.id === id) setPreviewDraft(null);
    },
  });

  const declineDraft = useMutation({
    mutationFn: async (id: string) => api.post(`/whatsapp-web/drafts/${id}/decline`),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ['whatsapp-web-drafts'] });
      if (previewDraft?.id === id) setPreviewDraft(null);
    },
  });

  // A chat handed off to a human (a keyword match, or the AI's own
  // judgment call) had no way back before this — it just stayed silently
  // dead, the AI never speaking in it again, confirmed live. This is the
  // explicit "give it back to the AI" action.
  const resumeAi = useMutation({
    mutationFn: async (chatId: string) => api.post(`/whatsapp-web/chats/${chatId}/resume`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp-web-chats'] }),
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
            className="mt-3 space-y-2"
          >
            <Input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="e.g. Ashek's Ops Phone"
              required
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLinkMethod('qr')}
                className={`rounded-lg border px-3 py-1.5 text-xs ${
                  linkMethod === 'qr' ? 'border-accent bg-accent/10 text-accent-hover' : 'border-surface-border text-slate-400'
                }`}
              >
                Scan QR code
              </button>
              <button
                type="button"
                onClick={() => setLinkMethod('phone')}
                className={`rounded-lg border px-3 py-1.5 text-xs ${
                  linkMethod === 'phone' ? 'border-accent bg-accent/10 text-accent-hover' : 'border-surface-border text-slate-400'
                }`}
              >
                Link with phone number
              </button>
            </div>
            {linkMethod === 'phone' && (
              <div>
                <Input
                  value={newPhoneNumber}
                  onChange={(e) => setNewPhoneNumber(e.target.value)}
                  placeholder="e.g. 917708786087 (country code + number, no symbols)"
                  required
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  You'll get a code to type into WhatsApp on your phone — Settings → Linked Devices → Link with
                  phone number.
                </p>
              </div>
            )}
            <Button
              type="submit"
              disabled={createAccount.isPending || !newLabel.trim() || (linkMethod === 'phone' && !newPhoneNumber.trim())}
            >
              {createAccount.isPending ? 'Starting…' : 'Start'}
            </Button>
          </form>
        )}

        {accounts.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No numbers connected yet. Connect one by scanning a QR code or linking with your phone number.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {accounts.map((account) => (
              <div key={account.id} className="rounded-lg border border-surface-border p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-200">
                    {account.label}
                    {account.is_automation_default && (
                      <Star size={11} className="ml-1.5 inline text-amber-400" fill="currentColor" />
                    )}
                  </p>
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
                {account.status === 'qr_pending' && account.pairing_code && (
                  <div className="mt-3 rounded-md border border-surface-border bg-surface px-3 py-3 text-center">
                    <p className="text-[11px] text-slate-500">Enter this code on your phone</p>
                    <p className="mt-1 font-mono text-xl tracking-[0.2em] text-accent-hover">{account.pairing_code}</p>
                    <p className="mt-1 text-[11px] text-slate-500">WhatsApp → Linked Devices → Link with phone number</p>
                  </div>
                )}
                {account.status === 'initializing' && (
                  <p className="mt-3 text-xs text-slate-500">Starting a session — a code will appear shortly…</p>
                )}

                <div className="mt-3 flex flex-wrap gap-3">
                  {account.status === 'connected' && !account.is_automation_default && (
                    <button
                      onClick={() => setAutomationDefault.mutate(account.id)}
                      disabled={setAutomationDefault.isPending}
                      title="Which number the AI, follow-ups, welcome messages, and the daily report send from"
                      className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-accent-hover"
                    >
                      <Star size={12} /> Use for automation
                    </button>
                  )}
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
                    <p className="truncate text-xs text-slate-500">
                      {chat.client_id && chat.status !== 'bot_active' && (
                        <span className="mr-1.5 text-amber-400">{CHAT_STATUS_LABEL[chat.status]} —</span>
                      )}
                      {timeAgo(chat.last_message_at)}
                    </p>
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
                <div className="flex items-center justify-between border-b border-surface-border px-4 py-2.5">
                  <div>
                    <p className="text-sm font-medium text-slate-200">
                      {activeChat.name || activeChat.contact_name || activeChat.contact_phone}
                    </p>
                    <p className="text-xs text-slate-500">
                      {activeChat.status !== 'bot_active' && (
                        <span className="mr-1.5 text-amber-400">{CHAT_STATUS_LABEL[activeChat.status]} — </span>
                      )}
                      {activeChat.account_label}
                    </p>
                  </div>
                  {activeChat.status !== 'bot_active' && (
                    <Button
                      variant="outline"
                      onClick={() => resumeAi.mutate(activeChat.id)}
                      disabled={resumeAi.isPending}
                    >
                      <Bot size={14} /> Resume AI
                    </Button>
                  )}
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
                        {m.message_type === 'document' ? (
                          <p className="flex items-center gap-1.5">
                            <FileText size={13} /> {m.body || 'Document'}
                          </p>
                        ) : (
                          <p>{m.body || `(${m.message_type})`}</p>
                        )}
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

      {draftsData && draftsData.drafts.length > 0 && (
        <Card>
          <div className="mb-3 flex items-center gap-2">
            <Zap size={16} className="text-accent-hover" />
            <h3 className="text-sm font-semibold text-slate-200">AI Drafts Awaiting Approval ({draftsData.drafts.length})</h3>
          </div>
          <div className="space-y-3">
            {draftsData.drafts.map((d) => {
              const hasQuotationPdf = Boolean(d.media_path || d.proposal_id);
              const totalFormatted = formatMoney(d.proposal_total_amount);
              return (
                <div key={d.id} className="rounded-lg border border-surface-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-500">
                      To <span className="text-slate-300">{d.client_name || d.contact_phone}</span> — {timeAgo(d.created_at)}
                    </p>
                    {totalFormatted && (
                      <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent-hover">
                        Total: {totalFormatted}
                      </span>
                    )}
                  </div>
                  {hasQuotationPdf && (
                    <button
                      type="button"
                      onClick={() => setPreviewDraft(d)}
                      className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-accent-hover hover:underline"
                    >
                      <FileText size={12} /> Quotation PDF — {d.media_filename || 'quotation.pdf'}
                    </button>
                  )}
                  <p className="mt-1 text-sm text-slate-200">{d.drafted_body}</p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {hasQuotationPdf && (
                      <Button variant="outline" onClick={() => setPreviewDraft(d)}>
                        <Eye size={13} /> Preview PDF
                      </Button>
                    )}
                    <Button onClick={() => approveDraft.mutate(d.id)} disabled={approveDraft.isPending}>
                      <Check size={13} /> Approve &amp; Send
                    </Button>
                    <Button variant="outline" onClick={() => declineDraft.mutate(d.id)} disabled={declineDraft.isPending}>
                      <Ban size={13} /> Decline
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {previewDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setPreviewDraft(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-surface-border bg-surface-raised shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-surface-border px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  {previewDraft.proposal_title || previewDraft.media_filename || 'Quotation Preview'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  To <span className="text-slate-200">{previewDraft.client_name || previewDraft.contact_phone}</span>
                  {previewDraft.proposal_timeline ? ` · Timeline: ${previewDraft.proposal_timeline}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDraft(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-surface hover:text-slate-100"
                aria-label="Close preview"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {(() => {
                const items = parseProposalItems(previewDraft.proposal_items);
                const totalFormatted = formatMoney(previewDraft.proposal_total_amount);
                const subtotalFormatted = formatMoney(previewDraft.proposal_subtotal);
                const taxFormatted = formatMoney(previewDraft.proposal_tax_amount);
                if (!items.length && !totalFormatted) return null;
                return (
                  <div className="rounded-lg border border-surface-border bg-surface p-3.5 text-xs">
                    {items.length > 0 && (
                      <div className="mb-2 space-y-1">
                        {items.map((item, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-4 text-slate-300">
                            <span>
                              {item.description} <span className="text-slate-500">× {item.quantity}</span>
                            </span>
                            <span className="font-medium text-slate-200">
                              {formatMoney(Number(item.quantity) * Number(item.unitPrice))}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-end gap-4 border-t border-surface-border pt-2 text-slate-400">
                      {subtotalFormatted && <span>Subtotal: {subtotalFormatted}</span>}
                      {Number(previewDraft.proposal_tax_rate) > 0 && taxFormatted && (
                        <span>
                          GST ({previewDraft.proposal_tax_rate}%): {taxFormatted}
                        </span>
                      )}
                      {Number(previewDraft.proposal_discount_percent) > 0 && (
                        <span className="text-emerald-400">Discount: {previewDraft.proposal_discount_percent}%</span>
                      )}
                      {totalFormatted && <span className="text-sm font-semibold text-accent-hover">Total: {totalFormatted}</span>}
                    </div>
                  </div>
                );
              })()}

              <div className="rounded-lg border border-surface-border bg-surface px-3.5 py-2.5 text-xs text-slate-300">
                <span className="font-medium text-slate-400">WhatsApp message: </span>
                {previewDraft.drafted_body}
              </div>

              <div className="overflow-hidden rounded-lg border border-surface-border bg-surface">
                {previewLoading ? (
                  <div className="flex h-[58vh] items-center justify-center text-sm text-slate-400">
                    Loading quotation PDF preview…
                  </div>
                ) : previewError ? (
                  <div className="flex h-[58vh] flex-col items-center justify-center gap-2 p-6 text-center text-sm text-red-400">
                    <p>{previewError}</p>
                  </div>
                ) : previewUrl ? (
                  <iframe
                    src={previewUrl}
                    title={previewDraft.media_filename || 'Quotation PDF preview'}
                    className="h-[58vh] w-full bg-white"
                  />
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-border px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                {previewUrl && (
                  <Button
                    variant="outline"
                    onClick={() => window.open(previewUrl, '_blank', 'noopener,noreferrer')}
                  >
                    <ExternalLink size={14} /> Open in New Tab
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() =>
                    downloadFile(
                      `/whatsapp-web/drafts/${previewDraft.id}/preview?download=1`,
                      previewDraft.media_filename || 'quotation.pdf'
                    )
                  }
                >
                  <Download size={14} /> Download PDF
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  onClick={() => declineDraft.mutate(previewDraft.id)}
                  disabled={declineDraft.isPending}
                >
                  <Ban size={14} /> Decline
                </Button>
                <Button
                  onClick={() => approveDraft.mutate(previewDraft.id)}
                  disabled={approveDraft.isPending}
                >
                  <Check size={14} /> Approve &amp; Send
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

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
            AI welcome messages, follow-up cadence, auto-reply, human handoff, and the daily executive report all run
            through the number marked <Star size={10} className="inline text-amber-400" fill="currentColor" /> above.
            Draft-and-approve vs. fully autonomous is set on the Settings page.
          </p>
        </Card>
      </div>

      <div className="flex items-center gap-1.5 text-xs text-slate-600">
        <Users size={12} />
        No bulk broadcast or campaign-blast features by design — automation only ever replies to one real lead's own
        conversation, never a mass send.
      </div>
    </div>
  );
}
