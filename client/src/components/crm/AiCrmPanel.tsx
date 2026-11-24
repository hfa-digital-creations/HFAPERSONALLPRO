import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Flame, Play, Search, Send, UserCheck } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface CrmAi {
  metrics: {
    funnel: { stage: string; deals: number; value: number; won: boolean; lost: boolean }[];
    openPipelineValue: number;
    winRate: number | null;
    leadToClient90d: number | null;
    leads30d: number;
    leadsGrowth: number | null;
    hot: number;
    warm: number;
    unassigned: number;
    stalled: number;
    medianReplyMinutes: number | null;
    sources: { source: string; leads: number; converted: number }[];
  };
  lastRun: { summary: string; finished_at: string; output: { won?: string[]; lost?: string[]; stalled?: string[]; duplicates?: string[]; ownersAssigned?: string[] } } | null;
}

const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;

function Stat({ label, value, sub, tone }: { label: string; value: string | number; sub?: string; tone?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-slate-400">{label}</div>
      <div className={clsx('mt-1 text-xl font-semibold', tone || 'text-slate-100')}>{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </Card>
  );
}

/** The AI CRM Manager tab: live pipeline numbers and what the AI did. */
export function AiCrmPanel() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery<CrmAi>({ queryKey: ['crm-ai'], queryFn: async () => (await api.get('/clients/ai/overview')).data, refetchInterval: 30000 });
  const run = useMutation({
    mutationFn: async (job: string) => (await api.post('/clients/ai/run', { job })).data,
    onSuccess: (d) => {
      toast.success(`Started: ${d.task.title}`);
      setTimeout(() => qc.invalidateQueries({ queryKey: ['crm-ai'] }), 20000);
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Could not start'),
  });
  if (isLoading || !data) return <Card className="p-5 text-sm text-slate-400">Loading live CRM…</Card>;
  const m = data.metrics;
  const open = m.funnel.filter((s) => !s.won && !s.lost);
  const maxDeals = Math.max(1, ...m.funnel.map((s) => s.deals));
  const o = data.lastRun?.output;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bot size={18} className="text-accent-hover" />
          <div>
            <div className="font-medium text-slate-100">AI CRM Manager</div>
            <div className="text-xs text-slate-500">
              Finds leads, qualifies them, follows up, assigns owners and closes deals won/lost — automatically.
              {data.lastRun && ` Last run ${new Date(data.lastRun.finished_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.`}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => run.mutate('prospects')} disabled={run.isPending}>
            <Search size={14} /> Find leads
          </Button>
          <Button variant="outline" onClick={() => run.mutate('qualify')} disabled={run.isPending}>
            <Flame size={14} /> Qualify
          </Button>
          <Button variant="outline" onClick={() => run.mutate('nurture')} disabled={run.isPending}>
            <Send size={14} /> Follow up
          </Button>
          <Button onClick={() => run.mutate('crm')} disabled={run.isPending}>
            <Play size={14} /> Tidy CRM now
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="New leads (30 days)" value={m.leads30d} sub={m.leadsGrowth != null ? `${m.leadsGrowth >= 0 ? '▲' : '▼'} ${Math.abs(m.leadsGrowth)}% vs previous 30 days` : undefined} />
        <Stat label="Hot / warm leads" value={`${m.hot} / ${m.warm}`} tone="text-amber-300" />
        <Stat label="Open pipeline" value={inr(m.openPipelineValue)} sub={`${open.reduce((a, s) => a + s.deals, 0)} open deal(s)`} />
        <Stat label="Win rate (closed deals)" value={m.winRate != null ? `${m.winRate}%` : '—'} sub={m.leadToClient90d != null ? `lead → client ${m.leadToClient90d}% (90 days)` : undefined} />
        <Stat label="Median WhatsApp reply time" value={m.medianReplyMinutes != null ? `${m.medianReplyMinutes} min` : '—'} sub="last 30 days" />
        <Stat label="Stalled deals (10+ days)" value={m.stalled} tone={m.stalled ? 'text-red-300' : undefined} />
        <Stat label="Leads without an owner" value={m.unassigned} tone={m.unassigned ? 'text-amber-300' : undefined} sub="assigned by the AI each day" />
        <Stat label="Lead sources (90 days)" value={m.sources.length} sub={m.sources[0] ? `top: ${m.sources[0].source}` : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-2 p-4">
          <h2 className="text-sm font-semibold text-slate-200">Pipeline funnel</h2>
          {m.funnel.map((s) => (
            <div key={s.stage}>
              <div className="flex justify-between text-xs">
                <span className={s.won ? 'text-emerald-300' : s.lost ? 'text-red-300' : 'text-slate-300'}>{s.stage}</span>
                <span className="text-slate-400">
                  {s.deals} · {inr(s.value)}
                </span>
              </div>
              <div className="mt-1 h-2 rounded bg-surface-raised">
                <div className={clsx('h-2 rounded', s.won ? 'bg-emerald-500' : s.lost ? 'bg-red-500/70' : 'bg-accent')} style={{ width: `${(s.deals / maxDeals) * 100}%` }} />
              </div>
            </div>
          ))}
        </Card>
        <Card className="space-y-2 p-4">
          <h2 className="text-sm font-semibold text-slate-200">Where leads come from (90 days)</h2>
          {m.sources.length ? (
            m.sources.map((s) => (
              <div key={s.source} className="flex justify-between text-xs">
                <span className="text-slate-300">{s.source}</span>
                <span className="text-slate-400">
                  {s.leads} lead(s) · {s.converted} client(s){s.leads ? ` · ${Math.round((s.converted / s.leads) * 100)}%` : ''}
                </span>
              </div>
            ))
          ) : (
            <p className="text-xs text-slate-500">No leads in the last 90 days.</p>
          )}
        </Card>
      </div>

      {o && (
        <Card className="space-y-1 p-4 text-xs text-slate-400">
          <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-slate-200">
            <UserCheck size={14} /> What the AI did last run
          </h2>
          <div>Won: {o.won?.length ? o.won.join(', ') : 'none'}</div>
          <div>Closed lost: {o.lost?.length ? o.lost.join(', ') : 'none'}</div>
          <div>Owners assigned: {o.ownersAssigned?.length ? o.ownersAssigned.join(', ') : 'none'}</div>
          <div>Stalled (nudged): {o.stalled?.length ? o.stalled.join(', ') : 'none'}</div>
          <div>Possible duplicates (merge by hand): {o.duplicates?.length ? o.duplicates.join('; ') : 'none'}</div>
        </Card>
      )}
    </div>
  );
}
