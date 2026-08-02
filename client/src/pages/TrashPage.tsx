import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface TrashItem {
  entityType: string;
  id: string;
  label: string;
  deletedAt: string;
}

// Matches trash.service.js's REGISTRY keys — a human label per entity type
// for the filter dropdown and each row's type badge. Kept in sync
// manually (small, stable list) rather than fetched, since the type set
// itself basically never changes.
const ENTITY_LABELS: Record<string, string> = {
  client: 'Client',
  deal: 'Deal',
  project: 'Project',
  task: 'Task',
  invoice: 'Invoice',
  proposal: 'Proposal',
  expense: 'Expense',
  document: 'Knowledge Doc',
  employee: 'Employee',
  leave: 'Leave Request',
  payroll_run: 'Payroll Run',
  employee_goal: 'Employee Goal',
  holiday: 'Holiday',
  employee_document: 'Employee Document',
  support_ticket: 'Support Ticket',
  content_item: 'Marketing Content',
  research_report: 'Research Report',
  epic: 'Epic',
  sprint: 'Sprint',
  automation_rule: 'Automation Rule',
  project_doc: 'Project Doc',
  time_entry: 'Time Entry',
  meta_routing_rule: 'Meta Routing Rule',
};

const TRASH_RETENTION_DAYS = 30;

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

// Purely informational — the real cutoff lives server-side in
// trash.service.js#purgeExpiredTrash, which runs off the same
// TRASH_RETENTION_DAYS value. Floors to 0 rather than going negative in
// the rare window between "past 30 days" and the next daily purge run.
function daysUntilPurge(iso: string) {
  const deletedAt = new Date(iso).getTime();
  const purgeAt = deletedAt + TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const daysLeft = Math.ceil((purgeAt - Date.now()) / (24 * 60 * 60 * 1000));
  return Math.max(daysLeft, 0);
}

export function TrashPage() {
  const queryClient = useQueryClient();
  const [typeFilter, setTypeFilter] = useState('all');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const { data, isLoading } = useQuery<{ items: TrashItem[] }>({
    queryKey: ['trash'],
    queryFn: async () => (await api.get('/trash')).data,
  });

  const items = data?.items ?? [];
  const filtered = useMemo(
    () => (typeFilter === 'all' ? items : items.filter((i) => i.entityType === typeFilter)),
    [items, typeFilter]
  );
  const presentTypes = useMemo(() => [...new Set(items.map((i) => i.entityType))], [items]);

  function keyOf(item: TrashItem) {
    return `${item.entityType}:${item.id}`;
  }

  const restore = useMutation({
    mutationFn: async (item: TrashItem) => api.post(`/trash/${item.entityType}/${item.id}/restore`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['trash'] }),
  });

  const permanentDelete = useMutation({
    mutationFn: async (item: TrashItem) => api.delete(`/trash/${item.entityType}/${item.id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['trash'] }),
  });

  const bulkRestore = useMutation({
    mutationFn: async (targets: TrashItem[]) =>
      Promise.all(targets.map((item) => api.post(`/trash/${item.entityType}/${item.id}/restore`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trash'] });
      setSelectedKeys(new Set());
    },
  });

  const bulkPermanentDelete = useMutation({
    mutationFn: async (targets: TrashItem[]) =>
      Promise.all(targets.map((item) => api.delete(`/trash/${item.entityType}/${item.id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trash'] });
      setSelectedKeys(new Set());
    },
  });

  async function handlePermanentDelete(item: TrashItem) {
    if (
      await confirmAction({
        title: 'Permanently delete?',
        message: `"${item.label}" will be gone for good — this can't be undone.`,
      })
    ) {
      permanentDelete.mutate(item);
    }
  }

  async function handleBulkPermanentDelete() {
    const targets = filtered.filter((i) => selectedKeys.has(keyOf(i)));
    if (
      await confirmAction({
        title: `Permanently delete ${targets.length} item${targets.length === 1 ? '' : 's'}?`,
        message: `They'll be gone for good — this can't be undone.`,
      })
    ) {
      bulkPermanentDelete.mutate(targets);
    }
  }

  function toggleSelected(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedKeys((prev) => (prev.size === filtered.length ? new Set() : new Set(filtered.map(keyOf))));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-500">
          Deleted items land here first. Restore them or delete permanently — anything left here is automatically deleted for good after 30 days.
        </p>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
        >
          <option value="all">All types</option>
          {presentTypes.map((t) => (
            <option key={t} value={t}>
              {ENTITY_LABELS[t] || t}
            </option>
          ))}
        </select>
      </div>

      {selectedKeys.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedKeys.size} item{selectedKeys.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedKeys(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button
              variant="outline"
              onClick={() => bulkRestore.mutate(filtered.filter((i) => selectedKeys.has(keyOf(i))))}
              disabled={bulkRestore.isPending}
            >
              <RotateCcw size={14} /> Restore Selected
            </Button>
            <Button variant="danger" onClick={handleBulkPermanentDelete} disabled={bulkPermanentDelete.isPending}>
              <Trash2 size={14} /> Delete Permanently
            </Button>
          </div>
        </div>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && selectedKeys.size === filtered.length}
                  onChange={toggleSelectAll}
                  className="cursor-pointer accent-accent"
                  aria-label="Select all trashed items"
                />
              </th>
              <th className="px-4 py-3">Item</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Deleted</th>
              <th className="px-4 py-3">Auto-deletes</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={6}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && filtered.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={6}>
                  Trash is empty.
                </td>
              </tr>
            )}
            {filtered.map((item) => {
              const key = keyOf(item);
              return (
                <tr key={key} className={`border-b border-surface-border last:border-0 ${selectedKeys.has(key) ? 'bg-accent/5' : ''}`}>
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedKeys.has(key)}
                      onChange={() => toggleSelected(key)}
                      className="cursor-pointer accent-accent"
                      aria-label={`Select ${item.label}`}
                    />
                  </td>
                  <td className="px-4 py-3 text-slate-200">{item.label}</td>
                  <td className="px-4 py-3 text-slate-400">{ENTITY_LABELS[item.entityType] || item.entityType}</td>
                  <td className="px-4 py-3 text-slate-400">{timeAgo(item.deletedAt)}</td>
                  <td className="px-4 py-3 text-slate-400">
                    {(() => {
                      const daysLeft = daysUntilPurge(item.deletedAt);
                      return daysLeft <= 0 ? 'today' : `in ${daysLeft}d`;
                    })()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => restore.mutate(item)}
                        className="flex items-center gap-1 text-xs text-slate-400 hover:text-accent-hover"
                        title="Restore"
                      >
                        <RotateCcw size={14} /> Restore
                      </button>
                      <button
                        onClick={() => handlePermanentDelete(item)}
                        className="flex items-center gap-1 text-xs text-slate-500 hover:text-red-400"
                        title="Delete permanently"
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
