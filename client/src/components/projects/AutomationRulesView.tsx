import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Zap, History } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

type TriggerType = 'task_created' | 'status_changed' | 'priority_changed';
type ActionType = 'notify_assignee' | 'set_priority' | 'set_status' | 'add_checklist_item';

interface Rule {
  id: string;
  name: string;
  is_active: boolean;
  trigger_type: TriggerType;
  trigger_value: string | null;
  action_type: ActionType;
  action_value: string | null;
}

interface Run {
  id: string;
  rule_name: string;
  task_title: string | null;
  result: string;
  ran_at: string;
}

const TRIGGER_LABELS: Record<TriggerType, string> = {
  task_created: 'Task is created',
  status_changed: 'Status changes to',
  priority_changed: 'Priority changes to',
};
const ACTION_LABELS: Record<ActionType, string> = {
  notify_assignee: 'Notify assignee',
  set_priority: 'Set priority to',
  set_status: 'Set status to',
  add_checklist_item: 'Add checklist item',
};
const STATUS_VALUES = ['todo', 'in_progress', 'review', 'done'];
const PRIORITY_VALUES = ['low', 'medium', 'high', 'urgent'];

function describeRule(r: Rule) {
  const trigger = `${TRIGGER_LABELS[r.trigger_type]}${r.trigger_value ? ` "${r.trigger_value}"` : ''}`;
  const action = `${ACTION_LABELS[r.action_type]}${r.action_value ? ` "${r.action_value}"` : ''}`;
  return `When ${trigger} → ${action}`;
}

interface AutomationRulesViewProps {
  projectId: string;
}

export function AutomationRulesView({ projectId }: AutomationRulesViewProps) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [triggerType, setTriggerType] = useState<TriggerType>('status_changed');
  const [triggerValue, setTriggerValue] = useState('done');
  const [actionType, setActionType] = useState<ActionType>('notify_assignee');
  const [actionValue, setActionValue] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data: rulesData, isLoading } = useQuery<{ rules: Rule[] }>({
    queryKey: ['automation-rules', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/automation-rules`)).data,
  });

  const { data: runsData } = useQuery<{ runs: Run[] }>({
    queryKey: ['automation-runs', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/automation-runs`)).data,
    refetchInterval: 10000,
  });

  const createRule = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/projects/${projectId}/automation-rules`, {
          name,
          triggerType,
          triggerValue: triggerType === 'task_created' ? undefined : triggerValue,
          actionType,
          actionValue: actionValue || undefined,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automation-rules', projectId] });
      setName('');
      setActionValue('');
      setShowForm(false);
    },
  });

  const toggleRule = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) =>
      (await api.patch(`/projects/automation-rules/${id}`, { isActive })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['automation-rules', projectId] }),
  });

  const deleteRule = useMutation({
    mutationFn: async (id: string) => api.delete(`/projects/automation-rules/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['automation-rules', projectId] }),
  });

  const bulkDeleteRules = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/projects/automation-rules/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automation-rules', projectId] });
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
    if (!name.trim()) return;
    createRule.mutate();
  }

  const needsValueDropdown = actionType === 'set_priority' || actionType === 'set_status';
  const valueOptions = actionType === 'set_priority' ? PRIORITY_VALUES : STATUS_VALUES;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          Trigger → action rules. Applies to this project's tasks (and any global rules).
        </p>
        <Button onClick={() => setShowForm((v) => !v)}>
          <Plus size={16} /> New Rule
        </Button>
      </div>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit} className="space-y-3">
            <Input placeholder="Rule name" value={name} onChange={(e) => setName(e.target.value)} required />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">When</label>
                <select
                  value={triggerType}
                  onChange={(e) => {
                    const tt = e.target.value as TriggerType;
                    setTriggerType(tt);
                    setTriggerValue(tt === 'priority_changed' ? 'urgent' : 'done');
                  }}
                  className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
                >
                  {(Object.keys(TRIGGER_LABELS) as TriggerType[]).map((t) => (
                    <option key={t} value={t}>
                      {TRIGGER_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              {triggerType !== 'task_created' && (
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Value</label>
                  <select
                    value={triggerValue}
                    onChange={(e) => setTriggerValue(e.target.value)}
                    className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
                  >
                    {(triggerType === 'priority_changed' ? PRIORITY_VALUES : STATUS_VALUES).map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">Then</label>
                <select
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value as ActionType)}
                  className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
                >
                  {(Object.keys(ACTION_LABELS) as ActionType[]).map((a) => (
                    <option key={a} value={a}>
                      {ACTION_LABELS[a]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">
                  {actionType === 'notify_assignee' ? 'Message (optional)' : 'Value'}
                </label>
                {needsValueDropdown ? (
                  <select
                    value={actionValue}
                    onChange={(e) => setActionValue(e.target.value)}
                    className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">Select…</option>
                    {valueOptions.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    placeholder={actionType === 'add_checklist_item' ? 'Checklist item text' : 'Message'}
                    value={actionValue}
                    onChange={(e) => setActionValue(e.target.value)}
                  />
                )}
              </div>
            </div>

            <Button type="submit" disabled={createRule.isPending}>
              {createRule.isPending ? 'Saving…' : 'Save Rule'}
            </Button>
          </form>
        </Card>
      )}

      <div>
        <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-slate-500">
          <Zap size={12} /> Rules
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
          {!isLoading && rulesData?.rules.length === 0 && (
            <p className="text-sm text-slate-500">No automation rules yet.</p>
          )}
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
                  <p className="text-sm text-slate-200">{r.name}</p>
                  <p className="text-xs text-slate-500">{describeRule(r)}</p>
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
                    if (await confirmAction({ title: 'Delete automation rule?', message: `"${r.name}" will move to Trash and can be restored within 30 days, after which it's permanently deleted.` })) {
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
          <History size={12} /> Recent Activity
        </p>
        <Card className="p-0">
          {runsData?.runs.length === 0 && <p className="px-4 py-4 text-sm text-slate-500">No automation runs yet.</p>}
          {runsData?.runs.map((run) => (
            <div key={run.id} className="border-b border-surface-border px-4 py-2.5 last:border-0">
              <p className="text-xs text-slate-300">
                <span className="text-accent-hover">{run.rule_name}</span> on {run.task_title || 'a task'} — {run.result}
              </p>
              <p className="text-[10px] text-slate-600">{new Date(run.ran_at).toLocaleString('en-IN')}</p>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
