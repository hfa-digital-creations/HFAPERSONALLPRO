import { CheckSquare } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import type { Task } from './taskTypes';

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

interface TaskBoardViewProps {
  tasks: Task[];
  onTaskClick: (id: string) => void;
  onStatusChange: (taskId: string, status: Task['status']) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
}

export function TaskBoardView({ tasks, onTaskClick, onStatusChange, selectedIds, onToggleSelect }: TaskBoardViewProps) {
  return (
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
                if (taskId) onStatusChange(taskId, status);
              }}
            >
              {items.map((t) => (
                <Card
                  key={t.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/task-id', t.id)}
                  onClick={() => onTaskClick(t.id)}
                  className="cursor-grab active:cursor-grabbing hover:border-accent/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(t.id)}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSelect(t.id);
                        }}
                        onChange={() => {}}
                        className="cursor-pointer accent-accent"
                        aria-label={`Select ${t.title}`}
                      />
                      <p className="text-sm text-slate-200">{t.title}</p>
                    </div>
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
  );
}
