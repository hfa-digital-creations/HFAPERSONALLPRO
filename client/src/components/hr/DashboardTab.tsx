import { useMemo } from 'react';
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
import { Users, UserCheck, Clock, CalendarDays, Briefcase, Wallet, TrendingDown, Cake, Award, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { StatCard } from '@/components/dashboard/StatCard';

const COLORS = ['#f97316', '#f59e0b', '#ea580c', '#fdba74', '#ca8a04', '#b45309'];

interface HrDashboard {
  totalEmployees: number;
  activeEmployees: number;
  newJoinersThisMonth: number;
  onLeaveToday: number;
  todayAttendance: { checkedIn: number; lateCount: number };
  birthdaysThisWeek: { id: string; name: string; dob: string }[];
  workAnniversariesThisWeek: { id: string; name: string; joined_on: string }[];
  upcomingHolidays: { id: string; name: string; holiday_date: string }[];
  openJobOpenings: number;
  pendingApprovals: { leaves: number; corrections: number; reimbursements: number };
  lastPayrollRun: { period_month: number; period_year: number; employee_count: number; total_net_pay: string } | null;
  departmentDistribution: { name: string; value: number }[];
  genderDistribution: { name: string; value: number }[];
  employeeGrowth: { month: string; count: number }[];
  attritionRate: number;
  salaryAnalytics: { totalMonthlySalary: string; avgSalary: number };
}

interface AttendanceDay {
  workDate: string;
  isLate: boolean | null;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function money(value: string | number) {
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

function toDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function tooltipStyle() {
  return { background: 'var(--color-chart-tooltip-bg)', border: '1px solid var(--color-chart-tooltip-border)', borderRadius: 8 };
}

export function DashboardTab() {
  const { data, isLoading } = useQuery<HrDashboard>({
    queryKey: ['hr-dashboard'],
    queryFn: async () => (await api.get('/hr/dashboard')).data,
  });

  const last30 = useMemo(() => {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - 29);
    return { startDate: toDateKey(start), endDate: toDateKey(end) };
  }, []);

  const { data: reportData } = useQuery<{ days: AttendanceDay[] }>({
    queryKey: ['hr-attendance-report', last30.startDate, last30.endDate],
    queryFn: async () => (await api.get('/hr/attendance/report', { params: last30 })).data,
  });

  const heatmapDays = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const d of reportData?.days || []) {
      const key = d.workDate.slice(0, 10);
      if (d.isLate) byDate.set(key, (byDate.get(key) || 0) + 1);
    }
    const cells: { key: string; date: Date; lateCount: number }[] = [];
    const start = new Date(last30.startDate);
    for (let i = 0; i < 30; i++) {
      const date = new Date(start);
      date.setDate(start.getDate() + i);
      const key = toDateKey(date);
      cells.push({ key, date, lateCount: byDate.get(key) || 0 });
    }
    return cells;
  }, [reportData, last30]);

  const maxLate = Math.max(1, ...heatmapDays.map((d) => d.lateCount));

  if (isLoading || !data) {
    return <p className="py-10 text-center text-sm text-slate-500">Loading dashboard…</p>;
  }

  const pendingApprovalsTotal = data.pendingApprovals.leaves + data.pendingApprovals.corrections + data.pendingApprovals.reimbursements;
  const growthData = data.employeeGrowth.map((m) => ({ month: m.month, count: Number(m.count) }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Employees" value={String(data.totalEmployees)} icon={Users} hint={`${data.activeEmployees} active`} />
        <StatCard label="New Joiners" value={String(data.newJoinersThisMonth)} icon={UserCheck} hint="This month" />
        <StatCard label="On Leave Today" value={String(data.onLeaveToday)} icon={CalendarDays} />
        <StatCard
          label="Checked In Today"
          value={String(data.todayAttendance.checkedIn)}
          icon={Clock}
          hint={`${data.todayAttendance.lateCount} late`}
        />
        <StatCard label="Open Job Openings" value={String(data.openJobOpenings)} icon={Briefcase} />
        <StatCard
          label="Pending Approvals"
          value={String(pendingApprovalsTotal)}
          icon={Clock}
          hint={`${data.pendingApprovals.leaves} leave, ${data.pendingApprovals.corrections} correction, ${data.pendingApprovals.reimbursements} reimbursement`}
        />
        <StatCard label="Avg Monthly Salary" value={money(data.salaryAnalytics.avgSalary)} icon={Wallet} />
        <StatCard label="Attrition Rate" value={`${data.attritionRate}%`} icon={TrendingDown} hint="All-time, offboarded ÷ all records" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Employee growth (last 6 months)</h2>
          {growthData.every((g) => g.count === 0) ? (
            <p className="py-10 text-center text-sm text-slate-500">No hires in this window yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={growthData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-chart-grid)" />
                <XAxis dataKey="month" stroke="#64748b" fontSize={12} />
                <YAxis stroke="#64748b" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle()} />
                <Line type="monotone" dataKey="count" stroke="#f97316" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Attendance heatmap (last 30 days)</h2>
          <p className="mb-3 text-xs text-slate-500">Darker = more late check-ins that day.</p>
          <div className="grid grid-cols-10 gap-1.5">
            {heatmapDays.map((d) => {
              const intensity = d.lateCount === 0 ? 0 : Math.min(1, d.lateCount / maxLate);
              return (
                <div
                  key={d.key}
                  title={`${d.date.toLocaleDateString('en-IN')}: ${d.lateCount} late`}
                  className="aspect-square rounded"
                  style={{
                    background: intensity === 0 ? 'var(--color-surface)' : `rgba(249, 115, 22, ${0.15 + intensity * 0.75})`,
                    border: '1px solid var(--color-surface-border)',
                  }}
                />
              );
            })}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Department distribution</h2>
          {data.departmentDistribution.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No active employees yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={data.departmentDistribution} dataKey="value" nameKey="name" outerRadius={80} label>
                  {data.departmentDistribution.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Legend />
                <Tooltip contentStyle={tooltipStyle()} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Gender distribution</h2>
          {data.genderDistribution.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No active employees yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={data.genderDistribution} dataKey="value" nameKey="name" outerRadius={80} label>
                  {data.genderDistribution.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Legend />
                <Tooltip contentStyle={tooltipStyle()} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Cake size={16} /> Birthdays this week
          </h2>
          {data.birthdaysThisWeek.length === 0 ? (
            <p className="text-xs text-slate-500">None this week.</p>
          ) : (
            <div className="space-y-1.5">
              {data.birthdaysThisWeek.map((e) => (
                <div key={e.id} className="flex items-center justify-between text-sm text-slate-300">
                  <span>{e.name}</span>
                  <span className="text-xs text-slate-500">{new Date(e.dob).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Award size={16} /> Work anniversaries this week
          </h2>
          {data.workAnniversariesThisWeek.length === 0 ? (
            <p className="text-xs text-slate-500">None this week.</p>
          ) : (
            <div className="space-y-1.5">
              {data.workAnniversariesThisWeek.map((e) => (
                <div key={e.id} className="flex items-center justify-between text-sm text-slate-300">
                  <span>{e.name}</span>
                  <span className="text-xs text-slate-500">{new Date(e.joined_on).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <CalendarDays size={16} /> Upcoming holidays
          </h2>
          {data.upcomingHolidays.length === 0 ? (
            <p className="text-xs text-slate-500">None in the next 30 days.</p>
          ) : (
            <div className="space-y-1.5">
              {data.upcomingHolidays.map((h) => (
                <div key={h.id} className="flex items-center justify-between text-sm text-slate-300">
                  <span className="truncate">{h.name}</span>
                  <span className="text-xs text-slate-500">{new Date(h.holiday_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {data.lastPayrollRun && (
        <Card>
          <h2 className="mb-2 text-sm font-semibold text-slate-200">Last payroll run</h2>
          <p className="text-sm text-slate-300">
            {MONTH_NAMES[data.lastPayrollRun.period_month - 1]} {data.lastPayrollRun.period_year} —{' '}
            {data.lastPayrollRun.employee_count} employees paid, {money(data.lastPayrollRun.total_net_pay)} net total.
          </p>
        </Card>
      )}

      <Card>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Sparkles size={16} /> AI HR Insights
        </h2>
        <p className="mb-3 text-xs text-slate-500">
          Ask the AI CEO assistant directly — it has live access to leave balances, attendance, salary breakdowns, performance,
          assets, and open tickets for any employee. Try:
        </p>
        <div className="flex flex-wrap gap-2">
          {[
            'Who is on leave today?',
            "What's the performance summary for [employee]?",
            'List open HR help desk tickets',
            'Show the candidate pipeline for open roles',
            "What assets are assigned to [employee]?",
          ].map((prompt) => (
            <span key={prompt} className="rounded-full border border-surface-border bg-surface px-3 py-1 text-xs text-slate-400">
              {prompt}
            </span>
          ))}
        </div>
      </Card>
    </div>
  );
}
