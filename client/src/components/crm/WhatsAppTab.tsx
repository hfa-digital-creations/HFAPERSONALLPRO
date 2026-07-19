import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Phone, Unlink, Send, X, Check, Ban, Star, FileText, MessagesSquare, ChevronDown, ChevronUp } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface WhatsAppAccount {
  id: string;
  waba_id: string;
  business_name: string;
  status: 'active' | 'revoked';
  connected_at: string;
}

interface WhatsAppPhoneNumber {
  id: string;
  whatsapp_account_id: string;
  phone_number_id: string;
  display_phone_number: string | null;
  verified_name: string | null;
  quality_rating: string | null;
  code_verification_status: string | null;
  is_default: boolean;
}

interface WhatsAppMessage {
  id: string;
  wa_message_id: string | null;
  direction: 'inbound' | 'outbound';
  message_type: string;
  template_name: string | null;
  body: string | null;
  status: string;
  error: string | null;
  created_at: string;
}

interface WhatsAppDraft {
  id: string;
  conversation_id: string;
  client_name: string;
  lead_wa_id: string;
  drafted_body: string;
  created_at: string;
}

interface WhatsAppTemplate {
  id: string;
  name: string;
  language_code: string;
  is_welcome_template: boolean;
  is_report_template: boolean;
  created_at: string;
}

interface MetaTemplate {
  name: string;
  language: string;
  status: string;
  category: string;
  bodyText: string | null;
  paramCount: number;
}

interface WhatsAppConversation {
  id: string;
  client_id: string;
  client_name: string;
  lead_wa_id: string;
  status: 'bot_active' | 'pending_human' | 'human_active' | 'closed';
  follow_up_stage: number;
  last_outbound_at: string | null;
  updated_at: string;
  last_message_preview: string | null;
  last_message_at: string | null;
}

const STATUS_LABEL: Record<WhatsAppConversation['status'], string> = {
  bot_active: 'AI active',
  pending_human: 'Awaiting human',
  human_active: 'Human active',
  closed: 'Closed',
};

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function WhatsAppTab() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const isAdmin = user?.role === 'owner' || user?.role === 'admin';
  const [searchParams, setSearchParams] = useSearchParams();
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [testTo, setTestTo] = useState('');
  const [testMode, setTestMode] = useState<'template' | 'text'>('template');
  const [testBody, setTestBody] = useState('');
  const [testTemplateName, setTestTemplateName] = useState('hello_world');
  const [testLanguageCode, setTestLanguageCode] = useState('en_US');
  const [testTemplateParams, setTestTemplateParams] = useState<string[]>([]);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateLang, setNewTemplateLang] = useState('en_US');
  const [newTemplateIsWelcome, setNewTemplateIsWelcome] = useState(false);
  const [newTemplateIsReport, setNewTemplateIsReport] = useState(false);
  const [expandedConversationId, setExpandedConversationId] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get('connected') === '1') {
      const wabas = searchParams.get('wabas');
      const numbers = searchParams.get('numbers');
      setBanner({ type: 'success', message: `WhatsApp connected — ${wabas ?? 0} account(s), ${numbers ?? 0} phone number(s).` });
      searchParams.delete('connected');
      searchParams.delete('wabas');
      searchParams.delete('numbers');
      setSearchParams(searchParams, { replace: true });
    } else if (searchParams.get('error')) {
      setBanner({ type: 'error', message: `Connection failed: ${searchParams.get('error')}` });
      searchParams.delete('error');
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data } = useQuery<{ accounts: WhatsAppAccount[]; phoneNumbers: WhatsAppPhoneNumber[] }>({
    queryKey: ['whatsapp-accounts'],
    queryFn: async () => (await api.get('/whatsapp/accounts')).data,
  });

  const connect = useMutation({
    mutationFn: async () => (await api.get('/whatsapp/connect-url')).data as { url: string },
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
    onError: (err: unknown) => {
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Could not start the WhatsApp connect flow — please try again.';
      setBanner({ type: 'error', message });
    },
  });

  const disconnect = useMutation({
    mutationFn: async (id: string) => api.post(`/whatsapp/accounts/${id}/disconnect`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp-accounts'] }),
  });

  const setDefaultNumber = useMutation({
    mutationFn: async (phoneNumberId: string) => api.post(`/whatsapp/phone-numbers/${phoneNumberId}/set-default`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp-accounts'] }),
    onError: (err: unknown) => {
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not set default number.';
      setBanner({ type: 'error', message });
    },
  });

  const { data: templatesData } = useQuery<{ templates: WhatsAppTemplate[] }>({
    queryKey: ['whatsapp-templates'],
    queryFn: async () => (await api.get('/whatsapp/templates')).data,
  });

  // The account a real send actually goes out from — whichever phone
  // number is currently is_default. Meta's own approved-template list
  // is scoped per-account, so this is the one that matters for
  // diagnosing/avoiding "(#132001) Template name does not exist".
  const defaultAccountId = data?.phoneNumbers.find((p) => p.is_default)?.whatsapp_account_id;

  const { data: metaTemplatesData, isLoading: metaTemplatesLoading } = useQuery<{
    businessName: string;
    templates: MetaTemplate[];
  }>({
    queryKey: ['whatsapp-meta-templates', defaultAccountId],
    queryFn: async () => (await api.get(`/whatsapp/accounts/${defaultAccountId}/meta-templates`)).data,
    enabled: !!defaultAccountId,
  });

  // The 'hello_world' / 'en_US' initial state may not exist on whichever
  // account is actually default (e.g. a real business account with only
  // a custom template) — without this, the <select> below would silently
  // show its first option while state still held a nonexistent
  // name/language, so a click of Send would submit the wrong pair. Keeps
  // state and the visible selection in sync whenever the live list loads
  // or the default account changes.
  useEffect(() => {
    if (!metaTemplatesData || metaTemplatesData.templates.length === 0) return;
    const stillValid = metaTemplatesData.templates.some((t) => t.name === testTemplateName && t.language === testLanguageCode);
    if (!stillValid) {
      const first = metaTemplatesData.templates[0];
      setTestTemplateName(first.name);
      setTestLanguageCode(first.language);
      setTestTemplateParams(new Array(first.paramCount || 0).fill(''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metaTemplatesData]);

  const createTemplate = useMutation({
    mutationFn: async () =>
      (
        await api.post('/whatsapp/templates', {
          name: newTemplateName,
          languageCode: newTemplateLang,
          isWelcomeTemplate: newTemplateIsWelcome,
          isReportTemplate: newTemplateIsReport,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['whatsapp-templates'] });
      setNewTemplateName('');
      setNewTemplateIsWelcome(false);
      setNewTemplateIsReport(false);
    },
    onError: (err: unknown) => {
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Could not save template.';
      setBanner({ type: 'error', message });
    },
  });

  const { data: conversationsData } = useQuery<{ conversations: WhatsAppConversation[] }>({
    queryKey: ['whatsapp-conversations'],
    queryFn: async () => (await api.get('/whatsapp/conversations')).data,
    refetchInterval: 20000,
  });

  const { data: threadData } = useQuery<{ messages: WhatsAppMessage[] }>({
    queryKey: ['whatsapp-thread', expandedConversationId],
    queryFn: async () => {
      const conversation = conversationsData?.conversations.find((c) => c.id === expandedConversationId);
      return (await api.get(`/whatsapp/clients/${conversation?.client_id}/messages`)).data;
    },
    enabled: !!expandedConversationId && !!conversationsData,
  });

  const { data: draftsData } = useQuery<{ drafts: WhatsAppDraft[] }>({
    queryKey: ['whatsapp-drafts'],
    queryFn: async () => (await api.get('/whatsapp/drafts')).data,
    refetchInterval: 15000,
  });

  const approveDraft = useMutation({
    mutationFn: async (id: string) => api.post(`/whatsapp/drafts/${id}/approve`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp-drafts'] }),
  });

  const declineDraft = useMutation({
    mutationFn: async (id: string) => api.post(`/whatsapp/drafts/${id}/decline`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp-drafts'] }),
  });

  const sendTest = useMutation({
    mutationFn: async () =>
      (
        await api.post('/whatsapp/messages/send', {
          to: testTo.replace(/\D/g, ''),
          mode: testMode,
          ...(testMode === 'text'
            ? { body: testBody }
            : {
                templateName: testTemplateName || 'hello_world',
                languageCode: testLanguageCode || 'en_US',
                ...(testTemplateParams.some((p) => p) ? { templateParams: testTemplateParams } : {}),
              }),
        })
      ).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp-recent-messages'] }),
    onError: (err: unknown) => {
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Send failed — please try again.';
      setBanner({ type: 'error', message });
    },
  });

  // The synchronous send response only ever reflects "sent" (Meta
  // accepted the request) — a real send can still fail minutes later
  // via an async webhook status update (confirmed live: Meta accepting
  // a send with a real wamid, then failing it with "Business
  // eligibility payment issue"), which the one-shot success message
  // above never learns about. Polling here is what actually surfaces
  // that outcome instead of the UI looking permanently "sent".
  const { data: recentMessagesData } = useQuery<{ messages: WhatsAppMessage[] }>({
    queryKey: ['whatsapp-recent-messages'],
    queryFn: async () => (await api.get('/whatsapp/messages/recent')).data,
    refetchInterval: 10000,
  });

  async function handleDisconnect(account: WhatsAppAccount) {
    if (
      await confirmAction({
        title: 'Disconnect WhatsApp account?',
        message: `"${account.business_name}" will stop sending/receiving messages through this connection.`,
        confirmLabel: 'Disconnect',
        danger: true,
      })
    ) {
      disconnect.mutate(account.id);
    }
  }

  function handleTestSend(e: FormEvent) {
    e.preventDefault();
    sendTest.mutate();
  }

  const accounts = data?.accounts || [];
  const phoneNumbers = data?.phoneNumbers || [];
  const hasConnection = accounts.some((a) => a.status === 'active') && phoneNumbers.length > 0;

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm ${
            banner.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-300'
              : 'border-red-500/30 bg-red-500/5 text-red-300'
          }`}
        >
          {banner.message}
          <button onClick={() => setBanner(null)} className="text-current opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      <Card>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageCircle size={18} className="text-accent-hover" />
            <h2 className="text-sm font-semibold text-slate-200">Connected WhatsApp Accounts</h2>
          </div>
          <Button onClick={() => connect.mutate()} disabled={connect.isPending}>
            {connect.isPending ? 'Redirecting…' : '+ Connect WhatsApp Account'}
          </Button>
        </div>

        {accounts.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No WhatsApp accounts connected yet. Connect a WhatsApp Business Account to start sending and receiving
            messages with your leads.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {accounts.map((account) => (
              <div key={account.id} className="rounded-lg border border-surface-border p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-200">
                      {account.business_name}{' '}
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-[10px] uppercase ${
                          account.status === 'active' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-700 text-slate-400'
                        }`}
                      >
                        {account.status}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">Connected {timeAgo(account.connected_at)}</p>
                  </div>
                  {account.status === 'active' && (
                    <button
                      onClick={() => handleDisconnect(account)}
                      className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-400"
                    >
                      <Unlink size={13} /> Disconnect
                    </button>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {phoneNumbers
                    .filter((p) => p.whatsapp_account_id === account.id)
                    .map((p) => (
                      <div key={p.id} className="rounded-md bg-surface px-3 py-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-slate-300">
                            <Phone size={12} />
                            {p.display_phone_number || p.phone_number_id}
                            {p.is_default && <span className="ml-1 text-accent-hover">(default)</span>}
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="text-slate-500">{p.quality_rating || '—'}</span>
                            {account.status === 'active' && !p.is_default && (
                              <button
                                onClick={() => setDefaultNumber.mutate(p.id)}
                                disabled={setDefaultNumber.isPending}
                                title="Set as the number all sends use"
                                className="flex items-center gap-1 text-slate-500 hover:text-accent-hover"
                              >
                                <Star size={11} /> Set default
                              </button>
                            )}
                          </span>
                        </div>
                        {p.code_verification_status && p.code_verification_status !== 'VERIFIED' && (
                          <p className="mt-1 text-[11px] text-amber-400">
                            Not phone-verified with Meta ({p.code_verification_status}) — Meta will still accept
                            sends and return a message ID, but messages won't actually reach a real device until
                            this number completes verification in Meta's WhatsApp Manager.
                          </p>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {draftsData && draftsData.drafts.length > 0 && (
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">
            AI Drafts Awaiting Approval ({draftsData.drafts.length})
          </h2>
          <div className="space-y-3">
            {draftsData.drafts.map((draft) => (
              <div key={draft.id} className="rounded-lg border border-surface-border p-3">
                <p className="text-xs text-slate-500">
                  To <span className="text-slate-300">{draft.client_name}</span> — {timeAgo(draft.created_at)}
                </p>
                <p className="mt-1 text-sm text-slate-200">{draft.drafted_body}</p>
                <div className="mt-2 flex gap-2">
                  <Button onClick={() => approveDraft.mutate(draft.id)} disabled={approveDraft.isPending}>
                    <Check size={13} /> Approve &amp; Send
                  </Button>
                  <Button variant="outline" onClick={() => declineDraft.mutate(draft.id)} disabled={declineDraft.isPending}>
                    <Ban size={13} /> Decline
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Send a Test Message</h2>
        {!hasConnection ? (
          <p className="text-sm text-slate-500">Connect a WhatsApp account with a phone number first.</p>
        ) : (
          <form onSubmit={handleTestSend} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">To (digits, with country code)</label>
                <Input value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="919876543210" required />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Mode</label>
                <select
                  value={testMode}
                  onChange={(e) => setTestMode(e.target.value as 'template' | 'text')}
                  className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-slate-100"
                >
                  <option value="template">Template (hello_world — works cold)</option>
                  <option value="text">Free text (only inside a 24h open window)</option>
                </select>
              </div>
              {testMode === 'text' ? (
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Message</label>
                  <Input value={testBody} onChange={(e) => setTestBody(e.target.value)} placeholder="Hello from HFA OS!" />
                </div>
              ) : metaTemplatesData && metaTemplatesData.templates.length > 0 ? (
                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    Template (live from Meta — {metaTemplatesData.businessName})
                  </label>
                  <select
                    value={JSON.stringify({ name: testTemplateName, language: testLanguageCode })}
                    onChange={(e) => {
                      const picked = JSON.parse(e.target.value) as { name: string; language: string };
                      setTestTemplateName(picked.name);
                      setTestLanguageCode(picked.language);
                      const match = metaTemplatesData.templates.find(
                        (t) => t.name === picked.name && t.language === picked.language
                      );
                      setTestTemplateParams(new Array(match?.paramCount || 0).fill(''));
                    }}
                    className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-slate-100"
                  >
                    {metaTemplatesData.templates.map((t) => (
                      <option key={`${t.name}:${t.language}`} value={JSON.stringify({ name: t.name, language: t.language })}>
                        {t.name} ({t.language}) — {t.status}
                        {t.paramCount > 0 ? ` — ${t.paramCount} variable(s)` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="sm:col-span-1">
                  <label className="mb-1 block text-xs text-slate-400">Template name / language</label>
                  <div className="flex gap-2">
                    <Input
                      value={testTemplateName}
                      onChange={(e) => setTestTemplateName(e.target.value)}
                      placeholder="hello_world"
                    />
                    <Input
                      value={testLanguageCode}
                      onChange={(e) => setTestLanguageCode(e.target.value)}
                      placeholder="en_US"
                      className="w-24"
                    />
                  </div>
                  {!metaTemplatesLoading && defaultAccountId && (
                    <p className="mt-1 text-[11px] text-amber-400">
                      No approved templates found on this account via Meta — this send will likely fail with
                      "(#132001) Template name does not exist." Create/approve one in Meta's WhatsApp Manager first.
                    </p>
                  )}
                </div>
              )}
            </div>

            {testMode === 'template' &&
              testTemplateParams.length > 0 &&
              (() => {
                const selected = metaTemplatesData?.templates.find(
                  (t) => t.name === testTemplateName && t.language === testLanguageCode
                );
                return (
                  <div className="space-y-2 rounded-lg border border-surface-border p-3">
                    {selected?.bodyText && (
                      <p className="text-xs text-slate-500">
                        Template body: <span className="text-slate-400">{selected.bodyText}</span>
                      </p>
                    )}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {testTemplateParams.map((val, i) => (
                        <div key={i}>
                          <label className="mb-1 block text-xs text-slate-400">{`{{${i + 1}}}`}</label>
                          <Input
                            value={val}
                            onChange={(e) => {
                              const next = [...testTemplateParams];
                              next[i] = e.target.value;
                              setTestTemplateParams(next);
                            }}
                            placeholder={`Value for {{${i + 1}}}`}
                            required
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

            <Button type="submit" disabled={sendTest.isPending}>
              <Send size={14} /> {sendTest.isPending ? 'Sending…' : 'Send Test Message'}
            </Button>
            {sendTest.isSuccess && (
              <p className="text-xs text-emerald-400">
                Meta accepted the request (status: {sendTest.data.message.status}
                {sendTest.data.message.wa_message_id ? `, ${sendTest.data.message.wa_message_id}` : ''}) — this only
                confirms Meta queued it, not that it reached a device. Check "Recent Sends" below for the real
                delivery outcome once Meta's status webhook arrives.
              </p>
            )}
          </form>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Recent Sends</h2>
        {(recentMessagesData?.messages.length ?? 0) === 0 ? (
          <p className="text-sm text-slate-500">No outbound messages yet.</p>
        ) : (
          <div className="space-y-1.5">
            {recentMessagesData?.messages.map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-md bg-surface px-3 py-2 text-xs">
                <span className="text-slate-300">
                  {m.message_type === 'template' ? m.template_name : m.body || '(text)'}
                  <span className="ml-2 text-slate-500">{timeAgo(m.created_at)}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] uppercase ${
                      m.status === 'failed'
                        ? 'bg-red-500/15 text-red-400'
                        : m.status === 'delivered' || m.status === 'read'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-slate-700 text-slate-400'
                    }`}
                  >
                    {m.status}
                  </span>
                  {m.error && <span className="text-red-400">{m.error}</span>}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <div className="flex items-center gap-2">
          <FileText size={18} className="text-accent-hover" />
          <h2 className="text-sm font-semibold text-slate-200">Message Templates</h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Record the name of a template already approved in Meta's own dashboard — this app doesn't submit templates
          for approval, only tracks which one to use for welcome messages and the daily executive report.
        </p>

        {(templatesData?.templates.length ?? 0) === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No templates configured yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {templatesData?.templates.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-md bg-surface px-3 py-2 text-xs">
                <span className="text-slate-300">
                  {t.name} <span className="text-slate-500">({t.language_code})</span>
                </span>
                <span className="flex gap-1.5">
                  {t.is_welcome_template && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-400">welcome</span>
                  )}
                  {t.is_report_template && (
                    <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] text-sky-400">report</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}

        {defaultAccountId && (
          <div className="mt-4 border-t border-surface-border pt-4">
            <p className="mb-2 text-xs font-medium text-slate-400">
              Live from Meta {metaTemplatesData ? `— ${metaTemplatesData.businessName}` : ''}
            </p>
            {metaTemplatesLoading ? (
              <p className="text-sm text-slate-500">Loading…</p>
            ) : (metaTemplatesData?.templates.length ?? 0) === 0 ? (
              <p className="text-sm text-amber-400">
                No approved templates exist on this account yet. Sends using a template name (e.g. the default send
                target for welcome messages, follow-ups, and the daily report) will fail with
                "(#132001) Template name does not exist" until one is created and approved in Meta's own WhatsApp
                Manager, then recorded below.
              </p>
            ) : (
              <div className="space-y-2">
                {metaTemplatesData?.templates.map((t) => (
                  <div key={`${t.name}:${t.language}`} className="flex items-center justify-between rounded-md bg-surface px-3 py-2 text-xs">
                    <span className="text-slate-300">
                      {t.name} <span className="text-slate-500">({t.language}) — {t.status.toLowerCase()}</span>
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setNewTemplateName(t.name);
                          setNewTemplateLang(t.language);
                        }}
                        className="text-accent-hover hover:underline"
                      >
                        Use
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {isAdmin && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createTemplate.mutate();
            }}
            className="mt-4 space-y-3 border-t border-surface-border pt-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-400">Template name (as approved in Meta)</label>
                <Input
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder="lead_welcome_v1"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Language code</label>
                <Input value={newTemplateLang} onChange={(e) => setNewTemplateLang(e.target.value)} placeholder="en_US" />
              </div>
            </div>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={newTemplateIsWelcome}
                  onChange={(e) => setNewTemplateIsWelcome(e.target.checked)}
                  className="rounded"
                />
                Use for lead welcome / follow-up messages
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={newTemplateIsReport}
                  onChange={(e) => setNewTemplateIsReport(e.target.checked)}
                  className="rounded"
                />
                Use for the daily executive report
              </label>
            </div>
            <Button type="submit" disabled={createTemplate.isPending || !newTemplateName}>
              {createTemplate.isPending ? 'Saving…' : 'Save Template'}
            </Button>
          </form>
        )}
      </Card>

      <Card>
        <div className="flex items-center gap-2">
          <MessagesSquare size={18} className="text-accent-hover" />
          <h2 className="text-sm font-semibold text-slate-200">Lead Conversations</h2>
        </div>

        {(conversationsData?.conversations.length ?? 0) === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No WhatsApp conversations yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {conversationsData?.conversations.map((c) => {
              const expanded = expandedConversationId === c.id;
              return (
                <div key={c.id} className="rounded-lg border border-surface-border p-3">
                  <button
                    onClick={() => setExpandedConversationId(expanded ? null : c.id)}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <div>
                      <p className="text-sm text-slate-200">
                        {c.client_name}{' '}
                        <span className="ml-2 rounded-full bg-slate-700 px-2 py-0.5 text-[10px] uppercase text-slate-400">
                          {STATUS_LABEL[c.status]}
                        </span>
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {c.last_message_preview || 'No messages yet'}
                        {c.last_message_at ? ` — ${timeAgo(c.last_message_at)}` : ''}
                      </p>
                    </div>
                    {expanded ? (
                      <ChevronUp size={14} className="shrink-0 text-slate-500" />
                    ) : (
                      <ChevronDown size={14} className="shrink-0 text-slate-500" />
                    )}
                  </button>
                  {expanded && (
                    <div className="mt-3 max-h-80 space-y-2 overflow-y-auto border-t border-surface-border pt-3">
                      {(threadData?.messages.length ?? 0) === 0 ? (
                        <p className="text-xs text-slate-500">No messages in this thread yet.</p>
                      ) : (
                        threadData?.messages.map((m) => (
                          <div
                            key={m.id}
                            className={`max-w-[85%] rounded-lg px-3 py-2 text-xs ${
                              m.direction === 'inbound'
                                ? 'bg-surface text-slate-300'
                                : 'ml-auto bg-accent/15 text-slate-200'
                            }`}
                          >
                            <p>{m.body || `(${m.message_type}${m.template_name ? `: ${m.template_name}` : ''})`}</p>
                            <p className="mt-1 text-[10px] text-slate-500">
                              {m.direction === 'inbound' ? 'Lead' : 'Sent'} — {timeAgo(m.created_at)}
                              {m.status === 'failed' ? ' — failed' : ''}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
