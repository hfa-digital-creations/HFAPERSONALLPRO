import { type FormEvent, type MouseEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { AiProjectPanel } from '@/components/projects/AiProjectPanel';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface Project {
  id: string;
  name: string;
  status: 'planning' | 'active' | 'on_hold' | 'completed' | 'cancelled';
  client_name: string | null;
  due_date: string | null;
  task_count: string;
  done_task_count: string;
}

interface Client {
  id: string;
  name: string;
}

const COLUMNS = ['planning', 'active', 'on_hold', 'completed'] as const;
const COLUMN_LABELS: Record<(typeof COLUMNS)[number], string> = {
  planning: 'Planning',
  active: 'Active',
  on_hold: 'On Hold',
  completed: 'Completed',
};

export function ProjectsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', clientId: '', description: '', budget: '', dueDate: '' });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data, isLoading } = useQuery<{ projects: Project[] }>({
    queryKey: ['projects'],
    queryFn: async () => (await api.get('/projects')).data,
  });

  const { data: clientsData } = useQuery<{ clients: Client[] }>({
    queryKey: ['clients'],
    queryFn: async () => (await api.get('/clients')).data,
  });

  const createProject = useMutation({
    mutationFn: async () =>
      (
        await api.post('/projects', {
          name: form.name,
          clientId: form.clientId || undefined,
          description: form.description || undefined,
          budget: form.budget ? Number(form.budget) : undefined,
          dueDate: form.dueDate || undefined,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      setForm({ name: '', clientId: '', description: '', budget: '', dueDate: '' });
      setShowForm(false);
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Project['status'] }) =>
      (await api.patch(`/projects/${id}`, { status })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects'] }),
  });

  const deleteProject = useMutation({
    mutationFn: async (id: string) => api.delete(`/projects/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects'] }),
  });

  const bulkDeleteProjects = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/projects/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      setSelectedIds(new Set());
    },
  });

  async function handleDeleteProject(e: MouseEvent, project: Project) {
    e.stopPropagation();
    if (
      await confirmAction({
        title: 'Delete project?',
        message: `"${project.name}" and everything in it will move to Trash — tasks, docs, sprints, and time entries stay linked to it and can be restored together.`,
      })
    ) {
      deleteProject.mutate(project.id);
    }
  }

  function toggleSelected(e: MouseEvent, id: string) {
    e.stopPropagation();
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
        title: `Delete ${ids.length} project${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteProjects.mutate(ids);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    createProject.mutate();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Projects</h1>
          <p className="text-sm text-slate-500">Kanban view across every active engagement — drag cards to change status.</p>
        </div>
        <Button onClick={() => setShowForm((v) => !v)} className="w-full sm:w-auto">
          <Plus size={16} /> New Project
        </Button>
      </div>

      <AiProjectPanel clients={clientsData?.clients ?? []} />

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              placeholder="Project name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="lg:col-span-2"
              required
            />
            <select
              value={form.clientId}
              onChange={(e) => setForm({ ...form, clientId: e.target.value })}
              className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="">No client linked</option>
              {clientsData?.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <Input
              type="number"
              placeholder="Budget (₹)"
              value={form.budget}
              onChange={(e) => setForm({ ...form, budget: e.target.value })}
            />
            <Input
              placeholder="Description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="lg:col-span-2"
            />
            <div>
              <label className="mb-1 block text-xs text-slate-500">Due date</label>
              <Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </div>
            <Button type="submit" disabled={createProject.isPending} className="lg:col-span-1">
              {createProject.isPending ? 'Creating…' : 'Create Project'}
            </Button>
          </form>
        </Card>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedIds.size} project{selectedIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteProjects.isPending}>
              <Trash2 size={14} /> {bulkDeleteProjects.isPending ? 'Deleting…' : 'Delete Selected'}
            </Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        {COLUMNS.map((status) => {
          const items = data?.projects.filter((p) => p.status === status) ?? [];
          return (
            <div key={status}>
              <p className="mb-2 text-xs font-semibold uppercase text-slate-500">
                {COLUMN_LABELS[status]} ({items.length})
              </p>
              <div
                className="space-y-3"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const projectId = e.dataTransfer.getData('text/project-id');
                  if (projectId) updateStatus.mutate({ id: projectId, status });
                }}
              >
                {isLoading && <Card className="text-sm text-slate-500">Loading…</Card>}
                {items.map((p) => (
                  <Card
                    key={p.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/project-id', p.id)}
                    onClick={() => navigate(`/projects/${p.id}`)}
                    className="cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(p.id)}
                          onClick={(e) => toggleSelected(e, p.id)}
                          onChange={() => {}}
                          className="mt-0.5 cursor-pointer accent-accent"
                          aria-label={`Select ${p.name}`}
                        />
                        <p className="text-sm font-medium text-slate-200">{p.name}</p>
                      </div>
                      <button onClick={(e) => handleDeleteProject(e, p)} className="shrink-0 text-slate-600 hover:text-red-400">
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{p.client_name || 'No client linked'}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <p className="text-xs text-accent-hover">
                        {p.done_task_count}/{p.task_count} tasks done
                      </p>
                      {p.due_date && (
                        <p className="text-xs text-slate-500">{new Date(p.due_date).toLocaleDateString('en-IN')}</p>
                      )}
                    </div>
                  </Card>
                ))}
                {items.length === 0 && !isLoading && (
                  <Card className="border-dashed text-center text-xs text-slate-600">Drop here</Card>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
