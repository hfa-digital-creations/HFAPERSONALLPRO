import { type FormEvent, useState } from 'react';
import { useUrlTab } from '@/lib/useUrlTab';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, FileText, Receipt, Trash2, BookOpen, Plus, Pencil } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { toast } from '@/store/toast.store';
import { useAuthStore } from '@/store/auth.store';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

interface KnowledgeResult {
  id: string;
  title: string;
  kind: 'proposal' | 'invoice' | 'note' | 'other' | 'manual';
  content: string;
  similarity: number;
  created_at: string;
}

interface KnowledgeEntry {
  id: string;
  title: string;
  kind: 'proposal' | 'invoice' | 'note' | 'other' | 'manual';
  category: string | null;
  content: string;
  created_at: string;
  updated_at: string;
}

const KIND_ICON = {
  proposal: FileText,
  invoice: Receipt,
  note: FileText,
  other: FileText,
  manual: BookOpen,
};

const CATEGORIES = [
  { value: 'business_info', label: 'Business Info' },
  { value: 'services', label: 'Services' },
  { value: 'products', label: 'Products' },
  { value: 'pricing', label: 'Pricing' },
  { value: 'policies', label: 'Policies' },
  { value: 'faq', label: 'FAQ' },
  { value: 'target_customers', label: 'Target Customers' },
  { value: 'processes', label: 'Business Processes' },
  { value: 'contact_info', label: 'Contact Info' },
  { value: 'brand', label: 'Brand' },
  { value: 'other', label: 'Other' },
];

function EntryForm({
  initial,
  onSubmit,
  onCancel,
  isPending,
}: {
  initial?: { title: string; category: string; content: string };
  onSubmit: (data: { title: string; category: string; content: string }) => void;
  onCancel?: () => void;
  isPending: boolean;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'business_info');
  const [content, setContent] = useState(initial?.content ?? '');

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    onSubmit({ title: title.trim(), category, content: content.trim() });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (e.g. Refund Policy)" />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
        >
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
      </div>
      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="What should the AI know? Write it the way you'd explain it to a new hire."
        rows={4}
        className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent"
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={isPending || !title.trim() || !content.trim()}>
          {isPending ? 'Saving…' : 'Save'}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function ManageTab() {
  const queryClient = useQueryClient();
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{ entries: KnowledgeEntry[] }>({
    queryKey: ['knowledge-entries'],
    queryFn: async () => (await api.get('/knowledge')).data,
  });

  const createEntry = useMutation({
    mutationFn: async (body: { title: string; category: string; content: string }) => (await api.post('/knowledge', body)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['knowledge-entries'] });
      setShowAddForm(false);
      toast.success('Knowledge entry added — the AI can use it right away.');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error ?? 'Failed to add entry'),
  });

  const updateEntry = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: { title: string; category: string; content: string } }) =>
      (await api.patch(`/knowledge/${id}`, body)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['knowledge-entries'] });
      setEditingId(null);
      toast.success('Knowledge entry updated and re-indexed.');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error ?? 'Failed to update entry'),
  });

  const deleteEntry = useMutation({
    mutationFn: async (id: string) => api.delete(`/knowledge/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['knowledge-entries'] });
      toast.success('Removed from the knowledge base.');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error ?? 'Failed to remove entry'),
  });

  async function handleDelete(entry: KnowledgeEntry) {
    if (
      await confirmAction({
        title: 'Remove from knowledge base?',
        message: `"${entry.title}" will no longer be searchable, including by the AI.`,
        confirmLabel: 'Remove',
      })
    ) {
      deleteEntry.mutate(entry.id);
    }
  }

  const entries = data?.entries ?? [];

  return (
    <div className="space-y-4">
      {!showAddForm ? (
        <Button onClick={() => setShowAddForm(true)}>
          <Plus size={14} /> Add Business Knowledge
        </Button>
      ) : (
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">New Knowledge Entry</h2>
          <EntryForm
            onSubmit={(body) => createEntry.mutate(body)}
            onCancel={() => setShowAddForm(false)}
            isPending={createEntry.isPending}
          />
        </Card>
      )}

      {isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {!isLoading && entries.length === 0 && (
        <Card className="text-sm text-slate-500">
          Nothing here yet. Add FAQs, policies, pricing details, or anything else your AI should know about this
          organization.
        </Card>
      )}

      {entries.map((entry) => {
        const Icon = KIND_ICON[entry.kind] ?? FileText;
        const isEditing = editingId === entry.id;
        return (
          <Card key={entry.id}>
            {isEditing ? (
              <EntryForm
                initial={{ title: entry.title, category: entry.category ?? 'other', content: entry.content }}
                onSubmit={(body) => updateEntry.mutate({ id: entry.id, body })}
                onCancel={() => setEditingId(null)}
                isPending={updateEntry.isPending}
              />
            ) : (
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-accent/15 p-2 text-accent-hover">
                  <Icon size={16} />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-200">{entry.title}</p>
                    <div className="flex items-center gap-2">
                      {entry.category && (
                        <span className="rounded-full bg-surface-raised px-2 py-0.5 text-xs text-slate-400">
                          {CATEGORIES.find((c) => c.value === entry.category)?.label ?? entry.category}
                        </span>
                      )}
                      <span className="text-xs uppercase text-slate-500">{entry.kind}</span>
                      {entry.kind === 'manual' && (
                        <button onClick={() => setEditingId(entry.id)} className="text-slate-500 hover:text-accent-hover">
                          <Pencil size={13} />
                        </button>
                      )}
                      <button onClick={() => handleDelete(entry)} className="text-slate-500 hover:text-red-400">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{entry.content}</p>
                </div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function SearchTab() {
  const [q, setQ] = useState('');
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const search = useMutation({
    mutationFn: async (query: string) => (await api.get('/knowledge/search', { params: { q: query } })).data as {
      results: KnowledgeResult[];
    },
  });

  const deleteDoc = useMutation({
    mutationFn: async (id: string) => api.delete(`/knowledge/${id}`),
    onSuccess: (_data, id) => setDeletedIds((prev) => new Set(prev).add(id)),
  });

  async function handleDeleteDoc(result: KnowledgeResult) {
    if (
      await confirmAction({
        title: 'Remove from knowledge base?',
        message: `"${result.title}" will no longer be searchable here. Its source ${result.kind === 'proposal' || result.kind === 'invoice' ? result.kind : 'record'} is not affected.`,
        confirmLabel: 'Remove',
      })
    ) {
      deleteDoc.mutate(result.id);
    }
  }

  const bulkDeleteDocs = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/knowledge/${id}`))),
    onSuccess: (_data, ids) => {
      setDeletedIds((prev) => new Set([...prev, ...ids]));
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
        title: `Remove ${ids.length} item${ids.length === 1 ? '' : 's'} from the knowledge base?`,
        message: `They'll no longer be searchable here. Their source records aren't affected.`,
        confirmLabel: 'Remove',
      })
    ) {
      bulkDeleteDocs.mutate(ids);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setDeletedIds(new Set());
    setSelectedIds(new Set());
    search.mutate(q);
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search proposals, invoices, business knowledge…"
            className="pl-9"
          />
        </div>
        <Button type="submit" disabled={search.isPending || !q.trim()}>
          {search.isPending ? 'Searching…' : 'Search'}
        </Button>
      </form>

      {search.isSuccess && (
        <div className="space-y-3">
          {search.data.results.length === 0 && (
            <Card className="text-sm text-slate-500">No results. Try a different search term.</Card>
          )}

          {selectedIds.size > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
              <p className="text-sm text-slate-200">
                {selectedIds.size} item{selectedIds.size === 1 ? '' : 's'} selected
              </p>
              <div className="flex items-center gap-2">
                <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
                  Clear
                </button>
                <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteDocs.isPending}>
                  <Trash2 size={14} /> {bulkDeleteDocs.isPending ? 'Removing…' : 'Remove Selected'}
                </Button>
              </div>
            </div>
          )}

          {search.data.results
            .filter((r) => !deletedIds.has(r.id))
            .map((r) => {
              const Icon = KIND_ICON[r.kind] ?? FileText;
              return (
                <Card key={r.id}>
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(r.id)}
                      onChange={() => toggleSelected(r.id)}
                      className="mt-1 cursor-pointer accent-accent"
                      aria-label={`Select ${r.title}`}
                    />
                    <div className="rounded-lg bg-accent/15 p-2 text-accent-hover">
                      <Icon size={16} />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-slate-200">{r.title}</p>
                        <div className="flex items-center gap-2">
                          <span className="text-xs uppercase text-slate-500">{r.kind}</span>
                          <button
                            onClick={() => handleDeleteDoc(r)}
                            disabled={deleteDoc.isPending && deleteDoc.variables === r.id}
                            className="text-slate-500 hover:text-red-400 disabled:opacity-50"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{r.content}</p>
                      <p className="mt-2 text-xs text-slate-600">
                        {new Date(r.created_at).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                  </div>
                </Card>
              );
            })}
        </div>
      )}

      {!search.isSuccess && (
        <Card className="flex flex-col items-center justify-center gap-2 py-16 text-center text-sm text-slate-500">
          <Search size={24} className="text-slate-600" />
          Search across everything this organization's AI knows.
        </Card>
      )}
    </div>
  );
}

export function KnowledgePage() {
  const user = useAuthStore((s) => s.user);
  const canManage = user?.role === 'admin' || user?.role === 'super_admin' || user?.role === 'owner';
  const [tab, setTab] = useUrlTab<'search' | 'manage'>(['search', 'manage'], 'search');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Knowledge Base</h1>
        <p className="text-sm text-slate-500">
          Everything generated for this organization, plus the business knowledge that powers its AI's answers.
        </p>
      </div>

      {canManage && (
        <div className="flex gap-2 border-b border-surface-border">
          {(['search', 'manage'] as const).map((key) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-4 py-2 text-sm capitalize ${
                tab === key ? 'border-b-2 border-accent text-slate-100' : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {key === 'manage' ? 'Manage Business Knowledge' : 'Search'}
            </button>
          ))}
        </div>
      )}

      {tab === 'search' || !canManage ? <SearchTab /> : <ManageTab />}
    </div>
  );
}
