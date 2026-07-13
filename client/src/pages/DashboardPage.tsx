import { useQuery } from '@tanstack/react-query';
import { Wallet, Clock3, KanbanSquare, AlertCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { StatCard } from '@/components/dashboard/StatCard';
import { Card } from '@/components/ui/Card';

interface DashboardSummary {
  revenue: number;
  pendingPayments: { total: number; count: number };
  todaysMeetings: number;
  activeProjects: number;
  notifications: { id: string; title: string; body: string | null; created_at: string }[];
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
    value
  );
}

export function DashboardPage() {
  const { data, isLoading } = useQuery<DashboardSummary>({
    queryKey: ['dashboard-summary'],
    queryFn: async () => (await api.get('/dashboard/summary')).data,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">CEO Dashboard</h1>
        <p className="text-sm text-slate-500">Everything about HFA Digital Creations, in one place.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Revenue" value={isLoading ? '…' : formatCurrency(data?.revenue ?? 0)} icon={Wallet} />
        <StatCard
          label="Pending Payments"
          value={isLoading ? '…' : formatCurrency(data?.pendingPayments.total ?? 0)}
          hint={data ? `${data.pendingPayments.count} invoices` : undefined}
          icon={AlertCircle}
        />
        <StatCard
          label="Today's Meetings"
          value={isLoading ? '…' : String(data?.todaysMeetings ?? 0)}
          icon={Clock3}
        />
        <StatCard
          label="Active Projects"
          value={isLoading ? '…' : String(data?.activeProjects ?? 0)}
          icon={KanbanSquare}
        />
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Recent Notifications</h2>
        {data?.notifications.length ? (
          <ul className="space-y-2">
            {data.notifications.map((n) => (
              <li key={n.id} className="rounded-lg border border-surface-border px-3 py-2 text-sm">
                <p className="text-slate-200">{n.title}</p>
                {n.body && <p className="text-xs text-slate-500">{n.body}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No notifications yet.</p>
        )}
      </Card>
    </div>
  );
}
