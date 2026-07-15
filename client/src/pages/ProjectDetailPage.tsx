import { type FormEvent, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, CalendarClock, Wallet, CheckSquare } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { TaskDrawer } from '@/components/projects/TaskDrawer';

interface Project {
  id: string;
  name: string;
  description: string | null;
  status: 'planning' | 'active' | 'on_hold' | 'completed' | 'cancelled';
  client_name: string | null;
  budget: string | null;
  start_date: string | null;
  due_date: string | null;
}

interface Task {
  id: string;
  title: string;
  status: 'todo' | 'in_progress' | 'review' | 'done';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  assignee_name: string | null;
  due_date: string | null;
  subtask_count: number;
  subtask_done_count: number;
}

const STATUS_OPTIONS: Project['status'][] = ['planning', 'active', 'on_hold', 'completed', 'cancelled'];
const TASK_COLUMNS: Task['status'][] = ['todo', 'in_progress', 'review', 'done'];
const TASK_COLUMN_LABELS: Record<Task['status'], string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  review: 'Review',
  done: 'Done',
};
const PRIORITY_STYLES: Record<Task['priority'], string> = {
  low: 'bg-slate-500/15 text-slate-400',
  medium: 'bg-sky-500/15 text-sky-400',
  high: 'bg-amber-500/15 text-amber-400',
  urgent: 'bg-red-500/15 text-red-400',
};

function money(value: string | null) {
  if (!value) return null;
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const { data: project } = useQuery<{ project: Project }>({
    queryKey: ['project', id],
    queryFn: async () => (await api.get(`/projects/${id}`)).data,
  });

  const { data: tasksData } = useQuery<{ tasks: Task[] }>({
    queryKey: ['project-tasks', id],
    queryFn: async () => (await api.get(`/projects/${id}/tasks`)).data,
  });

  const updateProjectStatus = useMutation({
    mutationFn: async (status: Project['status']) => (await api.patch(`/projects/${id}`, { status })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', id] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });

  const createTask = useMutation({
    mutationFn: async () => (await api.post(`/projects/${id}/tasks`, { title: newTaskTitle })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-tasks', id] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      setNewTaskTitle('');
    },
  });

  const updateTaskStatus = useMutation({
    mutationFn: async ({ taskId, status }: { taskId: string; status: Task['status'] }) =>
      (await api.patch(`/projects/tasks/${taskId}`, { status })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-tasks', id] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });

  function handleAddTask(e: FormEvent) {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    createTask.mutate();
  }

  if (!project) return <p className="text-sm text-slate-500">Loading…</p>;
  const p = project.project;
  const tasks = tasksData?.tasks ?? [];

  return (
    <div className="space-y-6">
      <Link to="/projects" className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-300">
        <ArrowLeft size={14} /> Back to Projects
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">{p.name}</h1>
          <p className="text-sm text-slate-500">{p.client_name || 'No client linked'}</p>
          {p.description && <p className="mt-2 max-w-2xl text-sm text-slate-400">{p.description}</p>}
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">
            {money(p.budget) && (
              <span className="flex items-center gap-1">
                <Wallet size={12} /> {money(p.budget)}
              </span>
            )}
            {p.due_date && (
              <span className="flex items-center gap-1">
                <CalendarClock size={12} /> Due {new Date(p.due_date).toLocaleDateString('en-IN')}
              </span>
            )}
          </div>
        </div>
        <select
          value={p.status}
          onChange={(e) => updateProjectStatus.mutate(e.target.value as Project['status'])}
          className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 capitalize focus:outline-none focus:ring-2 focus:ring-accent"
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s.replace('_', ' ')}
            </option>
          ))}
        </select>
      </div>

      <Card>
        <form onSubmit={handleAddTask} className="flex gap-2">
          <Input
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="Add a task…"
            className="flex-1"
          />
          <Button type="submit" disabled={createTask.isPending || !newTaskTitle.trim()}>
            <Plus size={14} /> Add Task
          </Button>
        </form>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        {TASK_COLUMNS.map((status) => {
          const items = tasks.filter((t) => t.status === status);
          return (
            <div key={status}>
              <p className="mb-2 text-xs font-semibold uppercase text-slate-500">
                {TASK_COLUMN_LABELS[status]} ({items.length})
              </p>
              <div
                className="space-y-3"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const taskId = e.dataTransfer.getData('text/task-id');
                  if (taskId) updateTaskStatus.mutate({ taskId, status });
                }}
              >
                {items.map((t) => (
                  <Card
                    key={t.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/task-id', t.id)}
                    onClick={() => setSelectedTaskId(t.id)}
                    className="cursor-grab active:cursor-grabbing hover:border-accent/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm text-slate-200">{t.title}</p>
                      <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] ${PRIORITY_STYLES[t.priority]}`}>
                        {t.priority}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>{t.assignee_name || 'Unassigned'}</span>
                      {t.due_date && <span>{new Date(t.due_date).toLocaleDateString('en-IN')}</span>}
                    </div>
                    {t.subtask_count > 0 && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
                        <CheckSquare size={11} /> {t.subtask_done_count}/{t.subtask_count}
                      </p>
                    )}
                  </Card>
                ))}
                {items.length === 0 && (
                  <Card className="border-dashed text-center text-xs text-slate-600">Drop here</Card>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {selectedTaskId && <TaskDrawer taskId={selectedTaskId} onClose={() => setSelectedTaskId(null)} />}
    </div>
  );
}
