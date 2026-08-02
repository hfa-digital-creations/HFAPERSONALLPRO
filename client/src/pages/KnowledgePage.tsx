import { type FormEvent, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Search, FileText, Receipt, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

interface KnowledgeResult {
  id: string;
  title: string;
  kind: 'proposal' | 'invoice' | 'note' | 'other';
  content: string;
  similarity: number;
  created_at: string;
}

const KIND_ICON = {
  proposal: FileText,
  invoice: Receipt,
  note: FileText,
  other: FileText,
};

export function KnowledgePage() {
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
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Knowledge Base</h1>
        <p className="text-sm text-slate-500">
          Every proposal and invoice ever generated, searchable in one place.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search proposals, invoices, clients…"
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
              const Icon = KIND_ICON[r.kind];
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
          Search across everything HFA Digital Creations has ever generated.
        </Card>
      )}
    </div>
  );
}
