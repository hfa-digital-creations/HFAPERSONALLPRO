import { Fragment, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';

interface TimelineTask {
  id: string;
  title: string;
  status: 'todo' | 'in_progress' | 'review' | 'done';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  start_date: string | null;
  due_date: string | null;
  assignee_name: string | null;
}

interface Dependency {
  task_id: string;
  depends_on_task_id: string;
}

const STATUS_BAR_STYLES: Record<TimelineTask['status'], string> = {
  todo: 'bg-slate-500',
  in_progress: 'bg-sky-500',
  review: 'bg-amber-500',
  done: 'bg-emerald-500',
};

function toDay(dateStr: string) {
  const d = new Date(dateStr);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function dayDiff(a: Date, b: Date) {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

interface TimelineViewProps {
  projectId: string;
}

export function TimelineView({ projectId }: TimelineViewProps) {
  const { data, isLoading } = useQuery<{ tasks: TimelineTask[]; dependencies: Dependency[] }>({
    queryKey: ['timeline', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/timeline`)).data,
  });

  const scheduled = useMemo(
    () => (data?.tasks ?? []).filter((t) => t.start_date && t.due_date),
    [data]
  );
  const unscheduled = useMemo(() => (data?.tasks ?? []).filter((t) => !t.start_date || !t.due_date), [data]);

  const { rangeStart, dayCount, conflictIds } = useMemo(() => {
    if (scheduled.length === 0) return { rangeStart: null as Date | null, dayCount: 0, conflictIds: new Set<string>() };

    const starts = scheduled.map((t) => toDay(t.start_date!));
    const ends = scheduled.map((t) => toDay(t.due_date!));
    const minStart = new Date(Math.min(...starts.map((d) => d.getTime())));
    const maxEnd = new Date(Math.max(...ends.map((d) => d.getTime())));
    const days = dayDiff(minStart, maxEnd) + 2; // +1 inclusive, +1 padding column

    // A real, computed conflict: this task starts before a task it depends
    // on has finished. Not decorative — derived from Phase 14's actual
    // task_dependencies data.
    const byId = new Map(scheduled.map((t) => [t.id, t]));
    const conflicts = new Set<string>();
    for (const dep of data?.dependencies ?? []) {
      const task = byId.get(dep.task_id);
      const dependsOn = byId.get(dep.depends_on_task_id);
      if (!task || !dependsOn) continue;
      if (toDay(task.start_date!) < toDay(dependsOn.due_date!)) {
        conflicts.add(task.id);
      }
    }

    return { rangeStart: minStart, dayCount: days, conflictIds: conflicts };
  }, [scheduled, data?.dependencies]);

  if (isLoading) return <p className="text-sm text-slate-500">Loading…</p>;

  if (scheduled.length === 0) {
    return (
      <Card>
        <p className="text-sm text-slate-500">
          No tasks have both a start date and a due date yet — the timeline needs both to plot a bar. Set dates in
          the Task Detail Drawer to see them here.
        </p>
      </Card>
    );
  }

  const todayOffset = rangeStart ? dayDiff(rangeStart, toDay(new Date().toISOString())) : -1;

  return (
    <div className="space-y-4">
      <Card className="overflow-x-auto p-4">
        <div
          className="grid gap-y-2"
          style={{ gridTemplateColumns: `160px repeat(${dayCount}, 28px)`, minWidth: 160 + dayCount * 28 }}
        >
          <div style={{ gridRow: 1 }} />
          {Array.from({ length: dayCount }).map((_, i) => {
            const date = new Date(rangeStart!);
            date.setDate(date.getDate() + i);
            const isToday = i === todayOffset;
            return (
              <div
                key={i}
                style={{ gridRow: 1 }}
                className={`text-center text-[10px] ${isToday ? 'font-semibold text-accent-hover' : 'text-slate-600'}`}
              >
                {date.getDate()}
              </div>
            );
          })}

          {scheduled.map((t, rowIndex) => {
            const startOffset = dayDiff(rangeStart!, toDay(t.start_date!));
            const span = Math.max(1, dayDiff(toDay(t.start_date!), toDay(t.due_date!)) + 1);
            const hasConflict = conflictIds.has(t.id);
            const gridRow = rowIndex + 2; // row 1 is the date header
            return (
              <Fragment key={t.id}>
                <div style={{ gridRow }} className="flex items-center gap-1 truncate text-xs text-slate-300">
                  {hasConflict && <AlertTriangle size={11} className="shrink-0 text-red-400" />}
                  <span className="truncate">{t.title}</span>
                </div>
                <div
                  style={{ gridRow, gridColumn: `${2 + startOffset} / span ${span}` }}
                  className={`h-4 rounded ${hasConflict ? 'ring-2 ring-red-500' : ''} ${STATUS_BAR_STYLES[t.status]}`}
                  title={`${t.title}: ${new Date(t.start_date!).toLocaleDateString('en-IN')} – ${new Date(t.due_date!).toLocaleDateString('en-IN')}${hasConflict ? ' — starts before a dependency finishes' : ''}`}
                />
              </Fragment>
            );
          })}
        </div>
      </Card>

      {conflictIds.size > 0 && (
        <p className="flex items-center gap-1 text-xs text-red-400">
          <AlertTriangle size={12} /> {conflictIds.size} task{conflictIds.size > 1 ? 's' : ''} start before a
          dependency finishes — hover the bar for details.
        </p>
      )}

      {unscheduled.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Not Scheduled ({unscheduled.length})</p>
          <div className="flex flex-wrap gap-2">
            {unscheduled.map((t) => (
              <span key={t.id} className="rounded-lg border border-surface-border bg-surface-raised px-3 py-1.5 text-xs text-slate-400">
                {t.title}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
