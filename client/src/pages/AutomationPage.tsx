import { useState } from 'react';
import { useUrlTab } from '@/lib/useUrlTab';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock3, Pencil, Play, Plus, Sparkles, Trash2, XCircle, Zap } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { WorkflowEditor, fieldCls, type Catalog, type WorkflowDraft } from '@/components/automation/WorkflowEditor';
import { AiAutomationPanel } from '@/components/automation/AiAutomationPanel';

interface Workflow extends WorkflowDraft {
  id: string;
  is_active: boolean;
  run_count: number;
  last_run_at: string | null;
  last_status: string | null;
  waiting_count: number;
}

interface Run {
  id: string;
  workflow_name: string;
  client_name: string | null;
  status: 'running' | 'waiting' | 'completed' | 'failed' | 'skipped';
  log: { step: number; label: string; status: string; message: string }[];
  error: string | null;
  resume_at: string | null;
  started_at: string;
}

const TABS = [
  { key: 'ai', label: 'AI Automation Engineer' },
  { key: 'workflows', label: 'Workflows' },
  { key: 'runs', label: 'Run history' },
] as const;

const EMPTY: WorkflowDraft = { name: '', trigger_type: 'event', trigger_event: 'lead.created', conditions: [], steps: [] };

const STATUS_STYLE: Record<Run['status'], string> = {
  completed: 'text-emerald-300 bg-emerald-500/15',
  waiting: 'text-sky-300 bg-sky-500/15',
  running: 'text-accent-hover bg-accent/15',
  failed: 'text-red-300 bg-red-500/15',
  skipped: 'text-slate-400 bg-slate-500/15',
};

function timeAgo(iso: string | null) {
  if (!iso) return 'never';
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const h = Math.floor(mins / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

function triggerSummary(w: WorkflowDraft, catalog?: Catalog) {
  if (w.trigger_type === 'manual') return 'Run manually';
  if (w.trigger_type === 'schedule') {
    const s = w.schedule;
    if (!s) return 'Scheduled';
    if (s.frequency === 'hourly') return 'Every hour';
    const day = s.frequency === 'weekly' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][s.weekday ?? 1] + ' ' : 'Daily ';
    return `${day}at ${s.time || '09:00'}`;
  }
  return `When: ${catalog?.triggers[w.trigger_event || '']?.label || w.trigger_event}`;
}

function AiBuilder({ onDraft }: { onDraft: (d: WorkflowDraft) => void }) {
  const [text, setText] = useState('');
  const draft = useMutation({
    mutationFn: async () => (await api.post('/automation/workflows/ai-draft', { description: text })).data.draft as WorkflowDraft,
    onSuccess: (d) => onDraft(d),
    onError: (err: { response?: { data?: { error?: string } } }) => toast.error(err.response?.data?.error || 'AI could not build that'),
  });
  return (
    <Card className="space-y-3 p-5">
      <div className="flex items-center gap-2">
        <Sparkles size={16} className="text-accent-hover" />
        <p className="text-sm font-semibold text-slate-100">Build with AI</p>
      </div>
      <textarea
        className={clsx(fieldCls, 'min-h-[72px]')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Describe it in Tamil or English — e.g. “புது lead வந்தா WhatsApp-ல வணக்கம் சொல்லு, 2 நாள் கழிச்சு இன்னும் lead-ஆவே இருந்தா follow-up அனுப்பு”"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && text.trim().length >= 5) draft.mutate();
        }}
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-slate-500">It drafts the workflow — you review, test and save it.</p>
        <Button onClick={() => draft.mutate()} disabled={draft.isPending || text.trim().length < 5}>
          <Sparkles size={14} /> {draft.isPending ? 'Building…' : 'Build workflow'}
        </Button>
      </div>
    </Card>
  );
}

function WorkflowsTab({ catalog, onEdit }: { catalog: Catalog; onEdit: (w: WorkflowDraft) => void }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery<{ workflows: Workflow[] }>({
    queryKey: ['workflows'],
    queryFn: async () => (await api.get('/automation/workflows')).data,
    refetchInterval: 20000,
  });
  const workflows = data?.workflows ?? [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['workflows'] });

  const toggle = useMutation({
    mutationFn: async (w: Workflow) => api.put(`/automation/workflows/${w.id}`, { is_active: !w.is_active }),
    onSuccess: refresh,
  });
  const runNow = useMutation({
    mutationFn: async (w: Workflow) => (await api.post(`/automation/workflows/${w.id}/run`, {})).data.run,
    onSuccess: (run) => {
      toast[run.status === 'failed' ? 'error' : 'success'](run.status === 'failed' ? run.error : `Run ${run.status}`);
      refresh();
      qc.invalidateQueries({ queryKey: ['workflow-runs'] });
    },
  });
  async function remove(w: Workflow) {
    if (!(await confirmAction({ title: 'Delete workflow', message: `Delete "${w.name}"? Runs that are waiting will be cancelled.`, danger: true }))) return;
    await api.delete(`/automation/workflows/${w.id}`);
    toast.success('Workflow deleted');
    refresh();
  }

  const categories = Array.from(new Set(catalog.templates.map((t) => t.category)));
  const [category, setCategory] = useState<string>('All');
  const templates = catalog.templates.filter((t) => category === 'All' || t.category === category);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <AiBuilder onDraft={(d) => onEdit(d)} />
        <Card className="flex flex-col justify-between gap-3 p-5">
          <div>
            <p className="text-sm font-semibold text-slate-100">Build it yourself</p>
            <p className="mt-1 text-xs text-slate-400">
              Pick a trigger, add conditions, then chain steps: WhatsApp, email, notifications, tasks, CRM updates, AI-written messages, waits, webhooks and AI sales calls.
            </p>
          </div>
          <Button variant="outline" onClick={() => onEdit({ ...EMPTY, steps: [] })}>
            <Plus size={14} /> New workflow
          </Button>
        </Card>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">Your workflows</h2>
        </div>
        {isLoading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : workflows.length === 0 ? (
          <Card className="p-5 text-sm text-slate-400">No workflows yet — start from a template below or describe one to the AI.</Card>
        ) : (
          <div className="space-y-2">
            {workflows.map((w) => (
              <Card key={w.id} className="flex flex-wrap items-center gap-3 p-4">
                <button
                  type="button"
                  role="switch"
                  aria-checked={w.is_active}
                  aria-label={w.is_active ? 'Turn off' : 'Turn on'}
                  onClick={() => toggle.mutate(w)}
                  className={clsx('relative h-5 w-9 shrink-0 rounded-full transition-colors', w.is_active ? 'bg-emerald-500' : 'bg-slate-600')}
                >
                  <span className={clsx('absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all', w.is_active ? 'left-[18px]' : 'left-0.5')} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-100">{w.name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {triggerSummary(w, catalog)} · {w.steps.length} step{w.steps.length === 1 ? '' : 's'} · {w.run_count} run{w.run_count === 1 ? '' : 's'} · last {timeAgo(w.last_run_at)}
                    {w.waiting_count > 0 ? ` · ${w.waiting_count} waiting` : ''}
                  </p>
                </div>
                {w.last_status && (
                  <span className={clsx('rounded-full px-2 py-0.5 text-[11px]', STATUS_STYLE[w.last_status as Run['status']])}>{w.last_status}</span>
                )}
                <div className="flex items-center gap-1">
                  {w.trigger_type !== 'event' && (
                    <Button variant="ghost" className="!px-2" onClick={() => runNow.mutate(w)} disabled={runNow.isPending} title="Run now">
                      <Play size={15} />
                    </Button>
                  )}
                  <Button variant="ghost" className="!px-2" onClick={() => onEdit(w)} title="Edit">
                    <Pencil size={15} />
                  </Button>
                  <Button variant="ghost" className="!px-2 hover:!text-red-400" onClick={() => remove(w)} title="Delete">
                    <Trash2 size={15} />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">Templates</h2>
          <div className="flex flex-wrap gap-1">
            {['All', ...categories].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className={clsx('rounded-full px-3 py-1 text-xs', category === c ? 'bg-accent/20 text-accent-hover' : 'text-slate-400 hover:bg-surface-raised')}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {templates.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => onEdit({ ...t, id: undefined })}
              className="group rounded-xl border border-surface-border bg-surface p-4 text-left transition-colors hover:border-accent/50"
            >
              <div className="mb-2 flex items-center gap-2">
                <Zap size={14} className="text-accent-hover" />
                <span className="text-[11px] uppercase tracking-wider text-slate-500">{t.category}</span>
              </div>
              <p className="text-sm font-medium text-slate-100">{t.name}</p>
              <p className="mt-1 text-xs text-slate-400">{t.description}</p>
              <p className="mt-2 text-[11px] text-slate-500 group-hover:text-accent-hover">
                {triggerSummary(t, catalog)} · {t.steps.length} steps → Use template
              </p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function RunsTab() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery<{ runs: Run[] }>({
    queryKey: ['workflow-runs'],
    queryFn: async () => (await api.get('/automation/runs')).data,
    refetchInterval: 15000,
  });
  const [open, setOpen] = useState<string | null>(null);
  const runs = data?.runs ?? [];

  async function cancel(id: string) {
    await api.post(`/automation/runs/${id}/cancel`);
    toast.success('Run cancelled');
    qc.invalidateQueries({ queryKey: ['workflow-runs'] });
  }

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  if (!runs.length) return <Card className="p-5 text-sm text-slate-400">No runs yet — they appear here the moment a workflow fires.</Card>;
  return (
    <Card className="overflow-hidden !p-0">
      {runs.map((r) => (
        <div key={r.id} className="border-b border-surface-border last:border-0">
          <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-raised/50">
            {r.status === 'completed' ? (
              <CheckCircle2 size={15} className="text-emerald-400" />
            ) : r.status === 'failed' ? (
              <XCircle size={15} className="text-red-400" />
            ) : (
              <Clock3 size={15} className="text-sky-400" />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-slate-100">
                {r.workflow_name}
                {r.client_name ? <span className="text-slate-400"> · {r.client_name}</span> : null}
              </p>
              <p className="truncate text-xs text-slate-500">
                {timeAgo(r.started_at)}
                {r.status === 'waiting' && r.resume_at ? ` · continues ${new Date(r.resume_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}
                {r.error ? ` · ${r.error}` : ''}
              </p>
            </div>
            <span className={clsx('rounded-full px-2 py-0.5 text-[11px]', STATUS_STYLE[r.status])}>{r.status}</span>
          </button>
          {open === r.id && (
            <div className="space-y-1 px-4 pb-4 pl-11 text-sm">
              {r.log.length === 0 && <p className="text-slate-500">No steps yet.</p>}
              {r.log.map((l, i) => (
                <p key={i} className={l.status === 'error' ? 'text-red-400' : l.status === 'stopped' ? 'text-amber-300' : 'text-slate-300'}>
                  <span className="mr-1 text-xs text-slate-500">{l.step ? `${l.step}.` : '•'}</span>
                  {l.message}
                </p>
              ))}
              {r.status === 'waiting' && (
                <Button variant="outline" className="mt-2" onClick={() => cancel(r.id)}>
                  Cancel this run
                </Button>
              )}
            </div>
          )}
        </div>
      ))}
    </Card>
  );
}

export function AutomationPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useUrlTab<(typeof TABS)[number]['key']>(TABS.map((t) => t.key), 'ai');
  const [editing, setEditing] = useState<WorkflowDraft | null>(null);
  const { data: catalog, error } = useQuery<Catalog>({
    queryKey: ['automation-catalog'],
    queryFn: async () => (await api.get('/automation/catalog')).data,
    staleTime: Infinity,
  });

  return (
    <div className="flex h-full flex-col space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Automation</h1>
        <p className="text-sm text-slate-500">When something happens in your business, do the follow-up work automatically — WhatsApp, email, tasks, AI messages and more.</p>
      </div>

      <div className="flex gap-1 border-b border-surface-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={clsx('-mb-px border-b-2 px-4 py-2 text-sm', tab === t.key ? 'border-accent text-slate-100' : 'border-transparent text-slate-400 hover:text-slate-200')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'ai' ? (
        <AiAutomationPanel onCreated={() => qc.invalidateQueries({ queryKey: ['workflows'] })} />
      ) : error ? (
        <Card className="p-5 text-sm text-slate-400">Workflows are available to admins. Pick an organization first if you're a super admin.</Card>
      ) : !catalog ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : tab === 'workflows' ? (
        <WorkflowsTab catalog={catalog} onEdit={setEditing} />
      ) : (
        <RunsTab />
      )}

      {editing && catalog && (
        <WorkflowEditor
          initial={editing}
          catalog={catalog}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            qc.invalidateQueries({ queryKey: ['workflows'] });
          }}
        />
      )}
    </div>
  );
}
