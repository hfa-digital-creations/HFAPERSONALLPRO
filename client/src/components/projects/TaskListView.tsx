import { useMemo, useState } from 'react';
import { ArrowUp, ArrowDown, CheckSquare } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import type { Task } from './taskTypes';

const PRIORITY_STYLES: Record<Task['priority'], string> = {
  low: 'bg-slate-500/15 text-slate-400',
  medium: 'bg-sky-500/15 text-sky-400',
  high: 'bg-amber-500/15 text-amber-400',
  urgent: 'bg-red-500/15 text-red-400',
};
const STATUS_STYLES: Record<Task['status'], string> = {
  todo: 'bg-slate-500/15 text-slate-400',
  in_progress: 'bg-sky-500/15 text-sky-400',
  review: 'bg-amber-500/15 text-amber-400',
  done: 'bg-emerald-500/15 text-emerald-400',
};
const PRIORITY_RANK: Record<Task['priority'], number> = { urgent: 0, high: 1, medium: 2, low: 3 };

type SortKey = 'title' | 'status' | 'priority' | 'due_date';

interface TaskListViewProps {
  tasks: Task[];
  onTaskClick: (id: string) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: (ids: string[]) => void;
}

export function TaskListView({ tasks, onTaskClick, selectedIds, onToggleSelect, onToggleSelectAll }: TaskListViewProps) {
  const [statusFilter, setStatusFilter] = useState<Task['status'] | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<Task['priority'] | 'all'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('due_date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const filtered = useMemo(() => {
    let result = tasks;
    if (statusFilter !== 'all') result = result.filter((t) => t.status === statusFilter);
    if (priorityFilter !== 'all') result = result.filter((t) => t.priority === priorityFilter);

    const sorted = [...result].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'title') cmp = a.title.localeCompare(b.title);
      else if (sortKey === 'status') cmp = a.status.localeCompare(b.status);
      else if (sortKey === 'priority') cmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      else if (sortKey === 'due_date') cmp = (a.due_date || '9999').localeCompare(b.due_date || '9999');
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [tasks, statusFilter, priorityFilter, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  function SortHeader({ label, sortKeyName }: { label: string; sortKeyName: SortKey }) {
    return (
      <button
        onClick={() => toggleSort(sortKeyName)}
        className="flex items-center gap-1 hover:text-slate-300"
      >
        {label}
        {sortKey === sortKeyName && (sortDir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
      </button>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as Task['status'] | 'all')}
          className="rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-xs text-slate-100"
        >
          <option value="all">All statuses</option>
          {(['todo', 'in_progress', 'review', 'done'] as const).map((s) => (
            <option key={s} value={s}>
              {s.replace('_', ' ')}
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as Task['priority'] | 'all')}
          className="rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-xs text-slate-100"
        >
          <option value="all">All priorities</option>
          {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      <Card className="p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && filtered.every((t) => selectedIds.has(t.id))}
                  onChange={() => onToggleSelectAll(filtered.map((t) => t.id))}
                  className="cursor-pointer accent-accent"
                  aria-label="Select all tasks"
                />
              </th>
              <th className="px-4 py-3"><SortHeader label="Title" sortKeyName="title" /></th>
              <th className="px-4 py-3"><SortHeader label="Status" sortKeyName="status" /></th>
              <th className="px-4 py-3"><SortHeader label="Priority" sortKeyName="priority" /></th>
              <th className="px-4 py-3">Assignee</th>
              <th className="px-4 py-3"><SortHeader label="Due Date" sortKeyName="due_date" /></th>
              <th className="px-4 py-3">Subtasks</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={7}>
                  No tasks match these filters.
                </td>
              </tr>
            )}
            {filtered.map((t) => (
              <tr
                key={t.id}
                onClick={() => onTaskClick(t.id)}
                className={`cursor-pointer border-b border-surface-border last:border-0 hover:bg-surface-raised ${selectedIds.has(t.id) ? 'bg-accent/5' : ''}`}
              >
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(t.id)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelect(t.id);
                    }}
                    onChange={() => {}}
                    className="cursor-pointer accent-accent"
                    aria-label={`Select ${t.title}`}
                  />
                </td>
                <td className="px-4 py-3 text-slate-200">{t.title}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-1 text-xs ${STATUS_STYLES[t.status]}`}>
                    {t.status.replace('_', ' ')}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-1 text-xs ${PRIORITY_STYLES[t.priority]}`}>
                    {t.priority}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-400">{t.assignee_name || 'Unassigned'}</td>
                <td className="px-4 py-3 text-slate-400">
                  {t.due_date ? new Date(t.due_date).toLocaleDateString('en-IN') : '—'}
                </td>
                <td className="px-4 py-3 text-slate-500">
                  {t.subtask_count > 0 ? (
                    <span className="flex items-center gap-1">
                      <CheckSquare size={12} /> {t.subtask_done_count}/{t.subtask_count}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
