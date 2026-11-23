import { type FormEvent, useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, CalendarClock, Wallet, KanbanSquare, List, Calendar as CalendarIcon, Zap, BookOpen, Clock, Layers, GanttChartSquare, MessageSquare, PenTool, Trash2, Users, AlertTriangle, RefreshCw, UserX } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { toast } from '@/store/toast.store';
import { useAiContextStore } from '@/store/aiContext.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { TaskDrawer } from '@/components/projects/TaskDrawer';
import { TaskBoardView } from '@/components/projects/TaskBoardView';
import { TaskListView } from '@/components/projects/TaskListView';
import { TaskCalendarView } from '@/components/projects/TaskCalendarView';
import { AutomationRulesView } from '@/components/projects/AutomationRulesView';
import { ProjectDocsView } from '@/components/projects/ProjectDocsView';
import { TimesheetView } from '@/components/projects/TimesheetView';
import { SprintsView } from '@/components/projects/SprintsView';
import { TimelineView } from '@/components/projects/TimelineView';
import { ChatView } from '@/components/projects/ChatView';
import { WhiteboardView } from '@/components/projects/WhiteboardView';
import { TeamView } from '@/components/projects/TeamView';
import type { Task } from '@/components/projects/taskTypes';

interface Project {
  id: string;
  name: string;
  description: string | null;
  status: 'planning' | 'active' | 'on_hold' | 'completed' | 'cancelled';
  client_name: string | null;
  budget: string | null;
  start_date: string | null;
  due_date: string | null;
  ai_analysis_status: 'pending' | 'processing' | 'completed' | 'failed';
  ai_analysis_error: string | null;
}

const STATUS_OPTIONS: Project['status'][] = ['planning', 'active', 'on_hold', 'completed', 'cancelled'];
const VIEWS = [
  { key: 'board' as const, label: 'Board', icon: KanbanSquare },
  { key: 'list' as const, label: 'List', icon: List },
  { key: 'calendar' as const, label: 'Calendar', icon: CalendarIcon },
  { key: 'automations' as const, label: 'Automations', icon: Zap },
  { key: 'docs' as const, label: 'Docs', icon: BookOpen },
  { key: 'timesheet' as const, label: 'Timesheet', icon: Clock },
  { key: 'sprints' as const, label: 'Sprints', icon: Layers },
  { key: 'timeline' as const, label: 'Timeline', icon: GanttChartSquare },
  { key: 'chat' as const, label: 'Chat', icon: MessageSquare },
  { key: 'whiteboard' as const, label: 'Whiteboard', icon: PenTool },
  { key: 'team' as const, label: 'Team', icon: Users },
];

function money(value: string | null) {
  if (!value) return null;
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(new Set());
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [view, setView] = useState<
    | 'board'
    | 'list'
    | 'calendar'
    | 'automations'
    | 'docs'
    | 'timesheet'
    | 'sprints'
    | 'timeline'
    | 'chat'
    | 'whiteboard'
    | 'team'
  >('board');

  const { data: project } = useQuery<{ project: Project }>({
    queryKey: ['project', id],
    queryFn: async () => (await api.get(`/projects/${id}`)).data,
  });

  const setEntityContext = useAiContextStore((s) => s.setEntityContext);
  const clearEntityContext = useAiContextStore((s) => s.clearEntityContext);
  useEffect(() => {
    if (!project?.project) return;
    setEntityContext({ type: 'project', id: project.project.id, label: project.project.name });
    return () => clearEntityContext();
  }, [project?.project.id, project?.project.name, setEntityContext, clearEntityContext]);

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

  const retryAnalysis = useMutation({
    mutationFn: async () => (await api.post(`/projects/${id}/retry-analysis`)).data,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['project', id] });
      queryClient.invalidateQueries({ queryKey: ['project-tasks', id] });
      toast.success(data.status === 'completed' ? `AI task planning succeeded — ${data.created} task(s) created.` : 'AI task planning failed again.');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error ?? 'Retry failed'),
  });

  const deleteProject = useMutation({
    mutationFn: async () => api.delete(`/projects/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      navigate('/projects');
    },
  });

  async function handleDeleteProject() {
    if (!project) return;
    if (
      await confirmAction({
        title: 'Delete project?',
        message: `"${project.project.name}" and everything in it will move to Trash — tasks, docs, sprints, and time entries stay linked to it and can be restored together.`,
      })
    ) {
      deleteProject.mutate();
    }
  }

  const bulkDeleteTasks = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((taskId) => api.delete(`/projects/tasks/${taskId}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-tasks', id] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      setSelectedTaskIds(new Set());
    },
  });

  function toggleTaskSelected(taskId: string) {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }

  function toggleSelectAllTasks(ids: string[]) {
    setSelectedTaskIds((prev) => (ids.length > 0 && ids.every((taskId) => prev.has(taskId)) ? new Set() : new Set(ids)));
  }

  async function handleBulkDeleteTasks() {
    const ids = Array.from(selectedTaskIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} task${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteTasks.mutate(ids);
    }
  }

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
  const allTasks = tasksData?.tasks ?? [];
  const tasks = unassignedOnly ? allTasks.filter((t) => !t.assignee_id) : allTasks;
  const unassignedCount = allTasks.filter((t) => !t.assignee_id && t.status !== 'done').length;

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
        <div className="flex items-center gap-2">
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
          <button onClick={handleDeleteProject} className="rounded-lg border border-surface-border p-2 text-slate-500 hover:border-red-500/40 hover:text-red-400">
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      {p.ai_analysis_status === 'failed' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3">
          <div className="flex items-start gap-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-400" />
            <p className="text-sm text-amber-200">
              AI day-by-day task planning failed{p.ai_analysis_error ? `: ${p.ai_analysis_error}` : '.'} The project, sprints, and epics were still created.
            </p>
          </div>
          <Button variant="outline" onClick={() => retryAnalysis.mutate()} disabled={retryAnalysis.isPending}>
            <RefreshCw size={14} /> {retryAnalysis.isPending ? 'Retrying…' : 'Retry AI Analysis'}
          </Button>
        </div>
      )}
      {p.ai_analysis_status === 'processing' && (
        <div className="flex items-center gap-2 rounded-lg border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-slate-300">
          <RefreshCw size={14} className="animate-spin text-accent-hover" /> AI is planning this project's sprints and tasks…
        </div>
      )}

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

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border pb-0">
        <div className="flex gap-2">
          {VIEWS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setView(key)}
              className={`flex items-center gap-2 border-b-2 px-4 py-2 text-sm ${
                view === key ? 'border-accent text-slate-100' : 'border-transparent text-slate-500 hover:text-slate-300'
              }`}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>
        {(view === 'board' || view === 'list' || view === 'calendar') && (
          <button
            onClick={() => setUnassignedOnly((v) => !v)}
            className={`mb-2 flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
              unassignedOnly ? 'border-amber-500/40 bg-amber-500/10 text-amber-300' : 'border-surface-border text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserX size={12} /> Unassigned {unassignedCount > 0 ? `(${unassignedCount})` : ''}
          </button>
        )}
      </div>

      {(view === 'board' || view === 'list') && selectedTaskIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedTaskIds.size} task{selectedTaskIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedTaskIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDeleteTasks} disabled={bulkDeleteTasks.isPending}>
              <Trash2 size={14} /> {bulkDeleteTasks.isPending ? 'Deleting…' : 'Delete Selected'}
            </Button>
          </div>
        </div>
      )}

      {view === 'board' && (
        <TaskBoardView
          tasks={tasks}
          onTaskClick={setSelectedTaskId}
          onStatusChange={(taskId, status) => updateTaskStatus.mutate({ taskId, status })}
          selectedIds={selectedTaskIds}
          onToggleSelect={toggleTaskSelected}
        />
      )}
      {view === 'list' && (
        <TaskListView
          tasks={tasks}
          onTaskClick={setSelectedTaskId}
          selectedIds={selectedTaskIds}
          onToggleSelect={toggleTaskSelected}
          onToggleSelectAll={toggleSelectAllTasks}
        />
      )}
      {view === 'calendar' && <TaskCalendarView tasks={tasks} onTaskClick={setSelectedTaskId} />}
      {view === 'automations' && id && <AutomationRulesView projectId={id} />}
      {view === 'docs' && id && <ProjectDocsView projectId={id} />}
      {view === 'timesheet' && id && <TimesheetView projectId={id} />}
      {view === 'sprints' && id && <SprintsView projectId={id} />}
      {view === 'timeline' && id && <TimelineView projectId={id} />}
      {view === 'chat' && id && <ChatView projectId={id} />}
      {view === 'whiteboard' && id && <WhiteboardView projectId={id} />}
      {view === 'team' && id && <TeamView projectId={id} />}

      {selectedTaskId && <TaskDrawer taskId={selectedTaskId} onClose={() => setSelectedTaskId(null)} />}
    </div>
  );
}
