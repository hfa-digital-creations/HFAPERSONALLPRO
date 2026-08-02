import { type FormEvent, type MouseEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Play, CheckCircle2, Trash2, Layers, TrendingDown } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface BurndownPoint {
  date: string;
  idealRemaining: number;
  actualRemaining: number;
}

interface Epic {
  id: string;
  title: string;
  description: string | null;
  status: 'active' | 'completed' | 'archived';
  task_count: number;
  done_task_count: number;
}

interface Sprint {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: 'planning' | 'active' | 'completed';
  task_count: number;
  done_task_count: number;
  total_points: number;
  done_points: number;
}

interface SprintTask {
  id: string;
  title: string;
  status: 'todo' | 'in_progress' | 'review' | 'done';
  story_points: number | null;
  assignee_name: string | null;
}

interface BacklogTask {
  id: string;
  title: string;
  story_points: number | null;
  assignee_name: string | null;
}

const STATUS_LABELS: Record<SprintTask['status'], string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  review: 'Review',
  done: 'Done',
};

interface SprintsViewProps {
  projectId: string;
}

export function SprintsView({ projectId }: SprintsViewProps) {
  const queryClient = useQueryClient();
  const [showEpicForm, setShowEpicForm] = useState(false);
  const [epicTitle, setEpicTitle] = useState('');
  const [showSprintForm, setShowSprintForm] = useState(false);
  const [sprintName, setSprintName] = useState('');
  const [sprintStart, setSprintStart] = useState('');
  const [sprintEnd, setSprintEnd] = useState('');
  const [selectedSprintId, setSelectedSprintId] = useState<string | null>(null);
  const [selectedEpicIds, setSelectedEpicIds] = useState<Set<string>>(new Set());
  const [selectedSprintIds, setSelectedSprintIds] = useState<Set<string>>(new Set());

  const { data: epicsData } = useQuery<{ epics: Epic[] }>({
    queryKey: ['epics', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/epics`)).data,
  });

  const { data: sprintsData } = useQuery<{ sprints: Sprint[] }>({
    queryKey: ['sprints', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/sprints`)).data,
  });

  const activeSprintId = selectedSprintId || sprintsData?.sprints.find((s) => s.status === 'active')?.id || sprintsData?.sprints[0]?.id || null;
  const selectedSprint = sprintsData?.sprints.find((s) => s.id === activeSprintId);

  const { data: boardData } = useQuery<{ tasks: SprintTask[] }>({
    queryKey: ['sprint-board', activeSprintId],
    queryFn: async () => (await api.get(`/projects/sprints/${activeSprintId}/board`)).data,
    enabled: !!activeSprintId,
  });

  const { data: backlogData } = useQuery<{ tasks: BacklogTask[] }>({
    queryKey: ['backlog', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/backlog`)).data,
  });

  const { data: burndownData } = useQuery<{ totalPoints: number; series: BurndownPoint[] }>({
    queryKey: ['sprint-burndown', activeSprintId],
    queryFn: async () => (await api.get(`/projects/sprints/${activeSprintId}/burndown`)).data,
    enabled: !!activeSprintId,
  });

  const createEpic = useMutation({
    mutationFn: async () => (await api.post(`/projects/${projectId}/epics`, { title: epicTitle })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['epics', projectId] });
      setEpicTitle('');
      setShowEpicForm(false);
    },
  });

  const createSprint = useMutation({
    mutationFn: async () =>
      (await api.post(`/projects/${projectId}/sprints`, { name: sprintName, startDate: sprintStart, endDate: sprintEnd })).data,
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['sprints', projectId] });
      setSprintName('');
      setSprintStart('');
      setSprintEnd('');
      setShowSprintForm(false);
      setSelectedSprintId(result.sprint.id);
    },
  });

  const updateSprintStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Sprint['status'] }) =>
      (await api.patch(`/projects/sprints/${id}`, { status })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sprints', projectId] });
    },
  });

  const deleteEpic = useMutation({
    mutationFn: async (id: string) => api.delete(`/projects/epics/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['epics', projectId] }),
  });

  const deleteSprint = useMutation({
    mutationFn: async (id: string) => api.delete(`/projects/sprints/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sprints', projectId] });
      if (selectedSprintId) setSelectedSprintId(null);
    },
  });

  async function handleDeleteEpic(e: MouseEvent, epic: Epic) {
    e.stopPropagation();
    if (await confirmAction({ title: 'Delete epic?', message: `"${epic.title}" will move to Trash and can be restored within 30 days, after which it's permanently deleted. Its tasks are not deleted, just unlinked from the epic.` })) {
      deleteEpic.mutate(epic.id);
    }
  }

  async function handleDeleteSprint(e: MouseEvent, sprint: Sprint) {
    e.stopPropagation();
    if (await confirmAction({ title: 'Delete sprint?', message: `"${sprint.name}" will move to Trash and can be restored within 30 days, after which it's permanently deleted. Its tasks are not deleted, just moved back to the backlog.` })) {
      deleteSprint.mutate(sprint.id);
    }
  }

  const bulkDeleteEpics = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/projects/epics/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['epics', projectId] });
      setSelectedEpicIds(new Set());
    },
  });

  const bulkDeleteSprints = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/projects/sprints/${id}`))),
    onSuccess: (_data, ids) => {
      queryClient.invalidateQueries({ queryKey: ['sprints', projectId] });
      if (selectedSprintId && ids.includes(selectedSprintId)) setSelectedSprintId(null);
      setSelectedSprintIds(new Set());
    },
  });

  function toggleEpicSelected(e: MouseEvent, id: string) {
    e.stopPropagation();
    setSelectedEpicIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSprintSelected(e: MouseEvent, id: string) {
    e.stopPropagation();
    setSelectedSprintIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDeleteEpics() {
    const ids = Array.from(selectedEpicIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} epic${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted. Their tasks are not deleted, just unlinked.`,
      })
    ) {
      bulkDeleteEpics.mutate(ids);
    }
  }

  async function handleBulkDeleteSprints() {
    const ids = Array.from(selectedSprintIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} sprint${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted. Their tasks are not deleted, just moved back to the backlog.`,
      })
    ) {
      bulkDeleteSprints.mutate(ids);
    }
  }

  const assignToSprint = useMutation({
    mutationFn: async (taskId: string) => (await api.patch(`/projects/tasks/${taskId}`, { sprintId: activeSprintId })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['backlog', projectId] });
      queryClient.invalidateQueries({ queryKey: ['sprint-board', activeSprintId] });
      queryClient.invalidateQueries({ queryKey: ['sprints', projectId] });
    },
  });

  function handleEpicSubmit(e: FormEvent) {
    e.preventDefault();
    if (!epicTitle.trim()) return;
    createEpic.mutate();
  }

  function handleSprintSubmit(e: FormEvent) {
    e.preventDefault();
    if (!sprintName.trim() || !sprintStart || !sprintEnd) return;
    createSprint.mutate();
  }

  return (
    <div className="space-y-6">
      {/* Epics */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="flex items-center gap-1 text-xs font-semibold uppercase text-slate-500">
            <Layers size={12} /> Epics
          </p>
          <Button variant="outline" onClick={() => setShowEpicForm((v) => !v)}>
            <Plus size={12} /> New Epic
          </Button>
        </div>
        {showEpicForm && (
          <form onSubmit={handleEpicSubmit} className="mb-2 flex gap-2">
            <Input placeholder="Epic title" value={epicTitle} onChange={(e) => setEpicTitle(e.target.value)} className="flex-1" />
            <Button type="submit" disabled={createEpic.isPending}>
              Save
            </Button>
          </form>
        )}
        {selectedEpicIds.size > 0 && (
          <div className="mb-2 flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
            <p className="text-sm text-slate-200">
              {selectedEpicIds.size} epic{selectedEpicIds.size === 1 ? '' : 's'} selected
            </p>
            <div className="flex items-center gap-2">
              <button onClick={() => setSelectedEpicIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
                Clear
              </button>
              <Button variant="danger" onClick={handleBulkDeleteEpics} disabled={bulkDeleteEpics.isPending}>
                <Trash2 size={14} /> {bulkDeleteEpics.isPending ? 'Deleting…' : 'Delete Selected'}
              </Button>
            </div>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {epicsData?.epics.map((epic) => (
            <Card key={epic.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={selectedEpicIds.has(epic.id)}
                    onClick={(e) => toggleEpicSelected(e, epic.id)}
                    onChange={() => {}}
                    className="mt-0.5 cursor-pointer accent-accent"
                    aria-label={`Select ${epic.title}`}
                  />
                  <p className="text-sm text-slate-200">{epic.title}</p>
                </div>
                <button onClick={(e) => handleDeleteEpic(e, epic)} className="shrink-0 text-slate-600 hover:text-red-400">
                  <Trash2 size={12} />
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {epic.done_task_count}/{epic.task_count} tasks done
              </p>
            </Card>
          ))}
          {epicsData?.epics.length === 0 && <p className="text-xs text-slate-600">No epics yet.</p>}
        </div>
      </div>

      {/* Sprints */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-semibold uppercase text-slate-500">Sprints</p>
          <Button variant="outline" onClick={() => setShowSprintForm((v) => !v)}>
            <Plus size={12} /> New Sprint
          </Button>
        </div>
        {showSprintForm && (
          <Card className="mb-2">
            <form onSubmit={handleSprintSubmit} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <Input placeholder="Sprint name" value={sprintName} onChange={(e) => setSprintName(e.target.value)} />
              <Input type="date" value={sprintStart} onChange={(e) => setSprintStart(e.target.value)} />
              <Input type="date" value={sprintEnd} onChange={(e) => setSprintEnd(e.target.value)} />
              <Button type="submit" disabled={createSprint.isPending}>
                Create
              </Button>
            </form>
            {createSprint.isError && (
              <p className="mt-2 text-xs text-red-400">
                {(createSprint.error as any)?.response?.data?.error || 'Failed to create sprint.'}
              </p>
            )}
          </Card>
        )}

        {selectedSprintIds.size > 0 && (
          <div className="mb-2 flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
            <p className="text-sm text-slate-200">
              {selectedSprintIds.size} sprint{selectedSprintIds.size === 1 ? '' : 's'} selected
            </p>
            <div className="flex items-center gap-2">
              <button onClick={() => setSelectedSprintIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
                Clear
              </button>
              <Button variant="danger" onClick={handleBulkDeleteSprints} disabled={bulkDeleteSprints.isPending}>
                <Trash2 size={14} /> {bulkDeleteSprints.isPending ? 'Deleting…' : 'Delete Selected'}
              </Button>
            </div>
          </div>
        )}
        <div className="mb-3 flex flex-wrap gap-2">
          {sprintsData?.sprints.map((s) => (
            <div
              key={s.id}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs ${
                activeSprintId === s.id ? 'border-accent bg-accent/10 text-accent-hover' : 'border-surface-border text-slate-400 hover:border-accent/40'
              }`}
            >
              <input
                type="checkbox"
                checked={selectedSprintIds.has(s.id)}
                onClick={(e) => toggleSprintSelected(e, s.id)}
                onChange={() => {}}
                className="cursor-pointer accent-accent"
                aria-label={`Select ${s.name}`}
              />
              <button onClick={() => setSelectedSprintId(s.id)}>
                {s.name} <span className="text-slate-600">({s.status})</span>
              </button>
              <button onClick={(e) => handleDeleteSprint(e, s)} className="text-slate-600 hover:text-red-400">
                <Trash2 size={11} />
              </button>
            </div>
          ))}
          {sprintsData?.sprints.length === 0 && <p className="text-xs text-slate-600">No sprints yet.</p>}
        </div>

        {selectedSprint && (
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-200">{selectedSprint.name}</p>
                <p className="text-xs text-slate-500">
                  {new Date(selectedSprint.start_date).toLocaleDateString('en-IN')} –{' '}
                  {new Date(selectedSprint.end_date).toLocaleDateString('en-IN')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {selectedSprint.status === 'planning' && (
                  <Button variant="outline" onClick={() => updateSprintStatus.mutate({ id: selectedSprint.id, status: 'active' })}>
                    <Play size={12} /> Start Sprint
                  </Button>
                )}
                {selectedSprint.status === 'active' && (
                  <Button variant="outline" onClick={() => updateSprintStatus.mutate({ id: selectedSprint.id, status: 'completed' })}>
                    <CheckCircle2 size={12} /> Complete Sprint
                  </Button>
                )}
              </div>
            </div>

            <div className="mb-3">
              <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                <span>Story Points</span>
                <span>
                  {selectedSprint.done_points}/{selectedSprint.total_points}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-border">
                <div
                  className="h-full bg-accent"
                  style={{
                    width: `${selectedSprint.total_points > 0 ? (selectedSprint.done_points / selectedSprint.total_points) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>

            {burndownData && burndownData.totalPoints > 0 && (
              <div className="mb-4">
                <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-slate-500">
                  <TrendingDown size={12} /> Burndown
                </p>
                <ResponsiveContainer width="100%" height={180}>
                  <LineChart data={burndownData.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-chart-grid)" />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={10} />
                    <YAxis stroke="#64748b" fontSize={10} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        background: 'var(--color-chart-tooltip-bg)',
                        border: '1px solid var(--color-chart-tooltip-border)',
                        borderRadius: 8,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line
                      type="monotone"
                      dataKey="idealRemaining"
                      name="Ideal"
                      stroke="#64748b"
                      strokeDasharray="4 4"
                      strokeWidth={1.5}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="actualRemaining"
                      name="Actual"
                      stroke="#f97316"
                      strokeWidth={2}
                      dot={{ r: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              {(['todo', 'in_progress', 'review', 'done'] as const).map((status) => {
                const items = boardData?.tasks.filter((t) => t.status === status) ?? [];
                return (
                  <div key={status}>
                    <p className="mb-2 text-xs font-semibold uppercase text-slate-500">
                      {STATUS_LABELS[status]} ({items.length})
                    </p>
                    <div className="space-y-2">
                      {items.map((t) => (
                        <div key={t.id} className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2">
                          <p className="text-xs text-slate-200">{t.title}</p>
                          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                            <span>{t.assignee_name || 'Unassigned'}</span>
                            {t.story_points != null && <span>{t.story_points} pts</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>

      {/* Backlog */}
      <div>
        <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Backlog</p>
        <Card className="p-0">
          {backlogData?.tasks.length === 0 && <p className="px-4 py-4 text-sm text-slate-500">Backlog is empty.</p>}
          {backlogData?.tasks.map((t) => (
            <div key={t.id} className="flex items-center justify-between border-b border-surface-border px-4 py-2.5 last:border-0">
              <div>
                <p className="text-sm text-slate-200">{t.title}</p>
                <p className="text-xs text-slate-500">
                  {t.assignee_name || 'Unassigned'}
                  {t.story_points != null && ` — ${t.story_points} pts`}
                </p>
              </div>
              <Button
                variant="outline"
                onClick={() => assignToSprint.mutate(t.id)}
                disabled={!activeSprintId || assignToSprint.isPending}
              >
                Add to Sprint
              </Button>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
