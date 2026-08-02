import { type FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import { Plus, FileText, Eye, Pencil, History, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface DocSummary {
  id: string;
  parent_doc_id: string | null;
  title: string;
  created_by_name: string | null;
  updated_at: string;
}

interface DocFull extends DocSummary {
  content: string;
}

interface DocVersion {
  id: string;
  content: string;
  edited_by_name: string | null;
  created_at: string;
}

function buildTree(docs: DocSummary[], parentId: string | null): DocSummary[] {
  return docs.filter((d) => d.parent_doc_id === parentId);
}

interface DocTreeProps {
  docs: DocSummary[];
  parentId: string | null;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
}

function DocTree({ docs, parentId, depth, selectedId, onSelect, selectedIds, onToggleSelect }: DocTreeProps) {
  const children = buildTree(docs, parentId);
  if (children.length === 0) return null;
  return (
    <div style={{ paddingLeft: depth * 12 }}>
      {children.map((d) => (
        <div key={d.id}>
          <div
            className={`flex w-full items-center gap-1 rounded-lg px-1 py-1 text-left text-sm ${
              selectedId === d.id ? 'bg-accent/15 text-accent-hover' : 'text-slate-300 hover:bg-surface-raised'
            }`}
          >
            <input
              type="checkbox"
              checked={selectedIds.has(d.id)}
              onClick={(e) => e.stopPropagation()}
              onChange={() => onToggleSelect(d.id)}
              className="cursor-pointer accent-accent"
              aria-label={`Select ${d.title}`}
            />
            <button onClick={() => onSelect(d.id)} className="flex flex-1 items-center gap-2 truncate">
              <FileText size={13} className="shrink-0" />
              <span className="truncate">{d.title}</span>
            </button>
          </div>
          <DocTree
            docs={docs}
            parentId={d.id}
            depth={depth + 1}
            selectedId={selectedId}
            onSelect={onSelect}
            selectedIds={selectedIds}
            onToggleSelect={onToggleSelect}
          />
        </div>
      ))}
    </div>
  );
}

interface ProjectDocsViewProps {
  projectId: string;
}

export function ProjectDocsView({ projectId }: ProjectDocsViewProps) {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [showVersions, setShowVersions] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data: docsData } = useQuery<{ docs: DocSummary[] }>({
    queryKey: ['project-docs', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/docs`)).data,
  });

  const { data: docDetail } = useQuery<{ doc: DocFull }>({
    queryKey: ['project-doc', selectedId],
    queryFn: async () => (await api.get(`/projects/docs/${selectedId}`)).data,
    enabled: !!selectedId,
  });

  const { data: versionsData } = useQuery<{ versions: DocVersion[] }>({
    queryKey: ['project-doc-versions', selectedId],
    queryFn: async () => (await api.get(`/projects/docs/${selectedId}/versions`)).data,
    enabled: !!selectedId && showVersions,
  });

  useEffect(() => {
    if (docDetail?.doc) {
      setDraftTitle(docDetail.doc.title);
      setDraftContent(docDetail.doc.content);
    }
  }, [docDetail?.doc.id]);

  const createDoc = useMutation({
    mutationFn: async () => (await api.post(`/projects/${projectId}/docs`, { title: newTitle, content: '' })).data,
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['project-docs', projectId] });
      setNewTitle('');
      setShowNewForm(false);
      setSelectedId(result.doc.id);
    },
  });

  const saveDoc = useMutation({
    mutationFn: async () =>
      (await api.patch(`/projects/docs/${selectedId}`, { title: draftTitle, content: draftContent })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-docs', projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-doc', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['project-doc-versions', selectedId] });
    },
  });

  const deleteDoc = useMutation({
    mutationFn: async (id: string) => api.delete(`/projects/docs/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-docs', projectId] });
      setSelectedId(null);
    },
  });

  const bulkDeleteDocs = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/projects/docs/${id}`))),
    onSuccess: (_data, ids) => {
      queryClient.invalidateQueries({ queryKey: ['project-docs', projectId] });
      if (selectedId && ids.includes(selectedId)) setSelectedId(null);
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
        title: `Delete ${ids.length} page${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteDocs.mutate(ids);
    }
  }

  function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    createDoc.mutate();
  }

  const docs = docsData?.docs ?? [];
  const hasUnsavedChanges =
    docDetail?.doc && (draftTitle !== docDetail.doc.title || draftContent !== docDetail.doc.content);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
      <Card className="md:col-span-1">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-semibold uppercase text-slate-500">Pages</p>
          <button onClick={() => setShowNewForm((v) => !v)} className="text-accent-hover hover:opacity-80">
            <Plus size={16} />
          </button>
        </div>
        {showNewForm && (
          <form onSubmit={handleCreateSubmit} className="mb-2 flex gap-1">
            <Input
              placeholder="Page title"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="flex-1 text-xs"
            />
            <Button type="submit" disabled={createDoc.isPending}>
              <Plus size={12} />
            </Button>
          </form>
        )}
        {selectedIds.size > 0 && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent/10 px-2 py-1.5">
            <p className="text-xs text-slate-200">{selectedIds.size} selected</p>
            <div className="flex items-center gap-1">
              <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
                Clear
              </button>
              <button
                onClick={handleBulkDelete}
                disabled={bulkDeleteDocs.isPending}
                className="text-xs text-red-400 hover:underline disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
        )}
        {docs.length === 0 && <p className="text-xs text-slate-600">No pages yet.</p>}
        <DocTree
          docs={docs}
          parentId={null}
          depth={0}
          selectedId={selectedId}
          onSelect={setSelectedId}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelected}
        />
      </Card>

      <Card className="md:col-span-3">
        {!selectedId && <p className="text-sm text-slate-500">Select a page, or create a new one.</p>}
        {selectedId && docDetail && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <input
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="flex-1 bg-transparent text-lg font-semibold text-slate-100 focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setMode(mode === 'edit' ? 'preview' : 'edit')}
                  className="flex items-center gap-1 rounded-lg border border-surface-border px-2 py-1 text-xs text-slate-300 hover:border-accent/40"
                >
                  {mode === 'edit' ? <Eye size={12} /> : <Pencil size={12} />}
                  {mode === 'edit' ? 'Preview' : 'Edit'}
                </button>
                <button
                  onClick={() => setShowVersions((v) => !v)}
                  className="flex items-center gap-1 rounded-lg border border-surface-border px-2 py-1 text-xs text-slate-300 hover:border-accent/40"
                >
                  <History size={12} /> History
                </button>
                <button
                  onClick={async () => {
                    if (await confirmAction({ title: 'Delete page?', message: `"${docDetail?.doc.title}" will move to Trash and can be restored within 30 days, after which it's permanently deleted.` })) {
                      deleteDoc.mutate(selectedId);
                    }
                  }}
                  className="text-slate-500 hover:text-red-400"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {mode === 'edit' ? (
              <textarea
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                rows={16}
                placeholder="Write in Markdown…"
                className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 font-mono text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-accent"
              />
            ) : (
              <div className="prose-chat min-h-[200px] rounded-lg border border-surface-border bg-surface-raised px-4 py-3 text-sm text-slate-200">
                <ReactMarkdown>{draftContent || '*Nothing to preview yet.*'}</ReactMarkdown>
              </div>
            )}

            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-600">
                Last updated {new Date(docDetail.doc.updated_at).toLocaleString('en-IN')}
                {docDetail.doc.created_by_name ? ` by ${docDetail.doc.created_by_name}` : ''}
              </p>
              <Button onClick={() => saveDoc.mutate()} disabled={!hasUnsavedChanges || saveDoc.isPending}>
                {saveDoc.isPending ? 'Saving…' : 'Save'}
              </Button>
            </div>

            {showVersions && (
              <div className="border-t border-surface-border pt-3">
                <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Version History</p>
                {versionsData?.versions.length === 0 && (
                  <p className="text-xs text-slate-600">No earlier versions — this is the first save.</p>
                )}
                <div className="space-y-2">
                  {versionsData?.versions.map((v) => (
                    <div key={v.id} className="rounded-lg bg-surface px-3 py-2 text-xs">
                      <p className="text-slate-500">
                        {v.edited_by_name || 'Unknown'} · {new Date(v.created_at).toLocaleString('en-IN')}
                      </p>
                      <p className="mt-1 truncate text-slate-400">{v.content.slice(0, 120)}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
