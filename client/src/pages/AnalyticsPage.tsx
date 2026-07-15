import { useQuery } from '@tanstack/react-query';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';

const COLORS = ['#f97316', '#f59e0b', '#ea580c', '#fdba74', '#ca8a04', '#b45309'];

interface FinanceSummary {
  monthlyRevenue: { month: string; total: string }[];
}

interface Project {
  id: string;
  status: string;
}

interface Invoice {
  id: string;
  status: string;
}

function groupByStatus<T extends { status: string }>(items: T[]) {
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item.status, (counts.get(item.status) || 0) + 1);
  }
  return Array.from(counts.entries()).map(([status, count]) => ({ name: status, value: count }));
}

export function AnalyticsPage() {
  const { data: finance } = useQuery<FinanceSummary>({
    queryKey: ['finance-summary'],
    queryFn: async () => (await api.get('/finance/summary')).data,
  });
  const { data: projectsData } = useQuery<{ projects: Project[] }>({
    queryKey: ['projects'],
    queryFn: async () => (await api.get('/projects')).data,
  });
  const { data: invoicesData } = useQuery<{ invoices: Invoice[] }>({
    queryKey: ['invoices'],
    queryFn: async () => (await api.get('/invoices')).data,
  });

  const revenueData = (finance?.monthlyRevenue || []).map((m) => ({ month: m.month, revenue: Number(m.total) }));
  const projectStatusData = groupByStatus(projectsData?.projects || []);
  const invoiceStatusData = groupByStatus(invoicesData?.invoices || []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Analytics</h1>
        <p className="text-sm text-slate-500">Revenue trends and portfolio health, computed from live data.</p>
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Revenue (last 6 months)</h2>
        {revenueData.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">No paid invoices yet.</p>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={revenueData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-chart-grid)" />
              <XAxis dataKey="month" stroke="#64748b" fontSize={12} />
              <YAxis stroke="#64748b" fontSize={12} />
              <Tooltip contentStyle={{ background: 'var(--color-chart-tooltip-bg)', border: '1px solid var(--color-chart-tooltip-border)', borderRadius: 8 }} />
              <Line type="monotone" dataKey="revenue" stroke="#f97316" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Projects by status</h2>
          {projectStatusData.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No projects yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={projectStatusData} dataKey="value" nameKey="name" outerRadius={80} label>
                  {projectStatusData.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Legend />
                <Tooltip contentStyle={{ background: 'var(--color-chart-tooltip-bg)', border: '1px solid var(--color-chart-tooltip-border)', borderRadius: 8 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Invoices by status</h2>
          {invoiceStatusData.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No invoices yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={invoiceStatusData} dataKey="value" nameKey="name" outerRadius={80} label>
                  {invoiceStatusData.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Legend />
                <Tooltip contentStyle={{ background: 'var(--color-chart-tooltip-bg)', border: '1px solid var(--color-chart-tooltip-border)', borderRadius: 8 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>
    </div>
  );
}
