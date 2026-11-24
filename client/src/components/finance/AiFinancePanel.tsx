import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bot, FileText, Play } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { useAuthStore } from '@/store/auth.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface Period {
  revenue: number;
  netRevenue: number;
  gstCollected: number;
  invoicesPaid: number;
  expenses: number;
  profit: number;
  margin: number | null;
}

interface FinanceAi {
  metrics: {
    asOf: string;
    thisMonth: Period;
    lastMonth: Period;
    growth: { revenue: number | null; expenses: number | null; profit: number | null };
    receivables: { count: number; total: number; aging: { notDue: number; days1to30: number; days31to60: number; days60plus: number } };
    cashForecast30: { expectedIn: number; expectedOut: number; net: number };
    pipeline: { openDeals: number; openValue: number; weightedValue: number };
    topClients: { id: string; name: string; revenue: number }[];
    trend: { month: string; revenue: number; expenses: number; profit: number }[];
  };
  alerts: string[];
  reports: { id: string; kind: string; commentary: string; created_at: string }[];
  lastCheck: { books: { markedOverdue?: string[]; reconciled?: string[]; recategorized?: string[] } | null; created_at: string } | null;
}

const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;

function Delta({ v }: { v: number | null }) {
  if (v == null) return <span className="text-xs text-slate-500">no data last month</span>;
  return <span className={clsx('text-xs', v >= 0 ? 'text-emerald-300' : 'text-red-300')}>{v >= 0 ? '▲' : '▼'} {Math.abs(v)}% vs last month</span>;
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: React.ReactNode }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="mt-1 text-xl font-semibold text-slate-100">{value}</div>
      {sub && <div className="mt-0.5">{sub}</div>}
    </Card>
  );
}

/** The AI Finance Manager's live view: calculated numbers, alerts and CFO reports. */
export function AiFinancePanel() {
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);
  const isAdmin = role === 'admin' || role === 'owner' || role === 'super_admin';
  const { data, isLoading } = useQuery<FinanceAi>({ queryKey: ['finance-ai'], queryFn: async () => (await api.get('/finance/ai')).data, refetchInterval: 60000 });
  const run = useMutation({
    mutationFn: async (kind?: string) => (await api.post('/finance/ai/run', kind ? { kind } : {})).data,
    onSuccess: () => {
      toast.success('The AI Finance Manager is on it — results appear here in a minute.');
      setTimeout(() => qc.invalidateQueries({ queryKey: ['finance-ai'] }), 30000);
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Could not start'),
  });
  if (isLoading || !data) return <Card className="p-5 text-sm text-slate-400">Loading AI finance view…</Card>;
  const m = data.metrics;
  const aging = m.receivables.aging;
  const agingRows = [
    ['Not due yet', aging.notDue, 'bg-emerald-500'],
    ['1–30 days late', aging.days1to30, 'bg-amber-500'],
    ['31–60 days late', aging.days31to60, 'bg-orange-500'],
    ['60+ days late', aging.days60plus, 'bg-red-500'],
  ] as const;
  const maxAging = Math.max(1, ...agingRows.map((r) => r[1]));
  const books = data.lastCheck?.books;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bot size={18} className="text-accent-hover" />
          <div>
            <div className="font-medium text-slate-100">AI Finance Manager</div>
            <div className="text-xs text-slate-500">
              Live from your invoices, payments and expenses · updated {new Date(m.asOf).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              {data.lastCheck && ` · books last checked ${new Date(data.lastCheck.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`}
            </div>
          </div>
        </div>
        {isAdmin && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => run.mutate(undefined)} disabled={run.isPending}>
              <Play size={14} /> Check books now
            </Button>
            <Button onClick={() => run.mutate('weekly')} disabled={run.isPending}>
              <FileText size={14} /> CFO report now
            </Button>
          </div>
        )}
      </div>

      {data.alerts.length > 0 && (
        <Card className="space-y-1 border-amber-500/40 p-4">
          {data.alerts.map((a) => (
            <div key={a} className="flex items-start gap-2 text-sm text-amber-200">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {a}
            </div>
          ))}
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Revenue this month (excl. GST)" value={inr(m.thisMonth.netRevenue)} sub={<Delta v={m.growth.revenue} />} />
        <Kpi label="Spend this month" value={inr(m.thisMonth.expenses)} sub={<Delta v={m.growth.expenses} />} />
        <Kpi
          label="Profit this month"
          value={inr(m.thisMonth.profit)}
          sub={<span className="text-xs text-slate-400">{m.thisMonth.margin != null ? `${m.thisMonth.margin}% margin` : 'no revenue yet'}</span>}
        />
        <Kpi label="GST collected (set aside)" value={inr(m.thisMonth.gstCollected)} sub={<span className="text-xs text-slate-400">{m.thisMonth.invoicesPaid} invoice(s) paid</span>} />
        <Kpi label="Owed to us" value={inr(m.receivables.total)} sub={<span className="text-xs text-slate-400">{m.receivables.count} unpaid invoice(s)</span>} />
        <Kpi
          label="Next 30 days cash (forecast)"
          value={inr(m.cashForecast30.net)}
          sub={<span className="text-xs text-slate-400">in ~{inr(m.cashForecast30.expectedIn)} · out ~{inr(m.cashForecast30.expectedOut)}</span>}
        />
        <Kpi label="Open pipeline" value={inr(m.pipeline.openValue)} sub={<span className="text-xs text-slate-400">{m.pipeline.openDeals} deal(s) · weighted {inr(m.pipeline.weightedValue)}</span>} />
        <Kpi label="Last month profit" value={inr(m.lastMonth.profit)} sub={<span className="text-xs text-slate-400">revenue {inr(m.lastMonth.netRevenue)}</span>} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Last 6 months — revenue, spend, profit</h2>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={m.trend}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-chart-grid)" />
              <XAxis dataKey="month" stroke="#64748b" fontSize={12} />
              <YAxis stroke="#64748b" fontSize={12} />
              <Tooltip formatter={(v: number) => inr(v)} />
              <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#22c55e" fill="#22c55e" fillOpacity={0.15} />
              <Area type="monotone" dataKey="expenses" name="Spend" stroke="#f97316" fill="#f97316" fillOpacity={0.12} />
              <Area type="monotone" dataKey="profit" name="Profit" stroke="#a855f7" fill="#a855f7" fillOpacity={0.12} />
            </AreaChart>
          </ResponsiveContainer>
        </Card>
        <Card className="space-y-3 p-4">
          <h2 className="text-sm font-semibold text-slate-200">Money owed — how late</h2>
          {agingRows.map(([label, value, color]) => (
            <div key={label}>
              <div className="flex justify-between text-xs text-slate-400">
                <span>{label}</span>
                <span className="text-slate-200">{inr(value)}</span>
              </div>
              <div className="mt-1 h-2 rounded bg-surface-raised">
                <div className={clsx('h-2 rounded', color)} style={{ width: `${(value / maxAging) * 100}%` }} />
              </div>
            </div>
          ))}
          <h2 className="pt-2 text-sm font-semibold text-slate-200">Top clients (90 days)</h2>
          {m.topClients.length ? (
            m.topClients.map((c) => (
              <div key={c.id} className="flex justify-between text-xs">
                <span className="text-slate-300">{c.name}</span>
                <span className="text-slate-200">{inr(c.revenue)}</span>
              </div>
            ))
          ) : (
            <p className="text-xs text-slate-500">No paid invoices in the last 90 days.</p>
          )}
        </Card>
      </div>

      {(data.reports[0] || books) && (
        <div className="grid gap-4 lg:grid-cols-3">
          {data.reports[0] && (
            <Card className="p-4 lg:col-span-2">
              <h2 className="mb-2 text-sm font-semibold text-slate-200">
                Latest CFO report ({data.reports[0].kind}) · {new Date(data.reports[0].created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
              </h2>
              <div className="whitespace-pre-wrap text-sm text-slate-300">{data.reports[0].commentary}</div>
            </Card>
          )}
          {books && (
            <Card className="space-y-1 p-4 text-xs text-slate-400">
              <h2 className="mb-1 text-sm font-semibold text-slate-200">What the AI fixed in the books</h2>
              <div>Marked overdue: {books.markedOverdue?.length ? books.markedOverdue.join(', ') : 'none'}</div>
              <div>Payments reconciled: {books.reconciled?.length ? books.reconciled.join(', ') : 'none'}</div>
              <div>Expenses categorised: {books.recategorized?.length ? books.recategorized.join('; ') : 'none'}</div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
