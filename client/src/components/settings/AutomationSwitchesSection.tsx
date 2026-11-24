import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Power, Search } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { Card } from '@/components/ui/Card';

interface Automation {
  key: string;
  group: string;
  name: string;
  description: string;
  enabled: boolean;
}

function Toggle({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={clsx('relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50', on ? 'bg-emerald-500' : 'bg-slate-600')}
    >
      <span className={clsx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', on ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

/** Settings → Automations: switch every automatic behaviour on or off. */
export function AutomationSwitchesSection() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState('');
  const { data, isLoading, error } = useQuery<{ automations: Automation[]; aiCompanyEnabled: boolean }>({
    queryKey: ['automation-switches'],
    queryFn: async () => (await api.get('/ai-company/automations')).data,
  });
  const flip = useMutation({
    mutationFn: async ({ key, enabled }: { key: string; enabled: boolean }) => (await api.put('/ai-company/automations', { key, enabled })).data,
    onMutate: async ({ key, enabled }) => {
      qc.setQueryData<{ automations: Automation[]; aiCompanyEnabled: boolean }>(['automation-switches'], (old) =>
        old ? { ...old, automations: old.automations.map((a) => (a.key === key ? { ...a, enabled } : a)) } : old
      );
    },
    onSuccess: (r) => toast.success(r.enabled ? 'Switched on' : 'Switched off'),
    onError: (e: any) => {
      toast.error(e?.response?.data?.error || 'Could not change it');
      qc.invalidateQueries({ queryKey: ['automation-switches'] });
    },
  });

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = (data?.automations ?? []).filter((a) => !q || `${a.group} ${a.name} ${a.description}`.toLowerCase().includes(q));
    const map = new Map<string, Automation[]>();
    for (const a of list) map.set(a.group, [...(map.get(a.group) || []), a]);
    return [...map.entries()];
  }, [data, filter]);
  const offCount = data?.automations.filter((a) => !a.enabled).length ?? 0;

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Power size={15} className="text-accent-hover" /> Automations
          </h2>
          <p className="text-xs text-slate-500">
            Every automatic action in HFA OS, each with its own switch. {offCount ? `${offCount} switched off.` : 'All on.'}
            {data && !data.aiCompanyEnabled && <span className="text-amber-300"> The AI Company master switch is OFF, so all AI Company jobs are paused.</span>}{' '}
            Individual workflows also have their own switch in <Link to="/automation?tab=workflows" className="text-accent-hover underline">Automation</Link>.
          </p>
        </div>
        <label className="flex items-center gap-2 rounded-lg border border-surface-border bg-surface-raised px-2.5 py-1.5 text-sm">
          <Search size={14} className="text-slate-500" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find an automation" className="w-44 bg-transparent text-slate-200 outline-none" />
        </label>
      </div>
      {isLoading ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : error ? (
        <p className="text-sm text-slate-400">Pick an organization first (View as Organization).</p>
      ) : (
        <div className="space-y-4">
          {groups.map(([group, items]) => (
            <div key={group}>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">{group}</div>
              <div className="divide-y divide-surface-border rounded-lg border border-surface-border">
                {items.map((a) => (
                  <div key={a.key} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className={clsx('text-sm capitalize', a.enabled ? 'text-slate-100' : 'text-slate-500')}>{a.name}</div>
                      <div className="truncate text-xs text-slate-500">{a.description}</div>
                    </div>
                    <Toggle on={a.enabled} onChange={(enabled) => flip.mutate({ key: a.key, enabled })} />
                  </div>
                ))}
              </div>
            </div>
          ))}
          <p className="text-[11px] text-slate-500">
            Always on (safety): WhatsApp reconnect watchdog, Trash clean-up after 30 days, trial expiry. Sales-call links are never sent without your approval, whatever is switched on.
          </p>
        </div>
      )}
    </Card>
  );
}
