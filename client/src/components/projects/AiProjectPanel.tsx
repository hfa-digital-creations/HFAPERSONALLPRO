import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Bot, Loader2, Play, Sparkles } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface Overview {
  projects: { id: string; name: string; due_date: string | null; health: 'on_track' | 'at_risk' | 'late' | 'done' | null; health_note: string | null; progress_pct: number | null }[];
  team: { id: string; name: string; open_tasks: number; overdue: number }[];
}

const HEALTH = {
  on_track: ['On track', 'bg-emerald-500/15 text-emerald-300'],
  at_risk: ['At risk', 'bg-amber-500/15 text-amber-300'],
  late: ['Late', 'bg-red-500/15 text-red-300'],
  done: ['Done', 'bg-sky-500/15 text-sky-300'],
} as const;

/** AI Project Manager: create a full project from a brief, see health and team load. */
export function AiProjectPanel({ clients }: { clients: { id: string; name: string; company?: string | null }[] }) {
  const qc = useQueryClient();
  const [brief, setBrief] = useState('');
  const [clientId, setClientId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [taskId, setTaskId] = useState<string | null>(null);
  const { data } = useQuery<Overview>({ queryKey: ['projects-ai'], queryFn: async () => (await api.get('/projects/ai/overview')).data, refetchInterval: 30000 });

  // Follow the planning task until the project exists.
  const { data: taskData } = useQuery<{ task: { status: string; summary: string | null; error: string | null; output: { projectId?: string } | null } }>({
    queryKey: ['projects-ai-task', taskId],
    queryFn: async () => (await api.get(`/projects/ai/tasks/${taskId}`)).data,
    enabled: !!taskId,
    refetchInterval: 3000,
  });
  useEffect(() => {
    const t = taskData?.task;
    if (!t || ['queued', 'running'].includes(t.status)) return;
    if (t.status === 'done') {
      toast.success(t.summary || 'Project created');
      setBrief('');
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['projects-ai'] });
    } else toast.error(t.error || t.summary || 'The AI could not create the project');
    setTaskId(null);
  }, [taskData, qc]);

  const plan = useMutation({
    mutationFn: async () => (await api.post('/projects/ai/plan', { brief, clientId: clientId || null, ...(dueDate ? { dueDate } : {}) })).data,
    onSuccess: (d) => setTaskId(d.task.id),
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Could not start'),
  });
  const check = useMutation({
    mutationFn: async () => api.post('/projects/ai/check'),
    onSuccess: () => {
      toast.success('Checking every project now…');
      setTimeout(() => qc.invalidateQueries({ queryKey: ['projects-ai'] }), 15000);
    },
  });
  const busy = plan.isPending || !!taskId;

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Card className="space-y-3 p-4 lg:col-span-2">
        <div className="flex items-center gap-2 text-slate-100">
          <Sparkles size={16} className="text-accent-hover" /> Create a project with AI
        </div>
        <textarea
          className="min-h-[90px] w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
          placeholder="e.g. 30-day Instagram launch for a new saree collection: 12 reels, 2 shoots, Meta ads, weekly reports"
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          maxLength={3000}
        />
        <div className="grid grid-cols-2 gap-2">
          <select value={clientId} onChange={(e) => setClientId(e.target.value)} className="rounded-lg border border-surface-border bg-surface-raised px-2 py-2 text-sm text-slate-200">
            <option value="">No client</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.company || c.name}
              </option>
            ))}
          </select>
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} title="Deadline (optional)" />
        </div>
        <Button onClick={() => plan.mutate()} disabled={busy || brief.trim().length < 10} className="w-full">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Bot size={15} />} {busy ? 'Planning phases, tasks and assignments…' : 'Create project'}
        </Button>
        <p className="text-xs text-slate-500">The AI plans phases and tasks with due dates inside your deadline and assigns them to your team by workload.</p>
      </Card>

      <Card className="space-y-3 p-4 lg:col-span-3">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold text-slate-200">Project health (AI daily check)</div>
          <button onClick={() => check.mutate()} className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200">
            <Play size={12} /> Check now
          </button>
        </div>
        {!data?.projects.length ? (
          <p className="text-sm text-slate-500">No running projects.</p>
        ) : (
          <div className="max-h-56 space-y-2 overflow-auto pr-1">
            {data.projects.map((p) => {
              const h = p.health ? HEALTH[p.health] : null;
              return (
                <Link key={p.id} to={`/projects/${p.id}`} className="block rounded-lg bg-surface-raised p-2.5 hover:bg-surface-raised/70">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-slate-100">{p.name}</span>
                    <span className={clsx('rounded-full px-2 py-0.5 text-xs', h ? h[1] : 'bg-slate-500/20 text-slate-400')}>{h ? h[0] : 'Not checked yet'}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 rounded bg-surface">
                    <div className="h-1.5 rounded bg-accent" style={{ width: `${p.progress_pct ?? 0}%` }} />
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {p.progress_pct ?? 0}% done{p.due_date ? ` · due ${new Date(p.due_date).toLocaleDateString('en-IN')}` : ''}
                    {p.health_note ? ` · ${p.health_note}` : ''}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
        {!!data?.team.length && (
          <div className="flex flex-wrap gap-2 border-t border-surface-border pt-2 text-xs">
            {data.team.map((m) => (
              <span key={m.id} className="rounded-md bg-surface-raised px-2 py-1 text-slate-300">
                {m.name}: {m.open_tasks} open{m.overdue ? <span className="text-red-300"> · {m.overdue} overdue</span> : ''}
              </span>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
