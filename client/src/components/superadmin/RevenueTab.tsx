import { useQuery } from '@tanstack/react-query';
import { IndianRupee, TrendingUp, Building2, CreditCard } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';

interface RevenueSummary {
  total: number;
  chargeCount: number;
  byOrganization: { id: string; name: string; total: number }[];
  byPlan: { id: string; name: string; total: number }[];
  monthlyTrend: { month: string; total: number }[];
}

function money(value: number) {
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function RevenueTab() {
  const { data, isLoading } = useQuery<RevenueSummary>({
    queryKey: ['revenue-summary'],
    queryFn: async () => (await api.get('/revenue/summary')).data,
  });

  if (isLoading) return <p className="text-sm text-slate-500">Loading…</p>;
  const summary = data;
  if (!summary) return null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <div className="flex items-center gap-2 text-slate-400">
            <IndianRupee size={14} /> <span className="text-xs">Total Platform Revenue</span>
          </div>
          <p className="mt-1 text-2xl font-semibold text-slate-100">{money(summary.total)}</p>
        </Card>
        <Card>
          <div className="flex items-center gap-2 text-slate-400">
            <CreditCard size={14} /> <span className="text-xs">Subscription Charges</span>
          </div>
          <p className="mt-1 text-2xl font-semibold text-slate-100">{summary.chargeCount}</p>
        </Card>
        <Card>
          <div className="flex items-center gap-2 text-slate-400">
            <Building2 size={14} /> <span className="text-xs">Paying Organizations</span>
          </div>
          <p className="mt-1 text-2xl font-semibold text-slate-100">{summary.byOrganization.length}</p>
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
          <TrendingUp size={14} className="text-orange-400" /> Monthly Trend
        </h2>
        {summary.monthlyTrend.length > 0 ? (
          <div className="space-y-1.5">
            {summary.monthlyTrend.map((m) => (
              <div key={m.month} className="flex items-center gap-3 text-sm">
                <span className="w-20 text-slate-400">{m.month}</span>
                <div className="h-2 flex-1 rounded-full bg-surface-raised">
                  <div
                    className="h-2 rounded-full bg-accent"
                    style={{ width: `${Math.max(4, (m.total / Math.max(...summary.monthlyTrend.map((x) => x.total), 1)) * 100)}%` }}
                  />
                </div>
                <span className="w-24 text-right text-slate-300">{money(m.total)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No revenue recorded yet.</p>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Revenue by Organization</h2>
          {summary.byOrganization.length > 0 ? (
            <ul className="space-y-2">
              {summary.byOrganization.map((o) => (
                <li key={o.id} className="flex items-center justify-between text-sm">
                  <span className="text-slate-300">{o.name}</span>
                  <span className="text-slate-100">{money(o.total)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No paying organizations yet.</p>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Revenue by Plan</h2>
          {summary.byPlan.length > 0 ? (
            <ul className="space-y-2">
              {summary.byPlan.map((p) => (
                <li key={p.id} className="flex items-center justify-between text-sm">
                  <span className="text-slate-300">{p.name}</span>
                  <span className="text-slate-100">{money(p.total)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No plan revenue yet.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
