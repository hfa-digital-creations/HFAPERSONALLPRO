import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Lightbulb, Loader2, Play, Sparkles, X } from 'lucide-react';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface Overview {
  stats: { ok: number; failed: number; waiting: number; running: number; active: number; total: number };
  failing: { name: string; failures: number; last_error: string | null }[];
  lastCheck: { summary: string; finished_at: string; output: { explained?: { automation: string; explanation: string }[]; paused?: string[] } } | null;
  suggestions: { id: string; summary: string; created_at: string }[];
}

const EXAMPLES = [
  'When a lead comes from Meta ads, welcome them on WhatsApp in Tamil and tell the lead owner',
  'Every Monday at 9 AM, send me a summary of unpaid invoices',
  'When a project is completed, wait 2 days and ask the client for a Google review on WhatsApp',
];

/** AI Automation agent: describe it in words → a working automation; health and suggestions. */
export function AiAutomationPanel({ onCreated }: { onCreated?: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const { data } = useQuery<Overview>({ queryKey: ['automation-ai'], queryFn: async () => (await api.get('/automation/ai/overview')).data, refetchInterval: 30000 });
  const create = useMutation({
    mutationFn: async () => (await api.post('/automation/ai/create', { description: text })).data,
    onSuccess: (d) => {
      toast.success(d.summary);
      setText('');
      qc.invalidateQueries({ queryKey: ['automation-ai'] });
      qc.invalidateQueries({ queryKey: ['workflows'] });
      onCreated?.();
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Could not build that automation — try describing the trigger and what should happen.'),
  });
  const run = useMutation({
    mutationFn: async (job: string) => (await api.post('/automation/ai/run', { job })).data,
    onSuccess: (d) => {
      toast.success(`Started: ${d.task.title}`);
      setTimeout(() => qc.invalidateQueries({ queryKey: ['automation-ai'] }), 30000);
    },
  });
  const decide = useMutation({
    mutationFn: async ({ id, ok }: { id: string; ok: boolean }) => (await api.post(`/ai-company/approvals/${id}/${ok ? 'approve' : 'reject'}`)).data,
    onSuccess: (d) => {
      toast.success(d.result);
      qc.invalidateQueries({ queryKey: ['automation-ai'] });
      qc.invalidateQueries({ queryKey: ['workflows'] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Could not do that'),
  });
  const s = data?.stats;

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2 text-slate-100">
          <Bot size={18} className="text-accent-hover" />
          <div>
            <div className="font-medium">AI Automation Engineer</div>
            <div className="text-xs text-slate-500">Say what should happen — in Tamil or English — and it builds the automation and switches it on.</div>
          </div>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          placeholder="e.g. When an invoice is paid, thank the client on WhatsApp and create an onboarding task"
          className="min-h-[80px] w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => create.mutate()} disabled={create.isPending || text.trim().length < 5}>
            {create.isPending ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {create.isPending ? 'Building…' : 'Build & switch on'}
          </Button>
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => setText(e)} className="rounded-md bg-surface-raised px-2 py-1 text-xs text-slate-400 hover:text-slate-200">
              {e.slice(0, 48)}…
            </button>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">Health (7 days)</h2>
            <button onClick={() => run.mutate('check')} className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200">
              <Play size={12} /> Check now
            </button>
          </div>
          {s && (
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-lg bg-surface-raised p-2">
                <div className="text-xs text-slate-500">Automations on</div>
                <div className="text-slate-100">
                  {s.active} / {s.total}
                </div>
              </div>
              <div className="rounded-lg bg-surface-raised p-2">
                <div className="text-xs text-slate-500">Runs OK</div>
                <div className="text-emerald-300">{s.ok}</div>
              </div>
              <div className="rounded-lg bg-surface-raised p-2">
                <div className="text-xs text-slate-500">Failed</div>
                <div className={s.failed ? 'text-red-300' : 'text-slate-100'}>{s.failed}</div>
              </div>
              <div className="rounded-lg bg-surface-raised p-2">
                <div className="text-xs text-slate-500">Waiting / running</div>
                <div className="text-slate-100">
                  {s.waiting} / {s.running}
                </div>
              </div>
            </div>
          )}
          {data?.lastCheck && <p className="text-xs text-slate-500">Last check: {data.lastCheck.summary}</p>}
        </Card>

        <Card className="space-y-2 p-4 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-200">What went wrong (in plain words)</h2>
          {data?.lastCheck?.output?.explained?.length ? (
            data.lastCheck.output.explained.map((e) => (
              <div key={e.automation + e.explanation} className="rounded-lg bg-surface-raised p-2 text-sm">
                <span className="text-slate-100">{e.automation}:</span> <span className="text-slate-300">{e.explanation}</span>
              </div>
            ))
          ) : data?.failing.length ? (
            data.failing.map((f) => (
              <div key={f.name} className="rounded-lg bg-surface-raised p-2 text-sm text-slate-300">
                {f.name} — {f.failures} failure(s){f.last_error ? `: ${f.last_error}` : ''}
              </div>
            ))
          ) : (
            <p className="text-sm text-slate-500">No failures. 🎉</p>
          )}
          {!!data?.lastCheck?.output?.paused?.length && <p className="text-xs text-amber-300">Paused because they kept failing: {data.lastCheck.output.paused.join(', ')}</p>}
        </Card>
      </div>

      <Card className="space-y-2 p-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-200">
            <Lightbulb size={14} className="text-amber-300" /> Suggested automations
          </h2>
          <button onClick={() => run.mutate('suggest')} className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200">
            <Sparkles size={12} /> Suggest now
          </button>
        </div>
        {data?.suggestions.length ? (
          data.suggestions.map((sug) => (
            <div key={sug.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-raised p-2.5">
              <span className="text-sm text-slate-200">{sug.summary}</span>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => decide.mutate({ id: sug.id, ok: false })} disabled={decide.isPending}>
                  <X size={14} /> No
                </Button>
                <Button onClick={() => decide.mutate({ id: sug.id, ok: true })} disabled={decide.isPending}>
                  <Check size={14} /> Switch on
                </Button>
              </div>
            </div>
          ))
        ) : (
          <p className="text-sm text-slate-500">No suggestions waiting — the AI proposes new ones every Monday based on what happens in your business.</p>
        )}
      </Card>
    </div>
  );
}
