import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CalendarPlus, Loader2, Sparkles, Trash2 } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface PlanSummary {
  id: string;
  title: string;
  status: 'generating' | 'ready' | 'failed';
  progress: string | null;
  created_at: string;
}
interface Plan extends PlanSummary {
  error: string | null;
  plan: string | null;
  calendar: { day: number; platform: string; format: string; pillar: string; topic: string; hook: string }[];
  kpis: { metric: string; target: string; why: string }[];
  sources: { title: string; url: string }[];
  live_search: boolean;
}

const CHANNELS = ['instagram', 'facebook', 'whatsapp', 'google', 'youtube', 'linkedin'];
export const fieldCls =
  'w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent';
const errorText = (err: unknown) => (err as { response?: { data?: { error?: string } } }).response?.data?.error || 'Something went wrong';

export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-doc">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: (p) => <a {...p} target="_blank" rel="noreferrer" /> }}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

function PlanForm({ onCreated }: { onCreated: (id: string) => void }) {
  const [f, setF] = useState({ business: '', industry: '', location: '', offering: '', goal: '', budget: '', audience: '', contentLanguage: 'Tamil + English mix', researchProjectId: '' });
  const [channels, setChannels] = useState<string[]>(['instagram', 'whatsapp']);
  const { data: briefs } = useQuery<{ projects: { id: string; title: string; status: string }[] }>({
    queryKey: ['research-projects'],
    queryFn: async () => (await api.get('/research/studio')).data,
  });
  const create = useMutation({
    mutationFn: async () => (await api.post('/marketing/plans', { ...f, channels })).data.plan as PlanSummary,
    onSuccess: (p) => onCreated(p.id),
    onError: (err) => toast.error(errorText(err)),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const readyBriefs = (briefs?.projects || []).filter((b) => b.status !== 'analyzing' && b.status !== 'failed');

  return (
    <Card className="space-y-3 p-5">
      <div className="flex items-center gap-2">
        <Sparkles size={16} className="text-accent-hover" />
        <p className="text-sm font-semibold text-slate-100">New marketing strategy</p>
      </div>
      {readyBriefs.length > 0 && (
        <label className="block space-y-1 text-xs text-slate-400">
          <span>Start from a Research Studio brief (reuses its requirement + competitors)</span>
          <select className={fieldCls} value={f.researchProjectId} onChange={set('researchProjectId')}>
            <option value="">— none —</option>
            {readyBriefs.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <Input value={f.business} onChange={set('business')} placeholder="Business name" />
        <Input value={f.industry} onChange={set('industry')} placeholder="Industry (e.g. bridal makeup)" />
        <Input value={f.location} onChange={set('location')} placeholder="City (e.g. Salem, Tamil Nadu)" />
        <Input value={f.budget} onChange={set('budget')} placeholder="Monthly budget (e.g. ₹30,000)" />
      </div>
      <Input value={f.goal} onChange={set('goal')} placeholder="Goal (e.g. 200 online orders a month)" />
      <textarea className={clsx(fieldCls, 'min-h-[64px]')} value={f.offering} onChange={set('offering')} placeholder="What they sell / key offer (optional)" />
      <div className="flex flex-wrap gap-1.5">
        {CHANNELS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setChannels((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]))}
            className={clsx('rounded-full border px-2.5 py-1 text-xs capitalize', channels.includes(c) ? 'border-accent bg-accent/20 text-accent-hover' : 'border-surface-border text-slate-400')}
          >
            {c}
          </button>
        ))}
      </div>
      <select className={fieldCls} value={f.contentLanguage} onChange={set('contentLanguage')}>
        {['Tamil + English mix', 'Tamil', 'English', 'Hindi', 'Telugu', 'Malayalam', 'Kannada'].map((l) => (
          <option key={l}>{l}</option>
        ))}
      </select>
      <Button className="w-full" onClick={() => create.mutate()} disabled={create.isPending || (!f.business.trim() && !f.industry.trim() && !f.researchProjectId)}>
        {create.isPending ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Research & build strategy
      </Button>
    </Card>
  );
}

function PlanDetail({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const qc = useQueryClient();
  const [startDate, setStartDate] = useState(new Date(Date.now() + 86400e3).toISOString().slice(0, 10));
  const { data } = useQuery<{ plan: Plan }>({
    queryKey: ['marketing-plan', id],
    queryFn: async () => (await api.get(`/marketing/plans/${id}`)).data,
    refetchInterval: (q) => (q.state.data?.plan.status === 'generating' ? 2500 : false),
  });
  const toCalendar = useMutation({
    mutationFn: async () => (await api.post(`/marketing/plans/${id}/calendar`, { startDate })).data.added as number,
    onSuccess: (n) => {
      toast.success(`Added ${n} posts to the content calendar`);
      qc.invalidateQueries({ queryKey: ['marketing-content'] });
    },
    onError: (err) => toast.error(errorText(err)),
  });
  const p = data?.plan;
  if (!p) return <Card className="p-5 text-sm text-slate-400">Loading…</Card>;

  async function remove() {
    if (!(await confirmAction({ title: 'Delete plan', message: `Delete "${p!.title}"?`, danger: true }))) return;
    await api.delete(`/marketing/plans/${p!.id}`);
    onDeleted();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-100">{p.title}</h2>
          {p.status === 'ready' && (
            <span className={clsx('mt-1 inline-block rounded-full px-2 py-0.5 text-[11px]', p.live_search ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300')}>
              {p.live_search ? 'Backed by live trend research' : 'Best-practice plan (no live search)'}
            </span>
          )}
        </div>
        <Button variant="ghost" className="!px-2 hover:!text-red-400" onClick={remove} title="Delete">
          <Trash2 size={15} />
        </Button>
      </div>
      {p.status === 'generating' && (
        <Card className="flex items-center gap-3 p-4 text-sm text-slate-300">
          <Loader2 size={16} className="animate-spin text-accent-hover" /> {p.progress || 'Working…'}
        </Card>
      )}
      {p.status === 'failed' && <Card className="p-4 text-sm text-red-300">{p.error}</Card>}
      {p.plan && (
        <Card className="p-5">
          <Markdown>{p.plan}</Markdown>
        </Card>
      )}
      {p.calendar.length > 0 && (
        <Card className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-100">30-day content calendar</p>
            <div className="flex items-center gap-2">
              <input type="date" className={clsx(fieldCls, '!w-auto')} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              <Button onClick={() => toCalendar.mutate()} disabled={toCalendar.isPending}>
                <CalendarPlus size={15} /> Add to calendar
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="py-1.5 pr-3">Day</th>
                  <th className="pr-3">Channel</th>
                  <th className="pr-3">Format</th>
                  <th className="pr-3">Pillar</th>
                  <th className="pr-3">Topic</th>
                  <th>Hook</th>
                </tr>
              </thead>
              <tbody className="text-slate-300">
                {p.calendar.map((c, i) => (
                  <tr key={i} className="border-t border-surface-border align-top">
                    <td className="py-1.5 pr-3 text-slate-500">{c.day}</td>
                    <td className="pr-3 capitalize">{c.platform}</td>
                    <td className="pr-3">{c.format}</td>
                    <td className="pr-3">{c.pillar}</td>
                    <td className="pr-3">{c.topic}</td>
                    <td>{c.hook}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {p.sources.length > 0 && (
        <details className="text-xs text-slate-400">
          <summary className="cursor-pointer text-slate-300">Research sources ({p.sources.length})</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            {p.sources.map((s, i) => (
              <li key={i}>
                <a href={s.url} target="_blank" rel="noreferrer" className="hover:text-accent-hover hover:underline">
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

export function StrategyLab() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const { data, error } = useQuery<{ plans: PlanSummary[] }>({
    queryKey: ['marketing-plans'],
    queryFn: async () => (await api.get('/marketing/plans')).data,
    refetchInterval: 10000,
  });
  const plans = data?.plans ?? [];
  useEffect(() => {
    if (!selected && plans[0]) setSelected(plans[0].id);
  }, [plans, selected]);
  if (error) return <Card className="p-5 text-sm text-slate-400">{errorText(error)}</Card>;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      <div className="space-y-4">
        <PlanForm
          onCreated={(id) => {
            setSelected(id);
            qc.invalidateQueries({ queryKey: ['marketing-plans'] });
          }}
        />
        <Card className="overflow-hidden !p-0">
          <p className="border-b border-surface-border px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Strategies</p>
          {plans.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">No strategies yet.</p>
          ) : (
            plans.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelected(p.id)}
                className={clsx('flex w-full items-center gap-2 border-b border-surface-border px-4 py-2.5 text-left last:border-0', selected === p.id ? 'bg-accent/10' : 'hover:bg-surface-raised/50')}
              >
                <span className="min-w-0 flex-1 truncate text-sm text-slate-200">{p.title}</span>
                <span className={clsx('rounded-full px-2 py-0.5 text-[10px]', p.status === 'ready' ? 'bg-emerald-500/15 text-emerald-300' : p.status === 'failed' ? 'bg-red-500/15 text-red-300' : 'bg-accent/15 text-accent-hover')}>
                  {p.status}
                </span>
              </button>
            ))
          )}
        </Card>
      </div>
      <div>
        {selected ? (
          <PlanDetail
            key={selected}
            id={selected}
            onDeleted={() => {
              setSelected(null);
              qc.invalidateQueries({ queryKey: ['marketing-plans'] });
            }}
          />
        ) : (
          <Card className="p-8 text-center text-sm text-slate-400">
            Describe a business (or pick a Research Studio brief) and get a complete, research-backed marketing strategy with a 30-day content calendar.
          </Card>
        )}
      </div>
    </div>
  );
}
