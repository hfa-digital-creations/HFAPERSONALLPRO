import { Briefcase, ListChecks, Receipt, Search, TrendingUp } from 'lucide-react';
import type { ToolResult } from '@/store/aiChat.store';

function money(value: string | number) {
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

function CardShell({ icon: Icon, title, children }: { icon: typeof Briefcase; title: string; children: React.ReactNode }) {
  return (
    <div className="mt-2 rounded-lg border border-surface-border bg-surface-raised/60 p-2.5 text-xs">
      <div className="mb-1.5 flex items-center gap-1.5 text-slate-400">
        <Icon size={12} />
        <span className="font-medium uppercase tracking-wide">{title}</span>
      </div>
      {children}
    </div>
  );
}

interface DealListMeta {
  kind: 'deal_list';
  deals: { title: string; value: string; stage_name: string }[];
}
interface TaskListMeta {
  kind: 'task_list';
  tasks: { title: string; due_date: string; project_name: string }[];
}
interface ProjectProgressMeta {
  kind: 'project_progress';
  projects: { id: string; name: string; status: string; task_count: number; done_count: number }[];
}
interface InvoiceSummaryMeta {
  kind: 'invoice_summary';
  count: number;
  total: number;
}
interface SearchResultsMeta {
  kind: 'search_results';
  results: { type: string; id: string; label: string; detail?: string }[];
}

// Only tool handlers that opt into a `meta.kind` discriminator render a
// card — everything else (e.g. create_task's bare {taskId, projectId}
// references, navigate_to's {navigate}) renders nothing here rather than
// dumping raw IDs, which would read as noise, not a useful card.
export function ToolResultCard({ result }: { result: ToolResult }) {
  const meta = result.meta;
  if (!meta || typeof meta.kind !== 'string') return null;

  switch (meta.kind) {
    case 'deal_list': {
      const { deals } = meta as unknown as DealListMeta;
      return (
        <CardShell icon={TrendingUp} title="Open Deals">
          <div className="space-y-1">
            {deals.slice(0, 5).map((d, i) => (
              <div key={i} className="flex items-center justify-between text-slate-300">
                <span className="truncate">{d.title}</span>
                <span className="shrink-0 text-slate-500">
                  {d.stage_name} · {money(d.value)}
                </span>
              </div>
            ))}
          </div>
        </CardShell>
      );
    }
    case 'task_list': {
      const { tasks } = meta as unknown as TaskListMeta;
      return (
        <CardShell icon={ListChecks} title="Overdue Tasks">
          <div className="space-y-1">
            {tasks.slice(0, 5).map((t, i) => (
              <div key={i} className="flex items-center justify-between text-slate-300">
                <span className="truncate">{t.title}</span>
                <span className="shrink-0 text-slate-500">{t.project_name}</span>
              </div>
            ))}
          </div>
        </CardShell>
      );
    }
    case 'project_progress': {
      const { projects } = meta as unknown as ProjectProgressMeta;
      return (
        <CardShell icon={Briefcase} title="Project Progress">
          <div className="space-y-1.5">
            {projects.slice(0, 5).map((p) => {
              const pct = p.task_count > 0 ? Math.round((p.done_count / p.task_count) * 100) : 0;
              return (
                <div key={p.id}>
                  <div className="flex items-center justify-between text-slate-300">
                    <span className="truncate">{p.name}</span>
                    <span className="shrink-0 text-slate-500">
                      {p.done_count}/{p.task_count}
                    </span>
                  </div>
                  <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-surface-border">
                    <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </CardShell>
      );
    }
    case 'invoice_summary': {
      const { count, total } = meta as unknown as InvoiceSummaryMeta;
      return (
        <CardShell icon={Receipt} title="Pending Invoices">
          <p className="text-slate-300">
            {count} invoice{count === 1 ? '' : 's'} · {money(total)}
          </p>
        </CardShell>
      );
    }
    case 'search_results': {
      const { results } = meta as unknown as SearchResultsMeta;
      return (
        <CardShell icon={Search} title="Search Results">
          <div className="space-y-1">
            {results.slice(0, 5).map((r, i) => (
              <div key={i} className="flex items-center justify-between text-slate-300">
                <span className="truncate">
                  <span className="text-slate-600">[{r.type}]</span> {r.label}
                </span>
                {r.detail && <span className="shrink-0 text-slate-500">{r.detail}</span>}
              </div>
            ))}
          </div>
        </CardShell>
      );
    }
    default:
      return null;
  }
}
