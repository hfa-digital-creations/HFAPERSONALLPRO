import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, AlertTriangle, CheckCircle2, Loader2, RotateCcw, Wrench, XCircle } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface AppError {
  id: string;
  source: 'server' | 'client' | 'job';
  message: string;
  context: Record<string, string>;
  count: number;
  status: 'open' | 'fixing' | 'fixed' | 'ignored';
  last_seen: string;
}
interface FixRun {
  id: string;
  status: 'running' | 'succeeded' | 'failed' | 'reverted';
  summary: string | null;
  instruction: string | null;
  error_message: string | null;
  files_changed: { path: string; change: string }[];
  cost_usd: string | null;
  started_at: string;
  requested_by_name: string | null;
}
interface Health {
  availability: { available: boolean; reason?: string };
  errors: AppError[];
  runs: FixRun[];
  running: boolean;
}

const errorText = (err: unknown) => (err as { response?: { data?: { error?: string } } }).response?.data?.error || 'Something went wrong';
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const where = (e: AppError) => e.context?.route ? `${e.context.method || ''} ${e.context.route}`.trim() : e.context?.job ? `job: ${e.context.job}` : e.context?.page ? `page: ${e.context.page}` : e.source;

/**
 * Settings → System health (admins): errors the app recorded about itself,
 * AI code fixes by Claude (also triggered by voice: "any errors?" → "proceed"),
 * and Undo for any fix.
 */
export function SystemHealthSection() {
  const qc = useQueryClient();
  const [describe, setDescribe] = useState('');
  const { data, error } = useQuery<Health>({
    queryKey: ['system-health'],
    queryFn: async () => (await api.get('/system-health')).data,
    refetchInterval: (q) => (q.state.data?.running ? 4000 : 30000),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['system-health'] });

  const fix = useMutation({
    mutationFn: async (p: { errorId?: string; description?: string }) =>
      p.errorId ? api.post(`/system-health/errors/${p.errorId}/fix`) : api.post('/system-health/fix', { description: p.description }),
    onSuccess: () => {
      toast.success('Claude is fixing it — you’ll be told when it’s done.');
      setDescribe('');
      refresh();
    },
    onError: (err) => toast.error(errorText(err)),
  });
  const setStatus = useMutation({
    mutationFn: async (p: { id: string; status: 'open' | 'ignored' }) => api.post(`/system-health/errors/${p.id}/status`, { status: p.status }),
    onSuccess: refresh,
  });
  const undo = useMutation({
    mutationFn: async (id: string) => (await api.post(`/system-health/runs/${id}/undo`)).data,
    onSuccess: (r) => {
      toast.success(`Undone — restored ${r.restored} file(s).`);
      refresh();
    },
    onError: (err) => toast.error(errorText(err)),
  });

  if (error) return null; // not an admin
  if (!data) return null;
  const open = data.errors.filter((e) => e.status === 'open' || e.status === 'fixing');
  const canFix = data.availability.available && !data.running;

  async function confirmFix(e: AppError) {
    if (await confirmAction({ title: 'Fix with Claude?', message: `Claude will change the app's code to fix:\n"${e.message.slice(0, 200)}"\n\nIt runs in the background (a few minutes), checks its work, and you can undo it.` }))
      fix.mutate({ errorId: e.id });
  }

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity size={16} className="text-accent-hover" />
          <div>
            <p className="text-sm font-semibold text-slate-200">System health & AI fixes</p>
            <p className="text-xs text-slate-500">Errors the app logs about itself. Ask the voice assistant “ஏதாவது error இருக்கா?” — say “proceed” and Claude fixes it.</p>
          </div>
        </div>
        <span className={clsx('rounded-full px-2 py-0.5 text-[11px]', open.length ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300')}>
          {open.length ? `${open.length} open` : 'All clear'}
        </span>
      </div>

      {!data.availability.available && <p className="rounded-lg bg-surface-raised p-3 text-xs text-slate-400">AI fixing is off: {data.availability.reason}</p>}
      {data.running && (
        <p className="flex items-center gap-2 text-sm text-slate-300">
          <Loader2 size={15} className="animate-spin text-accent-hover" /> Claude is working on a fix…
        </p>
      )}

      {open.length > 0 && (
        <div className="divide-y divide-surface-border rounded-lg border border-surface-border">
          {open.map((e) => (
            <div key={e.id} className="flex flex-wrap items-start gap-3 p-3">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-400" />
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm text-slate-200">{e.message}</p>
                <p className="text-xs text-slate-500">
                  {where(e)} · {e.count}× · last {when(e.last_seen)}
                </p>
              </div>
              <div className="flex gap-1">
                {e.status === 'fixing' ? (
                  <span className="text-xs text-accent-hover">fixing…</span>
                ) : (
                  <>
                    <Button variant="outline" className="!px-2.5 !py-1 text-xs" disabled={!canFix || fix.isPending} onClick={() => confirmFix(e)}>
                      <Wrench size={13} /> Fix with Claude
                    </Button>
                    <Button variant="ghost" className="!px-2.5 !py-1 text-xs" onClick={() => setStatus.mutate({ id: e.id, status: 'ignored' })}>
                      Ignore
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <p className="text-xs text-slate-400">Something not working that isn't listed? Describe it and Claude will look for the cause:</p>
        <textarea
          className="min-h-[60px] w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent"
          value={describe}
          onChange={(e) => setDescribe(e.target.value)}
          placeholder="e.g. “In CRM → Deals, the total value shows ₹0 even when deals exist”"
        />
        <Button variant="outline" disabled={!canFix || describe.trim().length < 10 || fix.isPending} onClick={() => fix.mutate({ description: describe })}>
          <Wrench size={14} /> Ask Claude to fix
        </Button>
      </div>

      {data.runs.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Fix history</p>
          {data.runs.map((r) => (
            <div key={r.id} className="rounded-lg border border-surface-border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {r.status === 'running' ? (
                  <Loader2 size={14} className="animate-spin text-accent-hover" />
                ) : r.status === 'succeeded' ? (
                  <CheckCircle2 size={14} className="text-emerald-400" />
                ) : r.status === 'reverted' ? (
                  <RotateCcw size={14} className="text-slate-400" />
                ) : (
                  <XCircle size={14} className="text-red-400" />
                )}
                <span className="min-w-0 flex-1 truncate text-slate-200">{r.error_message || r.instruction}</span>
                <span className="text-xs text-slate-500">
                  {when(r.started_at)}
                  {r.cost_usd ? ` · $${Number(r.cost_usd).toFixed(2)}` : ''}
                </span>
                {r.status === 'succeeded' && r.files_changed.length > 0 && (
                  <Button
                    variant="ghost"
                    className="!px-2 !py-1 text-xs"
                    disabled={undo.isPending}
                    onClick={async () => {
                      if (await confirmAction({ title: 'Undo this fix?', message: `Restore ${r.files_changed.length} file(s) to how they were before the fix.`, danger: true })) undo.mutate(r.id);
                    }}
                  >
                    <RotateCcw size={13} /> Undo
                  </Button>
                )}
              </div>
              {r.summary && <p className="mt-2 whitespace-pre-wrap text-xs text-slate-400">{r.summary.split('\nFiles:')[0]}</p>}
              {r.files_changed.length > 0 && (
                <p className="mt-1 font-mono text-[11px] text-slate-500">{r.files_changed.map((f) => `${f.change}: ${f.path}`).join(' · ')}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
