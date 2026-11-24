import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Bot, Heart, MessageCircle, PhoneCall, Radio, Sparkles, Users } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';

interface Live {
  asOf: string;
  finance: {
    thisMonth: { netRevenue: number; expenses: number; profit: number; margin: number | null; gstCollected: number };
    lastMonth: { netRevenue: number; profit: number };
    growth: { revenue: number | null; expenses: number | null; profit: number | null };
    receivables: { total: number; count: number };
    cashForecast30: { net: number; expectedIn: number; expectedOut: number };
    trend: { month: string; revenue: number; expenses: number; profit: number }[];
  };
  crm: {
    funnel: { stage: string; deals: number; value: number; won: boolean; lost: boolean }[];
    openPipelineValue: number;
    winRate: number | null;
    leadToClient90d: number | null;
    leads30d: number;
    leadsGrowth: number | null;
    hot: number;
    warm: number;
    stalled: number;
    medianReplyMinutes: number | null;
    sources: { source: string; leads: number; converted: number }[];
  };
  today: { new_leads: number; messages_in: number; messages_out: number; calls: number; invoices_paid: number; tasks_due: number };
  projects: { on_track: number; at_risk: number; late: number; running: number; overdue_tasks: number };
  ai: { done: number; working: number; failed: number; approvals: number; brief: string | null; enabled: boolean | null; dry_run: boolean | null };
  marketing: {
    instagram: { account?: string; posts30d?: number; likes30d?: number; comments30d?: number; best?: { caption: string; likes: number; comments: number; permalink: string } | null; error?: string };
    content: { posted_7d: number; next_7d: number };
  };
  ads: { activeCampaigns?: number; balance?: number; spentTotal?: number; capReached?: boolean; error?: string };
  attention: { level: 'high' | 'medium' | 'low'; text: string; link: string }[];
}

const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;

function Trend({ v }: { v: number | null }) {
  if (v == null) return <span className="text-xs text-slate-500">— vs last month</span>;
  return <span className={clsx('text-xs', v >= 0 ? 'text-emerald-300' : 'text-red-300')}>{v >= 0 ? '▲' : '▼'} {Math.abs(v)}% vs last month</span>;
}

function Tile({ label, value, sub, to, tone }: { label: string; value: string | number; sub?: React.ReactNode; to?: string; tone?: string }) {
  const body = (
    <Card className={clsx('h-full p-4', to && 'transition-colors hover:border-accent/50')}>
      <div className="text-xs text-slate-400">{label}</div>
      <div className={clsx('mt-1 text-2xl font-semibold tabular-nums', tone || 'text-slate-100')}>{value}</div>
      {sub && <div className="mt-0.5">{sub}</div>}
    </Card>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

/** The owner's live command centre — every figure is calculated from real records right now. */
export function LiveDashboard() {
  const { data, isLoading, isError, dataUpdatedAt } = useQuery<Live>({
    queryKey: ['dashboard-live'],
    queryFn: async () => (await api.get('/dashboard/live')).data,
    refetchInterval: 30000,
  });
  if (isLoading) return <Card className="p-6 text-sm text-slate-400">Loading live numbers…</Card>;
  if (isError || !data) return <Card className="p-6 text-sm text-red-300">Couldn’t load the live dashboard — it will retry automatically.</Card>;
  const f = data.finance;
  const c = data.crm;
  const ig = data.marketing.instagram;
  const maxDeals = Math.max(1, ...c.funnel.map((s) => s.deals));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Live Dashboard</h1>
          <p className="text-sm text-slate-500">Every number is calculated from your real records, right now.</p>
        </div>
        <div className="flex items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">
          <Radio size={12} className="animate-pulse" /> LIVE · updated {new Date(dataUpdatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} · refreshes every 30s
        </div>
      </div>

      {data.attention.length > 0 && (
        <Card className="space-y-1.5 border-amber-500/40 p-4">
          <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-amber-200">
            <AlertTriangle size={15} /> Needs your attention
          </div>
          {data.attention.map((a) => (
            <Link key={a.text} to={a.link} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-sm hover:bg-surface-raised">
              <span className="flex items-center gap-2">
                <span className={clsx('h-2 w-2 rounded-full', a.level === 'high' ? 'bg-red-400' : a.level === 'medium' ? 'bg-amber-400' : 'bg-slate-400')} />
                <span className="text-slate-200">{a.text}</span>
              </span>
              <ArrowRight size={14} className="text-slate-500" />
            </Link>
          ))}
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Revenue this month (excl. GST)" value={inr(f.thisMonth.netRevenue)} sub={<Trend v={f.growth.revenue} />} to="/finance" />
        <Tile label="Profit this month" value={inr(f.thisMonth.profit)} sub={<span className="text-xs text-slate-400">{f.thisMonth.margin != null ? `${f.thisMonth.margin}% margin` : `spend ${inr(f.thisMonth.expenses)}`}</span>} to="/finance" tone={f.thisMonth.profit < 0 ? 'text-red-300' : undefined} />
        <Tile label="Owed to us" value={inr(f.receivables.total)} sub={<span className="text-xs text-slate-400">{f.receivables.count} unpaid invoice(s)</span>} to="/finance" />
        <Tile label="Cash next 30 days (forecast)" value={inr(f.cashForecast30.net)} sub={<span className="text-xs text-slate-400">in {inr(f.cashForecast30.expectedIn)} · out {inr(f.cashForecast30.expectedOut)}</span>} to="/finance" tone={f.cashForecast30.net < 0 ? 'text-red-300' : undefined} />
        <Tile label="Open pipeline" value={inr(c.openPipelineValue)} sub={<span className="text-xs text-slate-400">win rate {c.winRate != null ? `${c.winRate}%` : '—'}</span>} to="/crm?tab=deals" />
        <Tile
          label="New leads (30 days)"
          value={c.leads30d}
          sub={<span className="text-xs text-slate-400">{c.leadsGrowth != null ? `${c.leadsGrowth >= 0 ? '▲' : '▼'} ${Math.abs(c.leadsGrowth)}% · ` : ''}{c.hot} hot · {c.warm} warm</span>}
          to="/crm"
        />
        <Tile label="Lead → client (90 days)" value={c.leadToClient90d != null ? `${c.leadToClient90d}%` : '—'} sub={<span className="text-xs text-slate-400">reply time {c.medianReplyMinutes != null ? `${c.medianReplyMinutes} min` : '—'}</span>} to="/crm" />
        <Tile label="Projects" value={`${data.projects.running} running`} sub={<span className={clsx('text-xs', data.projects.late || data.projects.at_risk ? 'text-amber-300' : 'text-slate-400')}>{data.projects.late} late · {data.projects.at_risk} at risk · {data.projects.overdue_tasks} overdue tasks</span>} to="/projects" />
      </div>

      <Card className="p-4">
        <div className="mb-2 text-sm font-semibold text-slate-200">Today</div>
        <div className="grid grid-cols-3 gap-3 text-center sm:grid-cols-6">
          {[
            ['New leads', data.today.new_leads, Users],
            ['WhatsApp in', data.today.messages_in, MessageCircle],
            ['WhatsApp out', data.today.messages_out, MessageCircle],
            ['AI sales calls', data.today.calls, PhoneCall],
            ['Invoices paid', data.today.invoices_paid, Sparkles],
            ['Tasks due', data.today.tasks_due, Sparkles],
          ].map(([label, n, Icon]) => {
            const I = Icon as typeof Users;
            return (
              <div key={label as string} className="rounded-lg bg-surface-raised p-2">
                <I size={14} className="mx-auto text-slate-500" />
                <div className="text-lg font-semibold tabular-nums text-slate-100">{n as number}</div>
                <div className="text-[11px] text-slate-500">{label as string}</div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <div className="mb-2 text-sm font-semibold text-slate-200">Revenue, spend & profit — last 6 months</div>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={f.trend}>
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
        <Card className="space-y-2 p-4">
          <div className="text-sm font-semibold text-slate-200">Sales pipeline</div>
          {c.funnel.map((s) => (
            <div key={s.stage}>
              <div className="flex justify-between text-xs">
                <span className={s.won ? 'text-emerald-300' : s.lost ? 'text-red-300' : 'text-slate-300'}>{s.stage}</span>
                <span className="text-slate-400">
                  {s.deals} · {inr(s.value)}
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded bg-surface-raised">
                <div className={clsx('h-1.5 rounded', s.won ? 'bg-emerald-500' : s.lost ? 'bg-red-500/70' : 'bg-accent')} style={{ width: `${(s.deals / maxDeals) * 100}%` }} />
              </div>
            </div>
          ))}
          <div className="pt-1 text-xs text-slate-500">Top source: {c.sources[0] ? `${c.sources[0].source} (${c.sources[0].leads})` : '—'}</div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Link to="/ai-company">
          <Card className="h-full space-y-2 p-4 transition-colors hover:border-accent/50">
            <div className="flex items-center justify-between text-sm font-semibold text-slate-200">
              <span className="flex items-center gap-2">
                <Bot size={15} className="text-accent-hover" /> AI Company today
              </span>
              <span className={clsx('rounded-full px-2 py-0.5 text-xs', data.ai.enabled === false ? 'bg-slate-500/20 text-slate-400' : data.ai.dry_run ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300')}>
                {data.ai.enabled === false ? 'OFF' : data.ai.dry_run ? 'Dry run' : 'LIVE'}
              </span>
            </div>
            <div className="flex gap-4 text-sm">
              <span className="text-emerald-300">{data.ai.done} done</span>
              <span className="text-sky-300">{data.ai.working} working</span>
              <span className={data.ai.failed ? 'text-red-300' : 'text-slate-500'}>{data.ai.failed} failed</span>
              <span className={data.ai.approvals ? 'text-amber-300' : 'text-slate-500'}>{data.ai.approvals} need OK</span>
            </div>
            {data.ai.brief && <p className="line-clamp-4 text-xs text-slate-400">{data.ai.brief}</p>}
          </Card>
        </Link>
        <Link to="/growth?section=marketing">
          <Card className="h-full space-y-2 p-4 transition-colors hover:border-accent/50">
            <div className="text-sm font-semibold text-slate-200">Marketing (30 days)</div>
            {ig.error ? (
              <p className="text-xs text-amber-300">Instagram: {ig.error}</p>
            ) : (
              <div className="flex gap-4 text-sm text-slate-200">
                <span>{ig.posts30d} posts</span>
                <span className="flex items-center gap-1">
                  <Heart size={13} /> {ig.likes30d}
                </span>
                <span className="flex items-center gap-1">
                  <MessageCircle size={13} /> {ig.comments30d}
                </span>
              </div>
            )}
            <div className="text-xs text-slate-400">
              {data.marketing.content.posted_7d} posted this week · {data.marketing.content.next_7d} scheduled next 7 days
            </div>
            {ig.best && <p className="line-clamp-2 text-xs text-slate-500">Best post: “{ig.best.caption}” — {ig.best.likes}♥ {ig.best.comments}💬</p>}
          </Card>
        </Link>
        <Link to="/crm?tab=meta&sub=manage">
          <Card className="h-full space-y-2 p-4 transition-colors hover:border-accent/50">
            <div className="text-sm font-semibold text-slate-200">Meta ads</div>
            {data.ads.error ? (
              <p className="text-xs text-amber-300">{data.ads.error}</p>
            ) : (
              <>
                <div className="text-sm text-slate-200">{data.ads.activeCampaigns ?? 0} active campaign(s)</div>
                <div className={clsx('text-xs', data.ads.capReached ? 'text-red-300' : 'text-slate-400')}>
                  {data.ads.capReached ? 'Stopped — no funds / spend limit reached' : `Balance ${inr(data.ads.balance || 0)}`}
                  {data.ads.spentTotal != null && ` · lifetime spend ${inr(data.ads.spentTotal)}`}
                </div>
              </>
            )}
          </Card>
        </Link>
      </div>
    </div>
  );
}
