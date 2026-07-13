import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';

interface Project {
  id: string;
  name: string;
  status: string;
  client_name: string | null;
  task_count: string;
  done_task_count: string;
}

const COLUMNS = ['planning', 'active', 'on_hold', 'completed'] as const;
const COLUMN_LABELS: Record<(typeof COLUMNS)[number], string> = {
  planning: 'Planning',
  active: 'Active',
  on_hold: 'On Hold',
  completed: 'Completed',
};

export function ProjectsPage() {
  const { data, isLoading } = useQuery<{ projects: Project[] }>({
    queryKey: ['projects'],
    queryFn: async () => (await api.get('/projects')).data,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Projects</h1>
        <p className="text-sm text-slate-500">Kanban view across every active engagement.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        {COLUMNS.map((status) => {
          const items = data?.projects.filter((p) => p.status === status) ?? [];
          return (
            <div key={status}>
              <p className="mb-2 text-xs font-semibold uppercase text-slate-500">
                {COLUMN_LABELS[status]} ({items.length})
              </p>
              <div className="space-y-3">
                {isLoading && <Card className="text-sm text-slate-500">Loading…</Card>}
                {items.map((p) => (
                  <Card key={p.id}>
                    <p className="text-sm font-medium text-slate-200">{p.name}</p>
                    <p className="mt-1 text-xs text-slate-500">{p.client_name || 'No client linked'}</p>
                    <p className="mt-2 text-xs text-accent-hover">
                      {p.done_task_count}/{p.task_count} tasks done
                    </p>
                  </Card>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
