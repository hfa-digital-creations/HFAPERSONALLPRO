import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import type { Task } from './taskTypes';

const PRIORITY_DOT: Record<Task['priority'], string> = {
  low: 'bg-slate-400',
  medium: 'bg-sky-400',
  high: 'bg-amber-400',
  urgent: 'bg-red-400',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

interface TaskCalendarViewProps {
  tasks: Task[];
  onTaskClick: (id: string) => void;
}

export function TaskCalendarView({ tasks, onTaskClick }: TaskCalendarViewProps) {
  const [cursor, setCursor] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));

  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.due_date) continue;
      const key = t.due_date.slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    }
    return map;
  }, [tasks]);

  const undated = tasks.filter((t) => !t.due_date);

  const monthLabel = cursor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const firstOfMonth = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const startOffset = firstOfMonth.getDay();
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const todayKey = toDateKey(new Date());

  const cells: (Date | null)[] = [
    ...Array.from({ length: startOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(cursor.getFullYear(), cursor.getMonth(), i + 1)),
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-200">{monthLabel}</p>
        <div className="flex gap-1">
          <Button variant="outline" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}>
            <ChevronLeft size={14} />
          </Button>
          <Button variant="outline" onClick={() => setCursor(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
            Today
          </Button>
          <Button variant="outline" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}>
            <ChevronRight size={14} />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-2">
        {WEEKDAYS.map((d) => (
          <p key={d} className="text-center text-xs font-semibold uppercase text-slate-500">
            {d}
          </p>
        ))}
        {cells.map((date, i) => {
          if (!date) return <div key={`empty-${i}`} />;
          const key = toDateKey(date);
          const dayTasks = tasksByDate.get(key) || [];
          const isToday = key === todayKey;
          return (
            <Card
              key={key}
              className={`min-h-[90px] p-2 ${isToday ? 'border-accent/50' : ''}`}
            >
              <p className={`mb-1 text-xs ${isToday ? 'font-semibold text-accent-hover' : 'text-slate-500'}`}>
                {date.getDate()}
              </p>
              <div className="space-y-1">
                {dayTasks.slice(0, 3).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => onTaskClick(t.id)}
                    className="flex w-full items-center gap-1 truncate rounded bg-surface px-1.5 py-0.5 text-left text-[11px] text-slate-300 hover:bg-surface-border"
                  >
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${PRIORITY_DOT[t.priority]}`} />
                    <span className="truncate">{t.title}</span>
                  </button>
                ))}
                {dayTasks.length > 3 && (
                  <p className="text-[10px] text-slate-600">+{dayTasks.length - 3} more</p>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {undated.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase text-slate-500">No Due Date ({undated.length})</p>
          <div className="flex flex-wrap gap-2">
            {undated.map((t) => (
              <button
                key={t.id}
                onClick={() => onTaskClick(t.id)}
                className="rounded-lg border border-surface-border bg-surface-raised px-3 py-1.5 text-xs text-slate-300 hover:border-accent/40"
              >
                {t.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
