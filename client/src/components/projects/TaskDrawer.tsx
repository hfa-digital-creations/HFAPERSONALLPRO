import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  X,
  Plus,
  Paperclip,
  Send,
  Link2,
  Trash2,
  CheckSquare,
  Timer,
  Play,
  Square,
} from 'lucide-react';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { confirmAction } from '@/store/confirm.store';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface User {
  id: string;
  name: string;
}

interface TaskSummary {
  id: string;
  title: string;
  status: string;
}

interface TaskFull {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  status: 'todo' | 'in_progress' | 'review' | 'done';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  assignee_id: string | null;
  assignee_name: string | null;
  start_date: string | null;
  due_date: string | null;
  time_estimate_minutes: number | null;
  project_name: string;
}

interface ChecklistItem {
  id: string;
  text: string;
  is_done: boolean;
}

interface Checklist {
  id: string;
  title: string;
  items: ChecklistItem[];
}

interface Comment {
  id: string;
  body: string;
  author_name: string | null;
  created_at: string;
}

interface TimeEntry {
  id: string;
  user_name: string | null;
  duration_minutes: number | null;
  is_billable: boolean;
  note: string | null;
  ended_at: string | null;
}

interface RunningTimer {
  id: string;
  task_id: string;
  task_title: string;
  started_at: string;
}

interface Attachment {
  id: string;
  file_name: string;
  file_size: number | null;
  created_at: string;
}

interface TaskDetail {
  task: TaskFull;
  subtasks: TaskFull[];
  checklists: Checklist[];
  comments: Comment[];
  attachments: Attachment[];
  blockedBy: TaskSummary[];
  blocking: TaskSummary[];
}

interface TaskPatch {
  title?: string;
  description?: string;
  status?: TaskFull['status'];
  priority?: TaskFull['priority'];
  assigneeId?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
  timeEstimateMinutes?: number | null;
}

const STATUS_OPTIONS: TaskFull['status'][] = ['todo', 'in_progress', 'review', 'done'];
const PRIORITY_OPTIONS: TaskFull['priority'][] = ['low', 'medium', 'high', 'urgent'];
const PRIORITY_STYLES: Record<TaskFull['priority'], string> = {
  low: 'bg-slate-500/15 text-slate-400',
  medium: 'bg-sky-500/15 text-sky-400',
  high: 'bg-amber-500/15 text-amber-400',
  urgent: 'bg-red-500/15 text-red-400',
};

function formatEstimate(minutes: number | null) {
  if (!minutes) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h ? `${h}h ` : ''}${m ? `${m}m` : ''}`.trim();
}

interface TaskDrawerProps {
  taskId: string;
  onClose: () => void;
}

export function TaskDrawer({ taskId, onClose }: TaskDrawerProps) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [commentBody, setCommentBody] = useState('');
  const [newSubtask, setNewSubtask] = useState('');
  const [newChecklistTitle, setNewChecklistTitle] = useState('');
  const [newItemText, setNewItemText] = useState<Record<string, string>>({});
  const [depTaskId, setDepTaskId] = useState('');
  const [manualMinutes, setManualMinutes] = useState('');
  const [manualNote, setManualNote] = useState('');
  const [manualBillable, setManualBillable] = useState(true);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const { data, isLoading } = useQuery<TaskDetail>({
    queryKey: ['task-detail', taskId],
    queryFn: async () => (await api.get(`/projects/tasks/${taskId}`)).data,
  });

  const { data: usersData } = useQuery<{ users: User[] }>({
    queryKey: ['users'],
    queryFn: async () => (await api.get('/auth/users')).data,
  });

  const { data: projectTasksData } = useQuery<{ tasks: TaskSummary[] }>({
    queryKey: ['project-tasks', data?.task.project_id],
    queryFn: async () => (await api.get(`/projects/${data!.task.project_id}/tasks`)).data,
    enabled: !!data?.task.project_id,
  });

  const { data: timeEntriesData } = useQuery<{ entries: TimeEntry[] }>({
    queryKey: ['task-time-entries', taskId],
    queryFn: async () => (await api.get(`/projects/tasks/${taskId}/time`)).data,
  });

  const { data: runningTimerData } = useQuery<{ timer: RunningTimer | null }>({
    queryKey: ['running-timer'],
    queryFn: async () => (await api.get('/projects/time/running')).data,
    refetchInterval: 30000,
  });

  const timerRunningOnThisTask = runningTimerData?.timer?.task_id === taskId;
  useEffect(() => {
    if (!timerRunningOnThisTask) return;
    const interval = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [timerRunningOnThisTask]);

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['task-detail', taskId] });
    queryClient.invalidateQueries({ queryKey: ['project-tasks'] });
  }

  const updateTask = useMutation({
    mutationFn: async (patch: TaskPatch) => (await api.patch(`/projects/tasks/${taskId}`, patch)).data,
    onSuccess: invalidate,
  });

  const createSubtask = useMutation({
    mutationFn: async () =>
      (await api.post(`/projects/${data!.task.project_id}/tasks`, { title: newSubtask, parentTaskId: taskId })).data,
    onSuccess: () => {
      setNewSubtask('');
      invalidate();
    },
  });

  const toggleSubtaskDone = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: TaskFull['status'] }) =>
      (await api.patch(`/projects/tasks/${id}`, { status })).data,
    onSuccess: invalidate,
  });

  const createChecklist = useMutation({
    mutationFn: async () => (await api.post(`/projects/tasks/${taskId}/checklists`, { title: newChecklistTitle })).data,
    onSuccess: () => {
      setNewChecklistTitle('');
      invalidate();
    },
  });

  const addChecklistItem = useMutation({
    mutationFn: async (checklistId: string) =>
      (await api.post(`/projects/tasks/checklists/${checklistId}/items`, { text: newItemText[checklistId] })).data,
    onSuccess: (_data, checklistId) => {
      setNewItemText((prev) => ({ ...prev, [checklistId]: '' }));
      invalidate();
    },
  });

  const toggleChecklistItem = useMutation({
    mutationFn: async ({ itemId, isDone }: { itemId: string; isDone: boolean }) =>
      (await api.patch(`/projects/tasks/checklist-items/${itemId}`, { isDone })).data,
    onSuccess: invalidate,
  });

  const addComment = useMutation({
    mutationFn: async () => (await api.post(`/projects/tasks/${taskId}/comments`, { body: commentBody })).data,
    onSuccess: () => {
      setCommentBody('');
      invalidate();
    },
  });

  const uploadAttachment = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return (await api.post(`/projects/tasks/${taskId}/attachments`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })).data;
    },
    onSuccess: invalidate,
  });

  const addDependency = useMutation({
    mutationFn: async () => (await api.post(`/projects/tasks/${taskId}/dependencies`, { dependsOnTaskId: depTaskId })).data,
    onSuccess: () => {
      setDepTaskId('');
      invalidate();
    },
  });

  const removeDependency = useMutation({
    mutationFn: async (dependencyId: string) => api.delete(`/projects/tasks/dependencies/${dependencyId}`),
    onSuccess: invalidate,
  });

  function invalidateTime() {
    queryClient.invalidateQueries({ queryKey: ['task-time-entries', taskId] });
    queryClient.invalidateQueries({ queryKey: ['running-timer'] });
  }

  const startTimer = useMutation({
    mutationFn: async () => (await api.post(`/projects/tasks/${taskId}/time/start`)).data,
    onSuccess: invalidateTime,
  });

  const stopTimer = useMutation({
    mutationFn: async () => (await api.post(`/projects/tasks/${taskId}/time/stop`)).data,
    onSuccess: invalidateTime,
  });

  const addManualTime = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/projects/tasks/${taskId}/time/manual`, {
          durationMinutes: Number(manualMinutes),
          note: manualNote || undefined,
          isBillable: manualBillable,
        })
      ).data,
    onSuccess: () => {
      setManualMinutes('');
      setManualNote('');
      invalidateTime();
    },
  });

  const deleteTimeEntry = useMutation({
    mutationFn: async (entryId: string) => api.delete(`/projects/time/${entryId}`),
    onSuccess: invalidateTime,
  });

  const deleteTask = useMutation({
    mutationFn: async () => api.delete(`/projects/tasks/${taskId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-tasks'] });
      onClose();
    },
  });

  async function handleDeleteTask() {
    if (!data) return;
    const parts: string[] = [];
    if (data.subtasks.length) parts.push(`${data.subtasks.length} subtask${data.subtasks.length === 1 ? '' : 's'}`);
    if (data.checklists.length) parts.push('its checklists');
    if (data.comments.length) parts.push(`${data.comments.length} comment${data.comments.length === 1 ? '' : 's'}`);
    if (data.attachments.length) parts.push(`${data.attachments.length} attachment${data.attachments.length === 1 ? '' : 's'}`);
    const extra = parts.length ? `, along with ${parts.join(', ')} and any tracked time` : '';
    if (
      await confirmAction({
        title: 'Delete task?',
        message: `"${data.task.title}" will move to Trash and can be restored within 30 days, after which it's permanently deleted${extra}.`,
      })
    ) {
      deleteTask.mutate();
    }
  }

  if (isLoading || !data) {
    return (
      <div className="fixed inset-y-0 right-0 z-50 w-full max-w-lg border-l border-surface-border bg-surface p-6 shadow-2xl">
        <p className="text-sm text-slate-500">Loading…</p>
      </div>
    );
  }

  const t = data.task;
  // The currently-running entry (ended_at: null) is already shown in the
  // "Running" banner above — listing it again here would show a
  // confusing "0m" line for time that hasn't finished being tracked yet.
  const completedTimeEntries = timeEntriesData?.entries.filter((e) => e.ended_at) ?? [];

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col border-l border-surface-border bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-surface-border px-5 py-4">
          <p className="text-xs text-slate-500">{t.project_name}</p>
          <div className="flex items-center gap-3">
            <button
              onClick={handleDeleteTask}
              disabled={deleteTask.isPending}
              className="text-slate-500 hover:text-red-400 disabled:opacity-50"
              title="Delete task"
            >
              <Trash2 size={16} />
            </button>
            <button onClick={onClose} className="text-slate-500 hover:text-slate-200">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          <input
            key={t.id}
            defaultValue={t.title}
            onBlur={(e) => {
              if (e.target.value.trim() && e.target.value !== t.title) updateTask.mutate({ title: e.target.value });
            }}
            className="w-full bg-transparent text-lg font-semibold text-slate-100 focus:outline-none"
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-500">Status</label>
              <select
                value={t.status}
                onChange={(e) => updateTask.mutate({ status: e.target.value as TaskFull['status'] })}
                className="w-full rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-sm text-slate-100 capitalize"
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Priority</label>
              <select
                value={t.priority}
                onChange={(e) => updateTask.mutate({ priority: e.target.value as TaskFull['priority'] })}
                className={`w-full rounded-lg border-0 px-2 py-1.5 text-sm capitalize ${PRIORITY_STYLES[t.priority]}`}
              >
                {PRIORITY_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Assignee</label>
              <select
                value={t.assignee_id || ''}
                onChange={(e) => updateTask.mutate({ assigneeId: e.target.value || null })}
                className="w-full rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-sm text-slate-100"
              >
                <option value="">Unassigned</option>
                {usersData?.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Time Estimate</label>
              <Input
                type="number"
                placeholder="Minutes"
                defaultValue={t.time_estimate_minutes ?? ''}
                onBlur={(e) =>
                  updateTask.mutate({ timeEstimateMinutes: e.target.value ? Number(e.target.value) : null })
                }
              />
              {formatEstimate(t.time_estimate_minutes) && (
                <p className="mt-1 text-xs text-slate-600">{formatEstimate(t.time_estimate_minutes)}</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Start Date</label>
              <Input
                type="date"
                value={t.start_date?.slice(0, 10) || ''}
                onChange={(e) => updateTask.mutate({ startDate: e.target.value || null })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Due Date</label>
              <Input
                type="date"
                value={t.due_date?.slice(0, 10) || ''}
                onChange={(e) => updateTask.mutate({ dueDate: e.target.value || null })}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-500">Description</label>
            <textarea
              key={t.id}
              defaultValue={t.description || ''}
              onBlur={(e) => updateTask.mutate({ description: e.target.value })}
              rows={3}
              placeholder="Add a description…"
              className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          {/* Subtasks */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase text-slate-500">
              Subtasks {data.subtasks.length > 0 && `(${data.subtasks.filter((s) => s.status === 'done').length}/${data.subtasks.length})`}
            </p>
            <div className="space-y-1.5">
              {data.subtasks.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={s.status === 'done'}
                    onChange={(e) => toggleSubtaskDone.mutate({ id: s.id, status: e.target.checked ? 'done' : 'todo' })}
                    className="rounded"
                  />
                  <span className={s.status === 'done' ? 'text-slate-600 line-through' : 'text-slate-300'}>
                    {s.title}
                  </span>
                </label>
              ))}
            </div>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (!newSubtask.trim()) return;
                createSubtask.mutate();
              }}
              className="mt-2 flex gap-2"
            >
              <Input
                placeholder="Add subtask…"
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" variant="outline" disabled={createSubtask.isPending}>
                <Plus size={14} />
              </Button>
            </form>
          </div>

          {/* Checklists */}
          <div>
            <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-slate-500">
              <CheckSquare size={12} /> Checklists
            </p>
            <div className="space-y-3">
              {data.checklists.map((c) => (
                <div key={c.id} className="rounded-lg border border-surface-border p-2">
                  <p className="mb-1.5 text-sm text-slate-300">{c.title}</p>
                  {c.items.map((item) => (
                    <label key={item.id} className="flex items-center gap-2 py-0.5 text-xs">
                      <input
                        type="checkbox"
                        checked={item.is_done}
                        onChange={(e) => toggleChecklistItem.mutate({ itemId: item.id, isDone: e.target.checked })}
                        className="rounded"
                      />
                      <span className={item.is_done ? 'text-slate-600 line-through' : 'text-slate-400'}>
                        {item.text}
                      </span>
                    </label>
                  ))}
                  <form
                    onSubmit={(e: FormEvent) => {
                      e.preventDefault();
                      if (!newItemText[c.id]?.trim()) return;
                      addChecklistItem.mutate(c.id);
                    }}
                    className="mt-1 flex gap-1"
                  >
                    <Input
                      placeholder="Add item…"
                      value={newItemText[c.id] || ''}
                      onChange={(e) => setNewItemText((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      className="flex-1 text-xs"
                    />
                  </form>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (!newChecklistTitle.trim()) return;
                createChecklist.mutate();
              }}
              className="mt-2 flex gap-2"
            >
              <Input
                placeholder="New checklist…"
                value={newChecklistTitle}
                onChange={(e) => setNewChecklistTitle(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" variant="outline" disabled={createChecklist.isPending}>
                <Plus size={14} />
              </Button>
            </form>
          </div>

          {/* Time Tracking */}
          <div>
            <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-slate-500">
              <Timer size={12} /> Time Tracking
            </p>

            {timerRunningOnThisTask && runningTimerData?.timer ? (
              <div className="mb-2 flex items-center justify-between rounded-lg border border-accent/30 bg-accent/5 px-3 py-2">
                <span className="text-xs text-accent-hover">
                  Running — {formatEstimate(Math.max(1, Math.round((nowTick - new Date(runningTimerData.timer.started_at).getTime()) / 60000)))}
                </span>
                <Button variant="outline" onClick={() => stopTimer.mutate()} disabled={stopTimer.isPending}>
                  <Square size={12} /> Stop
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="mb-2"
                onClick={() => startTimer.mutate()}
                disabled={startTimer.isPending || !!runningTimerData?.timer}
              >
                <Play size={12} />
                {runningTimerData?.timer ? `Timer running on "${runningTimerData.timer.task_title}"` : 'Start Timer'}
              </Button>
            )}

            <div className="space-y-1.5">
              {completedTimeEntries.map((e) => (
                <div key={e.id} className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">
                    {e.user_name || 'Unknown'} — {formatEstimate(e.duration_minutes) || '0m'}
                    {!e.is_billable && <span className="ml-1 text-slate-600">(non-billable)</span>}
                    {e.note && <span className="ml-1 text-slate-600">— {e.note}</span>}
                  </span>
                  <button
                    onClick={async () => {
                      if (await confirmAction({ title: 'Delete time entry?', message: `${formatEstimate(e.duration_minutes) || '0m'} logged by ${e.user_name || 'Unknown'} will move to Trash and can be restored within 30 days, after which it's permanently deleted.` })) {
                        deleteTimeEntry.mutate(e.id);
                      }
                    }}
                    className="text-slate-600 hover:text-red-400"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
              {completedTimeEntries.length === 0 && <p className="text-xs text-slate-600">No time logged yet.</p>}
              {completedTimeEntries.length > 0 && (
                <p className="pt-1 text-xs font-medium text-slate-400">
                  Total: {formatEstimate(completedTimeEntries.reduce((sum, e) => sum + (e.duration_minutes || 0), 0))}
                </p>
              )}
            </div>

            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (!manualMinutes || Number(manualMinutes) <= 0) return;
                addManualTime.mutate();
              }}
              className="mt-2 flex flex-wrap items-center gap-2"
            >
              <Input
                type="number"
                placeholder="Minutes"
                value={manualMinutes}
                onChange={(e) => setManualMinutes(e.target.value)}
                className="w-24"
              />
              <Input
                placeholder="Note (optional)"
                value={manualNote}
                onChange={(e) => setManualNote(e.target.value)}
                className="flex-1"
              />
              <label className="flex items-center gap-1 text-xs text-slate-400">
                <input
                  type="checkbox"
                  checked={manualBillable}
                  onChange={(e) => setManualBillable(e.target.checked)}
                  className="rounded"
                />
                Billable
              </label>
              <Button type="submit" variant="outline" disabled={addManualTime.isPending}>
                <Plus size={14} /> Log
              </Button>
            </form>
          </div>

          {/* Dependencies */}
          <div>
            <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-slate-500">
              <Link2 size={12} /> Dependencies
            </p>
            {data.blockedBy.length > 0 && (
              <div className="mb-2">
                <p className="text-xs text-slate-600">Blocked by:</p>
                {data.blockedBy.map((d) => (
                  <div key={d.id} className="flex items-center justify-between text-xs text-slate-400">
                    <span>{d.title} ({d.status})</span>
                    <button
                      onClick={async () => {
                        if (await confirmAction({ title: 'Remove dependency?', message: `This task will no longer be blocked by "${d.title}".`, confirmLabel: 'Remove', danger: false })) {
                          removeDependency.mutate(d.id);
                        }
                      }}
                      className="text-slate-600 hover:text-red-400"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {data.blocking.length > 0 && (
              <div className="mb-2">
                <p className="text-xs text-slate-600">Blocking:</p>
                {data.blocking.map((d) => (
                  <p key={d.id} className="text-xs text-slate-400">{d.title} ({d.status})</p>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <select
                value={depTaskId}
                onChange={(e) => setDepTaskId(e.target.value)}
                className="flex-1 rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-xs text-slate-100"
              >
                <option value="">Select a task this is blocked by…</option>
                {projectTasksData?.tasks.filter((pt) => pt.id !== taskId).map((pt) => (
                  <option key={pt.id} value={pt.id}>
                    {pt.title}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                disabled={!depTaskId || addDependency.isPending}
                onClick={() => addDependency.mutate()}
              >
                <Plus size={14} />
              </Button>
            </div>
          </div>

          {/* Attachments */}
          <div>
            <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-slate-500">
              <Paperclip size={12} /> Attachments
            </p>
            <div className="space-y-1">
              {data.attachments.map((a) => (
                <button
                  key={a.id}
                  onClick={() => downloadFile(`/projects/tasks/attachments/${a.id}/download`, a.file_name)}
                  className="flex items-center gap-2 text-xs text-accent-hover hover:underline"
                >
                  <Paperclip size={12} /> {a.file_name}
                </button>
              ))}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadAttachment.mutate(file);
                e.target.value = '';
              }}
            />
            <Button
              type="button"
              variant="outline"
              className="mt-2"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadAttachment.isPending}
            >
              <Paperclip size={14} /> {uploadAttachment.isPending ? 'Uploading…' : 'Attach File'}
            </Button>
          </div>

          {/* Comments */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Comments</p>
            <div className="space-y-2">
              {data.comments.map((c) => (
                <div key={c.id} className="rounded-lg bg-surface-raised px-3 py-2 text-xs">
                  <p className="text-slate-300">{c.body}</p>
                  <p className="mt-1 text-slate-600">
                    {c.author_name || 'Unknown'} · {new Date(c.created_at).toLocaleString('en-IN')}
                  </p>
                </div>
              ))}
              {data.comments.length === 0 && <p className="text-xs text-slate-600">No comments yet.</p>}
            </div>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (!commentBody.trim()) return;
                addComment.mutate();
              }}
              className="mt-2 flex items-center gap-2"
            >
              <Input
                placeholder="Add a comment…"
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" disabled={addComment.isPending}>
                <Send size={14} />
              </Button>
            </form>
          </div>
        </div>
      </div>
    </>
  );
}
