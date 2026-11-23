import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Clapperboard, Crown, FileText, Play, RefreshCw, Save, Settings2, ShieldCheck, Upload, X } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { useUrlTab } from '@/lib/useUrlTab';
import { toast } from '@/store/toast.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

type TaskStatus = 'queued' | 'running' | 'done' | 'failed' | 'waiting_approval' | 'skipped';

interface Task {
  id: string;
  agent: string;
  type: string;
  title: string;
  summary: string | null;
  status: TaskStatus;
  attempts: number;
  error: string | null;
  dry_run: boolean;
  created_by: string;
  created_at: string;
  finished_at: string | null;
  output?: unknown;
}

interface Agent {
  key: string;
  name: string;
  role: string;
  tasks: string[];
  lastTask: { status: TaskStatus; summary: string | null; title: string; created_at: string } | null;
}

interface Limits {
  ceoDailyTime: string;
  ceoReviewTime: string;
  maxMessagesPerClientPerDay: number;
  leadFollowUpAfterDays: number;
  callLinkAfterDays: number;
  invoiceReminderEveryDays: number;
  autoPublish: boolean;
  maxPostsPerDay: number;
  adsAutoOptimize: boolean;
  adsMaxDailyBudget: number;
  adsMaxChangePct: number;
  adsMinSpendToJudge: number;
  autoFixCode: boolean;
  maxCodeFixesPerDay: number;
  ownerWhatsapp: string;
}

interface CompanySettings {
  enabled: boolean;
  dryRun: boolean;
  limits: Limits;
}

interface Overview {
  agents: Agent[];
  today: { done: number; failed: number; in_progress: number; skipped: number };
  latestBrief: { brief: string; kind: string; created_at: string } | null;
  pendingApprovals: number;
  settings: CompanySettings;
}

interface Approval {
  id: string;
  agent: string;
  kind: string;
  summary: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  decided_by_name: string | null;
}

interface ContentItem {
  id: string;
  topic: string;
  caption: string | null;
  hashtags: string | null;
  format: string | null;
  status: string;
  scheduled_for: string;
  media_key: string | null;
  qa: { pass: boolean; issues: string[] } | null;
  published_at: string | null;
  publish_result: { permalink?: string } | null;
}

const STATUS_STYLE: Record<TaskStatus, string> = {
  queued: 'bg-slate-500/20 text-slate-300',
  running: 'bg-sky-500/15 text-sky-300',
  done: 'bg-emerald-500/15 text-emerald-300',
  failed: 'bg-red-500/15 text-red-300',
  waiting_approval: 'bg-amber-500/15 text-amber-300',
  skipped: 'bg-slate-500/15 text-slate-500',
};

const when = (d: string | null) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');

function Badge({ status }: { status: TaskStatus }) {
  return <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', STATUS_STYLE[status])}>{status.replace('_', ' ')}</span>;
}

function AuthMedia({ mediaKey, className }: { mediaKey: string; className?: string }) {
  const [media, setMedia] = useState<{ url: string; video: boolean } | null>(null);
  useEffect(() => {
    let u: string | null = null;
    api
      .get('/ai-company/media', { params: { key: mediaKey }, responseType: 'blob' })
      .then((r) => {
        u = URL.createObjectURL(r.data);
        setMedia({ url: u, video: String(r.data.type).startsWith('video/') });
      })
      .catch(() => setMedia(null));
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [mediaKey]);
  if (!media) return <div className={clsx(className, 'animate-pulse bg-surface-raised')} />;
  return media.video ? <video src={media.url} controls playsInline className={clsx(className, 'bg-black')} /> : <img src={media.url} alt="" className={className} />;
}

function useRunNow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (b: { agent: string; type: string }) => (await api.post('/ai-company/run', b)).data,
    onSuccess: (d) => {
      toast.success(`Started: ${d.task.title}`);
      qc.invalidateQueries({ queryKey: ['ai-company'] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Could not start'),
  });
}

function OverviewTab({ data }: { data: Overview }) {
  const run = useRunNow();
  const ceo = data.agents.find((a) => a.key === 'ceo');
  const team = data.agents.filter((a) => a.key !== 'ceo');
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ['Done today', data.today.done, 'text-emerald-300'],
          ['In progress', data.today.in_progress, 'text-sky-300'],
          ['Failed', data.today.failed, 'text-red-300'],
          ['Needs your OK', data.pendingApprovals, 'text-amber-300'],
        ].map(([label, n, cls]) => (
          <Card key={label as string} className="p-4">
            <div className="text-xs text-slate-400">{label}</div>
            <div className={clsx('text-2xl font-semibold', cls as string)}>{n as number}</div>
          </Card>
        ))}
      </div>

      {ceo && (
        <Card className="space-y-3 border-accent/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-accent/20 p-2 text-accent-hover">
                <Crown size={20} />
              </div>
              <div>
                <div className="font-semibold text-slate-100">{ceo.name}</div>
                <div className="text-xs text-slate-400">
                  {ceo.role} · plans daily at {data.settings.limits.ceoDailyTime}, reviews at {data.settings.limits.ceoReviewTime} (India time)
                </div>
              </div>
            </div>
            <Button onClick={() => run.mutate({ agent: 'ceo', type: 'daily_cycle' })} disabled={run.isPending}>
              <Play size={15} /> Run CEO now
            </Button>
          </div>
          {data.latestBrief ? (
            <div className="whitespace-pre-wrap rounded-lg bg-surface-raised p-4 text-sm text-slate-200">
              <div className="mb-2 text-xs text-slate-500">Latest brief · {when(data.latestBrief.created_at)}</div>
              {data.latestBrief.brief}
            </div>
          ) : (
            <p className="text-sm text-slate-400">No brief yet — the CEO writes one at the next morning planning.</p>
          )}
        </Card>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {team.map((a) => (
          <Card key={a.key} className="space-y-2 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot size={18} className="text-accent-hover" />
                <div>
                  <div className="font-medium text-slate-100">{a.name}</div>
                  <div className="text-xs text-slate-400">{a.role}</div>
                </div>
              </div>
              {a.lastTask && <Badge status={a.lastTask.status} />}
            </div>
            <p className="text-sm text-slate-300">{a.lastTask ? a.lastTask.summary || a.lastTask.title : 'No work yet.'}</p>
            <div className="flex flex-wrap gap-2">
              {a.tasks
                .filter((t) => !(a.key === 'video' || a.key === 'strategist' && t === 'client_strategy'))
                .map((t) => (
                  <button
                    key={t}
                    onClick={() => run.mutate({ agent: a.key, type: t })}
                    className="rounded-md border border-surface-border px-2 py-1 text-xs text-slate-300 hover:bg-surface-raised"
                  >
                    Run: {t.replace(/_/g, ' ')}
                  </button>
                ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function TasksTab() {
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const { data } = useQuery<{ tasks: Task[] }>({ queryKey: ['ai-company', 'tasks'], queryFn: async () => (await api.get('/ai-company/tasks')).data, refetchInterval: 8000 });
  const { data: detail } = useQuery<{ task: Task }>({
    queryKey: ['ai-company', 'task', open],
    queryFn: async () => (await api.get(`/ai-company/tasks/${open}`)).data,
    enabled: !!open,
  });
  const retry = useMutation({
    mutationFn: async (id: string) => api.post(`/ai-company/tasks/${id}/retry`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai-company'] }),
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Could not retry'),
  });
  const tasks = data?.tasks ?? [];
  if (!tasks.length) return <Card className="p-5 text-sm text-slate-400">No tasks yet.</Card>;
  return (
    <Card className="divide-y divide-surface-border">
      {tasks.map((t) => (
        <div key={t.id} className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button className="text-left" onClick={() => setOpen(open === t.id ? null : t.id)}>
              <div className="text-sm font-medium text-slate-100">{t.title}</div>
              <div className="text-xs text-slate-500">
                {t.agent} · by {t.created_by} · {when(t.created_at)}
                {t.dry_run && <span className="ml-2 rounded bg-slate-500/20 px-1.5 text-slate-300">dry run</span>}
              </div>
            </button>
            <div className="flex items-center gap-2">
              <Badge status={t.status} />
              {(t.status === 'failed' || t.status === 'skipped') && (
                <button onClick={() => retry.mutate(t.id)} className="text-slate-400 hover:text-slate-200" title="Retry">
                  <RefreshCw size={14} />
                </button>
              )}
            </div>
          </div>
          {t.summary && <p className="mt-1 text-sm text-slate-300">{t.summary}</p>}
          {t.error && t.status !== 'done' && <p className="mt-1 text-xs text-red-300">{t.error}</p>}
          {open === t.id && detail?.task && (
            <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-surface-raised p-3 text-xs text-slate-300">{JSON.stringify(detail.task.output, null, 2)}</pre>
          )}
        </div>
      ))}
    </Card>
  );
}

function ApprovalsTab() {
  const qc = useQueryClient();
  const { data } = useQuery<{ approvals: Approval[] }>({ queryKey: ['ai-company', 'approvals'], queryFn: async () => (await api.get('/ai-company/approvals?status=all')).data });
  const decide = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => (await api.post(`/ai-company/approvals/${id}/${approve ? 'approve' : 'reject'}`)).data,
    onSuccess: (d) => {
      toast.success(d.result);
      qc.invalidateQueries({ queryKey: ['ai-company'] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Could not carry it out'),
  });
  const list = data?.approvals ?? [];
  if (!list.length)
    return <Card className="p-5 text-sm text-slate-400">Nothing needs your approval. The AI asks here only when something is above the limits you set in Settings.</Card>;
  return (
    <div className="space-y-3">
      {list.map((a) => (
        <Card key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <div className="text-sm text-slate-100">{a.summary}</div>
            <div className="text-xs text-slate-500">
              {a.agent} · {when(a.created_at)}
              {a.status !== 'pending' && ` · ${a.status}${a.decided_by_name ? ` by ${a.decided_by_name}` : ''}`}
            </div>
          </div>
          {a.status === 'pending' && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => decide.mutate({ id: a.id, approve: false })} disabled={decide.isPending}>
                <X size={15} /> Reject
              </Button>
              <Button onClick={() => decide.mutate({ id: a.id, approve: true })} disabled={decide.isPending}>
                <Check size={15} /> Approve
              </Button>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

function BriefsTab() {
  const { data } = useQuery<{ briefs: { id: string; kind: string; brief: string; created_at: string }[] }>({
    queryKey: ['ai-company', 'briefs'],
    queryFn: async () => (await api.get('/ai-company/briefs')).data,
  });
  const list = data?.briefs ?? [];
  if (!list.length) return <Card className="p-5 text-sm text-slate-400">No briefs yet.</Card>;
  return (
    <div className="space-y-3">
      {list.map((b) => (
        <Card key={b.id} className="p-4">
          <div className="mb-2 text-xs text-slate-500">
            {b.kind === 'weekly' ? 'Weekly review' : 'Daily'} · {when(b.created_at)}
          </div>
          <div className="whitespace-pre-wrap text-sm text-slate-200">{b.brief}</div>
        </Card>
      ))}
    </div>
  );
}

function ContentTab() {
  const { data } = useQuery<{ items: ContentItem[] }>({ queryKey: ['ai-company', 'content'], queryFn: async () => (await api.get('/ai-company/content')).data });
  const items = data?.items ?? [];
  if (!items.length) return <Card className="p-5 text-sm text-slate-400">The content agent hasn’t made any posts yet. It works on the posts due each day in Marketing → Content calendar.</Card>;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((c) => (
        <Card key={c.id} className="space-y-2 p-3">
          {c.media_key && <AuthMedia mediaKey={c.media_key} className="aspect-square w-full rounded-lg object-cover" />}
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">
              {c.format || 'post'} · {c.scheduled_for?.slice(0, 10)}
            </span>
            <span className={c.status === 'posted' ? 'text-emerald-300' : 'text-slate-400'}>{c.status}</span>
          </div>
          <div className="text-sm font-medium text-slate-100">{c.topic}</div>
          {c.qa && <div className={clsx('text-xs', c.qa.pass ? 'text-emerald-300' : 'text-amber-300')}>QA {c.qa.pass ? 'passed' : `flagged: ${c.qa.issues.join('; ')}`}</div>}
          <p className="line-clamp-4 whitespace-pre-wrap text-xs text-slate-300">{c.caption}</p>
          {c.publish_result?.permalink && (
            <a href={c.publish_result.permalink} target="_blank" rel="noreferrer" className="text-xs text-accent-hover underline">
              View on Instagram
            </a>
          )}
        </Card>
      ))}
    </div>
  );
}

function VideoTab() {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [subtitles, setSubtitles] = useState(true);
  const [progress, setProgress] = useState(0);
  const upload = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append('video', file as File);
      if (title) fd.append('title', title);
      if (date) fd.append('date', date);
      fd.append('subtitles', String(subtitles));
      return (await api.post('/ai-company/video', fd, { onUploadProgress: (e) => setProgress(e.total ? Math.round((e.loaded / e.total) * 100) : 0) })).data;
    },
    onSuccess: () => {
      toast.success('Uploaded — the AI video editor is making the reel. See Tasks.');
      setFile(null);
      setTitle('');
      setProgress(0);
      qc.invalidateQueries({ queryKey: ['ai-company'] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Upload failed'),
  });
  return (
    <Card className="max-w-2xl space-y-4 p-5">
      <div className="flex items-center gap-2 text-slate-100">
        <Clapperboard size={18} className="text-accent-hover" /> Upload raw footage
      </div>
      <p className="text-sm text-slate-400">
        The AI video editor crops it to a 9:16 Reel, adds English captions from the Tamil/English speech and a branded end card, writes the caption and schedules it. The
        content agent publishes it to Instagram on the date.
      </p>
      <input type="file" accept="video/mp4,video/quicktime,video/webm,video/x-matroska" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm text-slate-300" />
      <Input placeholder="What is this video about? (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
      <div className="flex flex-wrap items-center gap-4 text-sm text-slate-300">
        <label className="flex items-center gap-2">
          Post on
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-md border border-surface-border bg-surface-raised px-2 py-1" />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={subtitles} onChange={(e) => setSubtitles(e.target.checked)} /> Add captions
        </label>
      </div>
      <Button onClick={() => upload.mutate()} disabled={!file || upload.isPending}>
        <Upload size={15} /> {upload.isPending ? `Uploading ${progress}%` : 'Make the reel'}
      </Button>
    </Card>
  );
}

const NUM_FIELDS: [keyof Limits, string][] = [
  ['maxMessagesPerClientPerDay', 'Max WhatsApp messages per client per day'],
  ['leadFollowUpAfterDays', 'Follow up a lead after (days quiet)'],
  ['callLinkAfterDays', 'Send an AI call link after (days quiet)'],
  ['invoiceReminderEveryDays', 'Payment reminder every (days)'],
  ['maxPostsPerDay', 'Max posts per day'],
  ['adsMaxDailyBudget', 'Ads: max daily budget per ad set (₹)'],
  ['adsMaxChangePct', 'Ads: max budget change per day (%)'],
  ['adsMinSpendToJudge', 'Ads: spend before judging an ad (₹)'],
  ['maxCodeFixesPerDay', 'Max automatic code fixes per day'],
];
const BOOL_FIELDS: [keyof Limits, string][] = [
  ['autoPublish', 'Publish the agency’s posts to Instagram automatically'],
  ['adsAutoOptimize', 'Let the AI adjust running ads'],
  ['autoFixCode', 'Let the AI fix app errors (development only)'],
];

function SettingsTab({ initial }: { initial: CompanySettings }) {
  const qc = useQueryClient();
  const [s, setS] = useState<CompanySettings>(initial);
  const save = useMutation({
    mutationFn: async () => (await api.put('/ai-company/settings', { enabled: s.enabled, dryRun: s.dryRun, limits: s.limits })).data,
    onSuccess: () => {
      toast.success('Saved');
      qc.invalidateQueries({ queryKey: ['ai-company'] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Could not save'),
  });
  const setLimit = <K extends keyof Limits>(k: K, v: Limits[K]) => setS({ ...s, limits: { ...s.limits, [k]: v } });
  return (
    <div className="max-w-3xl space-y-4">
      <Card className="space-y-3 p-5">
        <label className="flex items-center justify-between gap-3">
          <div>
            <div className="font-medium text-slate-100">AI Company is {s.enabled ? 'ON' : 'OFF'}</div>
            <div className="text-xs text-slate-400">Master switch. Off = the CEO and all AI employees stop.</div>
          </div>
          <input type="checkbox" className="h-5 w-5" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />
        </label>
        <label className="flex items-center justify-between gap-3">
          <div>
            <div className="font-medium text-slate-100">{s.dryRun ? 'Dry run (practice)' : 'LIVE'}</div>
            <div className="text-xs text-slate-400">Dry run = the AI does all the thinking and drafting, but sends, posts and spends nothing.</div>
          </div>
          <input type="checkbox" className="h-5 w-5" checked={s.dryRun} onChange={(e) => setS({ ...s, dryRun: e.target.checked })} />
        </label>
      </Card>
      <Card className="grid gap-4 p-5 sm:grid-cols-2">
        <label className="text-xs text-slate-400">
          CEO morning planning (India time)
          <Input type="time" value={s.limits.ceoDailyTime} onChange={(e) => setLimit('ceoDailyTime', e.target.value)} />
        </label>
        <label className="text-xs text-slate-400">
          CEO evening review
          <Input type="time" value={s.limits.ceoReviewTime} onChange={(e) => setLimit('ceoReviewTime', e.target.value)} />
        </label>
        <label className="text-xs text-slate-400 sm:col-span-2">
          Your WhatsApp number (the CEO sends you the daily brief here)
          <Input placeholder="e.g. 9876543210" value={s.limits.ownerWhatsapp} onChange={(e) => setLimit('ownerWhatsapp', e.target.value)} />
        </label>
        {NUM_FIELDS.map(([k, label]) => (
          <label key={k} className="text-xs text-slate-400">
            {label}
            <Input type="number" min={0} value={s.limits[k] as number} onChange={(e) => setLimit(k, Number(e.target.value) as never)} />
          </label>
        ))}
        {BOOL_FIELDS.map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 text-sm text-slate-300 sm:col-span-2">
            <input type="checkbox" checked={s.limits[k] as boolean} onChange={(e) => setLimit(k, e.target.checked as never)} /> {label}
          </label>
        ))}
      </Card>
      <div className="flex justify-end">
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          <Save size={15} /> Save
        </Button>
      </div>
    </div>
  );
}

const TABS = [
  ['overview', 'Overview', Crown],
  ['tasks', 'Tasks', FileText],
  ['approvals', 'Approvals', ShieldCheck],
  ['briefs', 'CEO briefs', FileText],
  ['content', 'Content', FileText],
  ['video', 'Video studio', Clapperboard],
  ['settings', 'Settings', Settings2],
] as const;
type TabKey = (typeof TABS)[number][0];

export function AiCompanyPage() {
  const [tab, setTab] = useUrlTab<TabKey>(
    TABS.map((t) => t[0]),
    'overview'
  );
  const { data } = useQuery<Overview>({ queryKey: ['ai-company', 'overview'], queryFn: async () => (await api.get('/ai-company/overview')).data, refetchInterval: 10000 });

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">AI Company</h1>
          <p className="text-sm text-slate-400">An AI CEO and AI employees run the agency every day, within the limits you set. Anything beyond the limits waits for your OK.</p>
        </div>
        {data && (
          <span
            className={clsx(
              'rounded-full px-3 py-1 text-xs font-medium',
              !data.settings.enabled ? 'bg-slate-500/20 text-slate-300' : data.settings.dryRun ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'
            )}
          >
            {!data.settings.enabled ? 'OFF' : data.settings.dryRun ? 'Dry run' : 'LIVE'}
          </span>
        )}
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-surface-border">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={clsx(
              'whitespace-nowrap border-b-2 px-3 py-2 text-sm',
              tab === key ? 'border-accent text-slate-100' : 'border-transparent text-slate-400 hover:text-slate-200'
            )}
          >
            {label}
            {key === 'approvals' && !!data?.pendingApprovals && <span className="ml-1.5 rounded-full bg-amber-500/20 px-1.5 text-xs text-amber-300">{data.pendingApprovals}</span>}
          </button>
        ))}
      </div>

      {!data ? (
        <Card className="p-5 text-sm text-slate-400">Loading…</Card>
      ) : tab === 'overview' ? (
        <OverviewTab data={data} />
      ) : tab === 'tasks' ? (
        <TasksTab />
      ) : tab === 'approvals' ? (
        <ApprovalsTab />
      ) : tab === 'briefs' ? (
        <BriefsTab />
      ) : tab === 'content' ? (
        <ContentTab />
      ) : tab === 'video' ? (
        <VideoTab />
      ) : (
        <SettingsTab key={JSON.stringify(data.settings)} initial={data.settings} />
      )}
    </div>
  );
}
