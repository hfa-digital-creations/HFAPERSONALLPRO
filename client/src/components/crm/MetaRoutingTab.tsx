import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Shuffle, History } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

type MatchType = 'all' | 'campaign' | 'city' | 'state';
type AssignmentMethod = 'fixed_user' | 'round_robin' | 'workload';

interface RoutingRule {
  id: string;
  name: string;
  is_active: boolean;
  priority: number;
  match_type: MatchType;
  match_value: string | null;
  assignment_method: AssignmentMethod;
  user_pool: string[];
}

interface RoutingLogRow {
  id: string;
  event_type: 'assigned' | 'unassigned' | 'duplicate';
  rule_name: string | null;
  assigned_user_name: string | null;
  duplicate_match_field: string | null;
  reason: string | null;
  lead_name: string | null;
  lead_email: string | null;
  created_at: string;
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  is_active: boolean;
}

const MATCH_LABELS: Record<MatchType, string> = {
  all: 'Any lead',
  campaign: 'Campaign ID is',
  city: 'City is',
  state: 'State is',
};
const METHOD_LABELS: Record<AssignmentMethod, string> = {
  fixed_user: 'Assign to a fixed user',
  round_robin: 'Round-robin among',
  workload: 'Least-loaded among',
};

function describeRoutingRule(r: RoutingRule, userNameById: Map<string, string>) {
  const when = r.match_type === 'all' ? 'Any lead' : `${MATCH_LABELS[r.match_type]} "${r.match_value}"`;
  const poolNames = r.user_pool.map((id) => userNameById.get(id) || id.slice(0, 8)).join(', ');
  const then =
    r.assignment_method === 'fixed_user'
      ? `assign to ${poolNames || 'no one'}`
      : `${r.assignment_method === 'round_robin' ? 'round-robin' : 'least-loaded'} among ${poolNames || 'no one'}`;
  return `When ${when} → ${then}`;
}

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function MetaRoutingTab() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [priority, setPriority] = useState(100);
  const [matchType, setMatchType] = useState<MatchType>('all');
  const [matchValue, setMatchValue] = useState('');
  const [assignmentMethod, setAssignmentMethod] = useState<AssignmentMethod>('round_robin');
  const [userPool, setUserPool] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data: rulesData, isLoading } = useQuery<{ rules: RoutingRule[] }>({
    queryKey: ['meta-routing-rules'],
    queryFn: async () => (await api.get('/crm/meta/routing/rules')).data,
  });

  const { data: logData } = useQuery<{ log: RoutingLogRow[] }>({
    queryKey: ['meta-routing-log'],
    queryFn: async () => (await api.get('/crm/meta/routing/log')).data,
    refetchInterval: 15000,
  });

  const { data: usersData } = useQuery<{ users: UserRow[] }>({
    queryKey: ['users'],
    queryFn: async () => (await api.get('/auth/users')).data,
  });
  const activeUsers = (usersData?.users || []).filter((u) => u.is_active);
  const userNameById = new Map(activeUsers.map((u) => [u.id, u.name]));

  const createRule = useMutation({
    mutationFn: async () =>
      (
        await api.post('/crm/meta/routing/rules', {
          name,
          priority,
          matchType,
          matchValue: matchType === 'all' ? undefined : matchValue,
          assignmentMethod,
          userPool,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meta-routing-rules'] });
      setName('');
      setMatchValue('');
      setUserPool([]);
      setShowForm(false);
    },
  });

  const toggleRule = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) =>
      (await api.patch(`/crm/meta/routing/rules/${id}/active`, { isActive })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['meta-routing-rules'] }),
  });

  const deleteRule = useMutation({
    mutationFn: async (id: string) => api.delete(`/crm/meta/routing/rules/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['meta-routing-rules'] }),
  });

  const bulkDeleteRules = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/crm/meta/routing/rules/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meta-routing-rules'] });
      setSelectedIds(new Set());
    },
  });

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} rule${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteRules.mutate(ids);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || userPool.length === 0) return;
    createRule.mutate();
  }

  function toggleUserInPool(userId: string) {
    if (assignmentMethod === 'fixed_user') {
      setUserPool([userId]);
      return;
    }
    setUserPool((prev) => (prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]));
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          Auto-assign new Meta leads to a salesperson. Rules run in priority order (lowest first) against each new,
          non-duplicate lead.
        </p>
        <Button onClick={() => setShowForm((v) => !v)}>
          <Plus size={16} /> New Rule
        </Button>
      </div>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Input placeholder="Rule name" value={name} onChange={(e) => setName(e.target.value)} required className="sm:col-span-2" />
              <div>
                <label className="mb-1 block text-xs text-slate-500">Priority (lower runs first)</label>
                <Input type="number" value={priority} onChange={(e) => setPriority(Number(e.target.value) || 100)} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">When</label>
                <select
                  value={matchType}
                  onChange={(e) => setMatchType(e.target.value as MatchType)}
                  className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
                >
                  {(Object.keys(MATCH_LABELS) as MatchType[]).map((t) => (
                    <option key={t} value={t}>
                      {MATCH_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              {matchType !== 'all' && (
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Value</label>
                  <Input
                    placeholder={matchType === 'campaign' ? 'Meta campaign ID' : matchType}
                    value={matchValue}
                    onChange={(e) => setMatchValue(e.target.value)}
                  />
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-500">Then</label>
              <select
                value={assignmentMethod}
                onChange={(e) => {
                  const method = e.target.value as AssignmentMethod;
                  setAssignmentMethod(method);
                  if (method === 'fixed_user' && userPool.length > 1) setUserPool([userPool[0]]);
                }}
                className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 sm:w-64"
              >
                {(Object.keys(METHOD_LABELS) as AssignmentMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-500">
                {assignmentMethod === 'fixed_user' ? 'Assign to' : 'Eligible users (pool)'}
              </label>
              {activeUsers.length === 0 ? (
                <p className="text-xs text-slate-500">No active users found.</p>
              ) : (
                <div className="flex flex-wrap gap-3 rounded-lg border border-surface-border bg-surface-raised p-3">
                  {activeUsers.map((u) => (
                    <label key={u.id} className="flex items-center gap-1.5 text-xs text-slate-400">
                      <input
                        type={assignmentMethod === 'fixed_user' ? 'radio' : 'checkbox'}
                        name="user-pool"
                        checked={userPool.includes(u.id)}
                        onChange={() => toggleUserInPool(u.id)}
                        className="rounded"
                      />
                      {u.name}
                    </label>
                  ))}
                </div>
              )}
            </div>

            <Button type="submit" disabled={createRule.isPending || userPool.length === 0}>
              {createRule.isPending ? 'Saving…' : 'Save Rule'}
            </Button>
          </form>
        </Card>
      )}

      <div>
        <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-slate-500">
          <Shuffle size={12} /> Rules
        </p>

        {selectedIds.size > 0 && (
          <div className="mb-2 flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
            <p className="text-sm text-slate-200">
              {selectedIds.size} rule{selectedIds.size === 1 ? '' : 's'} selected
            </p>
            <div className="flex items-center gap-2">
              <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
                Clear
              </button>
              <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteRules.isPending}>
                <Trash2 size={14} /> {bulkDeleteRules.isPending ? 'Deleting…' : 'Delete Selected'}
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          {isLoading && <p className="text-sm text-slate-500">Loading…</p>}
          {!isLoading && rulesData?.rules.length === 0 && <p className="text-sm text-slate-500">No routing rules yet — new leads stay unassigned.</p>}
          {rulesData?.rules.map((r) => (
            <Card key={r.id} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={selectedIds.has(r.id)}
                  onChange={() => toggleSelected(r.id)}
                  className="cursor-pointer accent-accent"
                  aria-label={`Select ${r.name}`}
                />
                <div>
                  <p className="text-sm text-slate-200">
                    {r.name} <span className="text-xs text-slate-600">(priority {r.priority})</span>
                  </p>
                  <p className="text-xs text-slate-500">{describeRoutingRule(r, userNameById)}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs text-slate-400">
                  <input
                    type="checkbox"
                    checked={r.is_active}
                    onChange={(e) => toggleRule.mutate({ id: r.id, isActive: e.target.checked })}
                    className="rounded"
                  />
                  Active
                </label>
                <button
                  onClick={async () => {
                    if (await confirmAction({ title: 'Delete routing rule?', message: `"${r.name}" will move to Trash and can be restored within 30 days, after which it's permanently deleted.` })) {
                      deleteRule.mutate(r.id);
                    }
                  }}
                  className="text-slate-500 hover:text-red-400"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-slate-500">
          <History size={12} /> Recent Assignments &amp; Duplicates
        </p>
        <Card className="p-0">
          {logData?.log.length === 0 ? (
            <p className="px-4 py-4 text-sm text-slate-500">No routing activity yet.</p>
          ) : (
            <div className="scrollbar-thin max-h-[400px] overflow-y-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-surface-border text-xs uppercase text-slate-500">
                    <th className="px-4 py-2">Lead</th>
                    <th className="px-4 py-2">Event</th>
                    <th className="px-4 py-2">Rule</th>
                    <th className="px-4 py-2">Assigned / Match</th>
                    <th className="px-4 py-2">Reason</th>
                    <th className="px-4 py-2">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {logData?.log.map((row) => (
                    <tr key={row.id} className="border-b border-surface-border/50">
                      <td className="px-4 py-2 text-slate-300">{row.lead_name || row.lead_email || '—'}</td>
                      <td className="px-4 py-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] uppercase ${
                            row.event_type === 'assigned'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : row.event_type === 'duplicate'
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-slate-700 text-slate-400'
                          }`}
                        >
                          {row.event_type}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-slate-400">{row.rule_name || '—'}</td>
                      <td className="px-4 py-2 text-slate-400">{row.assigned_user_name || row.duplicate_match_field || '—'}</td>
                      <td className="px-4 py-2 text-slate-500">{row.reason || '—'}</td>
                      <td className="px-4 py-2 text-slate-500">{timeAgo(row.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
