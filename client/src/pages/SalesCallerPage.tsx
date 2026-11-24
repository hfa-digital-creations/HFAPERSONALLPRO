import { useEffect, useState } from 'react';
import { useUrlTab } from '@/lib/useUrlTab';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Copy, FileText, Headphones, MessageCircle, PhoneCall, Save, X } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { LiveCallScreen } from '@/components/salesCaller/LiveCallScreen';

interface Settings {
  agent_name: string;
  voice: string;
  language: 'ta' | 'en' | 'auto';
  pitch_notes: string | null;
}

interface SalesCall {
  id: string;
  mode: 'practice' | 'web_link';
  status: 'scheduled' | 'in_progress' | 'completed' | 'failed';
  outcome: Outcome | null;
  interest_score: number | null;
  summary: string | null;
  next_step: string | null;
  objective: string | null;
  link: string | null;
  link_token?: string;
  duration_seconds: number | null;
  created_at: string;
  client_name: string | null;
  client_phone: string | null;
  has_recording?: boolean;
  has_document?: boolean;
  recording_seconds?: number | null;
  transcript?: { role: 'client' | 'agent'; text: string; at: string }[];
}

type Outcome = 'converted' | 'quotation_sent' | 'interested' | 'callback' | 'not_interested' | 'no_conversation';

const OUTCOME_STYLE: Record<Outcome, { label: string; cls: string }> = {
  converted: { label: 'Converted', cls: 'bg-emerald-500/15 text-emerald-300' },
  quotation_sent: { label: 'Quotation sent', cls: 'bg-sky-500/15 text-sky-300' },
  interested: { label: 'Interested', cls: 'bg-accent/15 text-accent-hover' },
  callback: { label: 'Callback', cls: 'bg-amber-500/15 text-amber-300' },
  not_interested: { label: 'Not interested', cls: 'bg-slate-500/20 text-slate-400' },
  no_conversation: { label: 'No conversation', cls: 'bg-slate-500/20 text-slate-500' },
};

const LANGUAGE_LABEL = { ta: 'Tamil first', en: 'English', auto: 'Match the client' };

const fieldCls =
  'w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent';

function SettingsCard() {
  const qc = useQueryClient();
  const { data } = useQuery<{ settings: Settings; voices: string[] }>({
    queryKey: ['sales-caller-settings'],
    queryFn: async () => (await api.get('/sales-caller/settings')).data,
  });
  const [form, setForm] = useState<Settings | null>(null);
  useEffect(() => {
    if (data && !form) setForm(data.settings);
  }, [data, form]);

  const save = useMutation({
    mutationFn: async (s: Settings) =>
      api.put('/sales-caller/settings', { agentName: s.agent_name, voice: s.voice, language: s.language, pitchNotes: s.pitch_notes }),
    onSuccess: () => {
      toast.success('Sales caller settings saved');
      qc.invalidateQueries({ queryKey: ['sales-caller-settings'] });
    },
    onError: () => toast.error('Could not save settings'),
  });

  if (!form || !data) return <Card className="p-5 text-sm text-slate-400">Loading…</Card>;
  return (
    <Card className="space-y-4 p-5">
      <div>
        <h2 className="text-sm font-semibold text-slate-100">Agent</h2>
        <p className="text-xs text-slate-400">How the caller introduces itself and sounds.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs text-slate-400">
          Name
          <Input className="mt-1" value={form.agent_name} maxLength={60} onChange={(e) => setForm({ ...form, agent_name: e.target.value })} />
        </label>
        <label className="block text-xs text-slate-400">
          Voice
          <select className={clsx(fieldCls, 'mt-1')} value={form.voice} onChange={(e) => setForm({ ...form, voice: e.target.value })}>
            {data.voices.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-slate-400">
          Language
          <select
            className={clsx(fieldCls, 'mt-1')}
            value={form.language}
            onChange={(e) => setForm({ ...form, language: e.target.value as Settings['language'] })}
          >
            {Object.entries(LANGUAGE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-xs text-slate-400">
        Pitch notes — offers, strengths and proof the agent may use (it never invents beyond this and your price list)
        <textarea
          className={clsx(fieldCls, 'mt-1 min-h-[96px]')}
          maxLength={4000}
          placeholder="e.g. 120+ websites delivered in Tamil Nadu. Free 3 months maintenance on any website. Festival offer: free logo with ecommerce site till 31 Dec."
          value={form.pitch_notes || ''}
          onChange={(e) => setForm({ ...form, pitch_notes: e.target.value })}
        />
      </label>
      <div className="flex justify-end">
        <Button onClick={() => save.mutate(form)} disabled={save.isPending || !form.agent_name.trim()}>
          <Save size={15} /> Save
        </Button>
      </div>
    </Card>
  );
}

function StartCallCard({ agentName }: { agentName: string }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'practice' | 'client'>('practice');
  const [objective, setObjective] = useState('');
  const [clientId, setClientId] = useState('');
  const [practiceToken, setPracticeToken] = useState<string | null>(null);
  const [created, setCreated] = useState<SalesCall | null>(null);
  const [sentInfo, setSentInfo] = useState<{ sent: boolean; error?: string } | null>(null);

  const { data: clientsData } = useQuery<{ clients: { id: string; name: string; phone: string | null; company: string | null }[] }>({
    queryKey: ['clients'],
    queryFn: async () => (await api.get('/clients')).data,
    enabled: tab === 'client',
  });

  const create = useMutation({
    mutationFn: async (mode: 'practice' | 'web_link') =>
      (await api.post('/sales-caller/calls', { mode, objective: objective || undefined, clientId: mode === 'web_link' ? clientId : undefined })).data as {
        call: SalesCall;
        whatsapp: { sent: boolean; error?: string } | null;
      },
    onSuccess: ({ call, whatsapp }) => {
      if (call.mode === 'practice') setPracticeToken(call.link_token || null);
      else {
        setCreated(call);
        setSentInfo(whatsapp);
        if (whatsapp?.sent) toast.success('Call link sent to the client from your connected WhatsApp');
        else if (whatsapp) toast.error(`Link created, but WhatsApp couldn't send it: ${whatsapp.error}`);
      }
      qc.invalidateQueries({ queryKey: ['sales-calls'] });
    },
    onError: () => toast.error('Could not create the call'),
  });

  const resend = useMutation({
    mutationFn: async () => (await api.post(`/sales-caller/calls/${created!.id}/send-whatsapp`)).data,
    onSuccess: () => {
      setSentInfo({ sent: true });
      toast.success('Sent again from your connected WhatsApp');
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'WhatsApp could not send it'),
  });
  const selectedClient = clientsData?.clients.find((c) => c.id === clientId);

  if (practiceToken) {
    return (
      <Card className="relative p-6">
        <button
          type="button"
          className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-400 hover:bg-surface-raised hover:text-slate-200"
          onClick={() => {
            setPracticeToken(null);
            qc.invalidateQueries({ queryKey: ['sales-calls'] });
          }}
          aria-label="Close practice call"
        >
          <X size={16} />
        </button>
        <p className="mb-4 text-center text-xs font-medium uppercase tracking-wider text-amber-300">Practice — you play the client</p>
        <LiveCallScreen
          callToken={practiceToken}
          agentName={agentName}
          subtitle="Tap the green button. Nothing is saved to the CRM."
          onEnded={() => setTimeout(() => qc.invalidateQueries({ queryKey: ['sales-calls'] }), 4000)}
        />
      </Card>
    );
  }

  return (
    <Card className="space-y-4 p-5">
      <div className="flex gap-1 rounded-lg bg-surface-raised p-1 text-sm">
        {(['practice', 'client'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTab(t);
              setCreated(null);
            }}
            className={clsx('flex-1 rounded-md px-3 py-1.5', tab === t ? 'bg-surface text-slate-100 shadow' : 'text-slate-400')}
          >
            {t === 'practice' ? 'Practice call' : 'Call a client'}
          </button>
        ))}
      </div>

      {tab === 'client' && (
        <label className="block text-xs text-slate-400">
          Client
          <select className={clsx(fieldCls, 'mt-1')} value={clientId} onChange={(e) => (setClientId(e.target.value), setCreated(null))}>
            <option value="">Choose a client…</option>
            {clientsData?.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.company ? ` — ${c.company}` : ''}
                {c.phone ? ` (${c.phone})` : ''}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="block text-xs text-slate-400">
        Goal for this call (optional)
        <Input
          className="mt-1"
          value={objective}
          maxLength={1000}
          placeholder="e.g. They asked about reels last week — close the Growth plan"
          onChange={(e) => setObjective(e.target.value)}
        />
      </label>

      {tab === 'practice' ? (
        <Button className="w-full" onClick={() => create.mutate('practice')} disabled={create.isPending}>
          <PhoneCall size={15} /> Start practice call
        </Button>
      ) : created?.link ? (
        <div className="space-y-2 rounded-lg border border-surface-border bg-surface-raised p-3">
          <p className="text-xs text-slate-400">Call link (valid 7 days) — the client taps it and talks to {agentName} in their browser:</p>
          <p className="break-all font-mono text-xs text-slate-200">{created.link}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => navigator.clipboard.writeText(created.link!).then(() => toast.success('Link copied'))}
            >
              <Copy size={14} /> Copy link
            </Button>
            <Button variant="outline" onClick={() => resend.mutate()} disabled={resend.isPending || !selectedClient?.phone}>
              <MessageCircle size={14} /> {sentInfo?.sent ? 'Resend on WhatsApp' : 'Send on WhatsApp'}
            </Button>
          </div>
          {sentInfo?.sent ? (
            <p className="text-xs text-emerald-300">✓ Sent to {selectedClient?.name}{selectedClient?.phone ? ` (${selectedClient.phone})` : ''} from your connected CRM WhatsApp.</p>
          ) : sentInfo ? (
            <p className="text-xs text-amber-300">Not sent: {sentInfo.error || 'WhatsApp is not connected'}. Check CRM → WhatsApp, then press Send.</p>
          ) : null}
        </div>
      ) : (
        <Button className="w-full" onClick={() => create.mutate('web_link')} disabled={create.isPending || !clientId}>
          <PhoneCall size={15} /> Create call link &amp; send on WhatsApp
        </Button>
      )}

      <p className="text-[11px] leading-relaxed text-slate-500">
        Phone calls (Exotel/Twilio) plug in once you have a telephony account. The agent tells clients it's an AI assistant if they ask.
      </p>
    </Card>
  );
}

function CallRow({ call }: { call: SalesCall }) {
  const [open, setOpen] = useState(false);
  const { data } = useQuery<{ call: SalesCall }>({
    queryKey: ['sales-call', call.id],
    queryFn: async () => (await api.get(`/sales-caller/calls/${call.id}`)).data,
    enabled: open,
  });
  const outcome = call.outcome ? OUTCOME_STYLE[call.outcome] : null;
  const detail = data?.call;

  return (
    <div className="border-b border-surface-border last:border-0">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-raised/50">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-slate-100">
            {call.mode === 'practice' ? 'Practice call' : call.client_name || 'Client'}
          </p>
          <p className="text-xs text-slate-500">
            {new Date(call.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
            {call.duration_seconds ? ` · ${Math.max(1, Math.round(call.duration_seconds / 60))} min` : ''}
          </p>
        </div>
        {call.interest_score != null && <span className="text-xs text-slate-400">{call.interest_score}%</span>}
        {outcome ? (
          <span className={clsx('rounded-full px-2 py-0.5 text-[11px] font-medium', outcome.cls)}>{outcome.label}</span>
        ) : (
          <span className="rounded-full bg-slate-500/15 px-2 py-0.5 text-[11px] text-slate-400">
            {call.status === 'in_progress' ? 'In progress' : 'Not started'}
          </span>
        )}
      </button>
      {open && (
        <div className="space-y-3 px-4 pb-4 text-sm">
          {(call.has_recording || call.has_document) && (
            <Link to={`/sales-caller/records/${call.id}`} className="inline-flex items-center gap-1.5 text-xs text-accent-hover hover:underline">
              <FileText size={13} /> Open call record{call.has_recording ? ' (recording + document)' : ''}
            </Link>
          )}
          {call.summary && <p className="text-slate-300">{call.summary}</p>}
          {call.next_step && (
            <p className="text-slate-300">
              <span className="text-slate-500">Next step: </span>
              {call.next_step}
            </p>
          )}
          {call.link && call.status !== 'completed' && <p className="break-all font-mono text-xs text-slate-500">{call.link}</p>}
          {detail?.transcript?.length ? (
            <div className="max-h-80 space-y-1.5 overflow-y-auto rounded-lg bg-surface-raised p-3">
              {detail.transcript.map((t, i) => (
                <p key={i} className={t.role === 'agent' ? 'text-slate-200' : 'text-slate-400'}>
                  <span className="mr-1 text-[11px] uppercase text-slate-500">{t.role === 'agent' ? 'Agent' : 'Client'}</span>
                  {t.text}
                </p>
              ))}
            </div>
          ) : open && detail ? (
            <p className="text-xs text-slate-500">No transcript yet.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function CallRecordsTab({ calls }: { calls: SalesCall[] }) {
  const records = calls.filter((c) => c.has_recording || c.has_document);
  if (!records.length) {
    return <Card className="p-6 text-sm text-slate-400">No recorded calls yet. Every call is recorded (audio + transcript) and turned into a document here when it ends.</Card>;
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {records.map((c) => {
        const outcome = c.outcome ? OUTCOME_STYLE[c.outcome] : null;
        return (
          <Link
            key={c.id}
            to={`/sales-caller/records/${c.id}`}
            className="group space-y-2 rounded-xl border border-surface-border bg-surface p-4 transition-colors hover:border-accent/50"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <FileText size={16} className="shrink-0 text-accent-hover" />
                <p className="truncate text-sm font-medium text-slate-100">{c.mode === 'practice' ? 'Practice call' : c.client_name || 'Client'}</p>
              </div>
              {outcome && <span className={clsx('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium', outcome.cls)}>{outcome.label}</span>}
            </div>
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              {c.has_recording && <Headphones size={12} />}
              {new Date(c.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              {c.recording_seconds ? ` · ${Math.floor(c.recording_seconds / 60)}:${String(c.recording_seconds % 60).padStart(2, '0')}` : ''}
            </p>
            {c.summary && <p className="line-clamp-3 text-xs text-slate-400">{c.summary}</p>}
            <p className="text-[11px] text-slate-500 group-hover:text-accent-hover">Open call record →</p>
          </Link>
        );
      })}
    </div>
  );
}

export function SalesCallerPage() {
  const [tab, setTab] = useUrlTab<'calls' | 'records'>(['calls', 'records'], 'calls');
  const { data: settingsData } = useQuery<{ settings: Settings }>({
    queryKey: ['sales-caller-settings'],
    queryFn: async () => (await api.get('/sales-caller/settings')).data,
  });
  const { data: callsData, isLoading } = useQuery<{ calls: SalesCall[] }>({
    queryKey: ['sales-calls'],
    queryFn: async () => (await api.get('/sales-caller/calls')).data,
    refetchInterval: 15000,
  });
  const calls = callsData?.calls ?? [];
  const finished = calls.filter((c) => c.mode === 'web_link' && c.status === 'completed' && c.outcome !== 'no_conversation');
  const won = finished.filter((c) => c.outcome === 'converted').length;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Sales Caller</h1>
        <p className="text-sm text-slate-400">
          A Tamil-first AI voice agent that talks to clients, understands their requirement and works toward a quotation and payment.
        </p>
      </div>

      <div className="flex gap-1 border-b border-surface-border">
        {(
          [
            ['calls', 'Calls'],
            ['records', `Call records${calls.filter((c) => c.has_recording || c.has_document).length ? ` (${calls.filter((c) => c.has_recording || c.has_document).length})` : ''}`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={clsx('-mb-px border-b-2 px-4 py-2 text-sm', tab === key ? 'border-accent text-slate-100' : 'border-transparent text-slate-400 hover:text-slate-200')}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'records' ? (
        <CallRecordsTab calls={calls} />
      ) : (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-6">
          <StartCallCard agentName={settingsData?.settings.agent_name || 'Priya'} />
          <SettingsCard />
        </div>

        <Card className="overflow-hidden p-0">
          <div className="flex items-center justify-between border-b border-surface-border px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-100">Calls</h2>
            {finished.length > 0 && (
              <p className="text-xs text-slate-400">
                {won} of {finished.length} client calls converted
              </p>
            )}
          </div>
          {isLoading ? (
            <p className="p-4 text-sm text-slate-400">Loading…</p>
          ) : calls.length === 0 ? (
            <p className="p-4 text-sm text-slate-400">No calls yet — start with a practice call to hear how it sounds.</p>
          ) : (
            calls.map((c) => <CallRow key={c.id} call={c} />)
          )}
        </Card>
      </div>
      )}
    </div>
  );
}
