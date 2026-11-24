import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Wallet,
  Clock3,
  KanbanSquare,
  AlertCircle,
  Sparkles,
  IndianRupee,
  Users,
  Facebook,
  MessageCircle,
  Receipt,
  FolderClock,
  ListTodo,
  LifeBuoy,
  FileText,
  UserX,
  DollarSign,
  UserPlus,
  AlertTriangle,
  CreditCard,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { toast } from '@/store/toast.store';
import { useViewAsOrgStore } from '@/store/viewAsOrg.store';
import { isSuperAdmin, isAdmin } from '@/lib/rbac';
import { LiveDashboard } from '@/components/dashboard/LiveDashboard';
import { StatCard } from '@/components/dashboard/StatCard';
import { AttentionItem } from '@/components/dashboard/AttentionItem';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Building2 } from 'lucide-react';

interface DashboardSummary {
  revenue: number;
  pendingPayments: { total: number; count: number };
  todaysMeetings: number;
  activeProjects: number;
  notifications: { id: string; title: string; body: string | null; created_at: string }[];
  openDeals: { count: number; totalValue: number };
  pendingApprovals: { leaves: number; corrections: number; reimbursements: number };
  metaAdsToday: { leads: number; spend: number };
  whatsapp: { pendingDrafts: number; failedLast24h: number; connected: boolean; accountLabel: string | null; accountStatus: string };
  overdueInvoices: { count: number; total: number };
  overdueProjects: number;
  overdueTasks: number;
  pendingQuotations: number;
  staleLeads: number;
  openSupportTickets: { count: number; urgent: number };
  servicePricing: { priced: number; total: number };
  openJobOpenings: number;
}

// This app has no cross-widget socket push for dashboard-level stats
// (only notifications/WhatsApp drafts get real-time socket events) — a
// short poll interval is what "live" means here, the same convention
// already used for the drafts (15s) and conversations (20s) queries.
const LIVE_REFETCH_MS = 30000;

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
    value
  );
}

// The full company-wide revenue/finance view — HFA Digital Creations'
// own "CEO Dashboard", meaningful for super_admin/owner (the two roles
// /dashboard/summary is now restricted to, see dashboard.routes.js).
// Unchanged from before organizations existed.
function CeoDashboard() {
  const { data, isLoading } = useQuery<DashboardSummary>({
    queryKey: ['dashboard-summary'],
    queryFn: async () => (await api.get('/dashboard/summary')).data,
    refetchInterval: LIVE_REFETCH_MS,
  });

  const ceoDigest = useMutation({
    mutationFn: async () => (await api.get('/ai/ceo-digest')).data as { digest: string },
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link to="/crm?tab=deals" className="block">
          <StatCard
            label="Open Deals"
            value={isLoading ? '…' : formatCurrency(data?.openDeals.totalValue ?? 0)}
            hint={data ? `${data.openDeals.count} in pipeline` : undefined}
            icon={IndianRupee}
          />
        </Link>
        <Link to="/hr" className="block">
          <StatCard
            label="Pending Approvals"
            value={
              isLoading
                ? '…'
                : String(
                    (data?.pendingApprovals.leaves ?? 0) +
                      (data?.pendingApprovals.corrections ?? 0) +
                      (data?.pendingApprovals.reimbursements ?? 0)
                  )
            }
            hint={
              data
                ? `${data.pendingApprovals.leaves} leave, ${data.pendingApprovals.corrections} correction, ${data.pendingApprovals.reimbursements} reimbursement`
                : undefined
            }
            icon={Users}
          />
        </Link>
        <Link to="/crm?tab=meta" className="block">
          <StatCard
            label="Meta Leads Today"
            value={isLoading ? '…' : String(data?.metaAdsToday.leads ?? 0)}
            hint={data ? `${formatCurrency(data.metaAdsToday.spend)} spent today` : undefined}
            icon={Facebook}
          />
        </Link>
        <Link to="/crm?tab=whatsapp-web" className="block">
          <StatCard
            label="WhatsApp"
            value={isLoading ? '…' : String(data?.whatsapp.pendingDrafts ?? 0)}
            hint={
              data
                ? `${data.whatsapp.pendingDrafts} draft(s) awaiting approval${
                    data.whatsapp.failedLast24h > 0 ? ` — ${data.whatsapp.failedLast24h} failed in 24h` : ''
                  }`
                : undefined
            }
            icon={MessageCircle}
          />
        </Link>
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Needs Your Attention</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <Link to="/crm?tab=whatsapp-web">
            <AttentionItem
              label="WhatsApp Connection"
              value={isLoading ? '…' : data?.whatsapp.connected ? 'Connected' : 'Disconnected'}
              hint={data?.whatsapp.accountLabel ? data.whatsapp.accountLabel : 'No number connected'}
              icon={MessageCircle}
              tone={data?.whatsapp.connected ? 'good' : 'critical'}
            />
          </Link>
          <Link to="/documents?tab=invoices">
            <AttentionItem
              label="Overdue Invoices"
              value={isLoading ? '…' : String(data?.overdueInvoices.count ?? 0)}
              hint={data && data.overdueInvoices.count > 0 ? formatCurrency(data.overdueInvoices.total) : 'None outstanding'}
              icon={Receipt}
              tone={(data?.overdueInvoices.count ?? 0) > 0 ? 'critical' : 'good'}
            />
          </Link>
          <Link to="/projects">
            <AttentionItem
              label="Overdue Projects"
              value={isLoading ? '…' : String(data?.overdueProjects ?? 0)}
              hint={(data?.overdueProjects ?? 0) > 0 ? 'Past their due date' : 'All on track'}
              icon={FolderClock}
              tone={(data?.overdueProjects ?? 0) > 0 ? 'critical' : 'good'}
            />
          </Link>
          <Link to="/projects">
            <AttentionItem
              label="Overdue Tasks"
              value={isLoading ? '…' : String(data?.overdueTasks ?? 0)}
              hint={(data?.overdueTasks ?? 0) > 0 ? 'Past their due date' : 'All on track'}
              icon={ListTodo}
              tone={(data?.overdueTasks ?? 0) > 0 ? 'warning' : 'good'}
            />
          </Link>
          <Link to="/support">
            <AttentionItem
              label="Open Support Tickets"
              value={isLoading ? '…' : String(data?.openSupportTickets.count ?? 0)}
              hint={
                data && data.openSupportTickets.urgent > 0
                  ? `${data.openSupportTickets.urgent} urgent`
                  : data && data.openSupportTickets.count > 0
                    ? 'None urgent'
                    : 'Inbox clear'
              }
              icon={LifeBuoy}
              tone={(data?.openSupportTickets.urgent ?? 0) > 0 ? 'critical' : (data?.openSupportTickets.count ?? 0) > 0 ? 'warning' : 'good'}
            />
          </Link>
          <Link to="/documents">
            <AttentionItem
              label="Pending Quotations"
              value={isLoading ? '…' : String(data?.pendingQuotations ?? 0)}
              hint="Draft or sent, awaiting a decision"
              icon={FileText}
              tone={(data?.pendingQuotations ?? 0) > 0 ? 'info' : 'good'}
            />
          </Link>
          <Link to="/crm">
            <AttentionItem
              label="Stale Leads"
              value={isLoading ? '…' : String(data?.staleLeads ?? 0)}
              hint={(data?.staleLeads ?? 0) > 0 ? 'No activity in 3+ days' : 'All leads recently touched'}
              icon={UserX}
              tone={(data?.staleLeads ?? 0) > 0 ? 'warning' : 'good'}
            />
          </Link>
          <Link to="/settings">
            <AttentionItem
              label="Service Pricing"
              value={isLoading ? '…' : `${data?.servicePricing.priced ?? 0} / ${data?.servicePricing.total ?? 0} priced`}
              hint={
                (data?.servicePricing.priced ?? 0) === 0
                  ? 'AI quotations blocked — set real prices'
                  : (data?.servicePricing.priced ?? 0) < (data?.servicePricing.total ?? 0)
                    ? 'Some services still unpriced'
                    : 'Fully priced'
              }
              icon={DollarSign}
              tone={
                (data?.servicePricing.priced ?? 0) === 0
                  ? 'critical'
                  : (data?.servicePricing.priced ?? 0) < (data?.servicePricing.total ?? 0)
                    ? 'warning'
                    : 'good'
              }
            />
          </Link>
          <Link to="/hr?tab=recruitment">
            <AttentionItem
              label="Open Job Openings"
              value={isLoading ? '…' : String(data?.openJobOpenings ?? 0)}
              hint="In the recruitment pipeline"
              icon={UserPlus}
              tone="info"
            />
          </Link>
        </div>
      </Card>

      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-200">CEO Mode</h2>
            <p className="text-xs text-slate-500">
              {ceoDigest.data ? 'Grounded in your real numbers below.' : 'Ask: "How is my company doing?"'}
            </p>
          </div>
          <Button onClick={() => ceoDigest.mutate()} disabled={ceoDigest.isPending} className="w-full sm:w-auto">
            <Sparkles size={16} /> {ceoDigest.isPending ? 'Analyzing…' : 'Get Briefing'}
          </Button>
        </div>
        {ceoDigest.data && (
          <div className="prose-chat mt-4 border-t border-surface-border pt-4 text-sm text-slate-300">
            <ReactMarkdown>{ceoDigest.data.digest}</ReactMarkdown>
          </div>
        )}
        {ceoDigest.isError && (
          <p className="mt-3 text-sm text-red-400">Couldn't generate a briefing right now — try again.</p>
        )}
      </Card>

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

interface OrgDashboardData {
  organization: { id: string; name: string; status: string };
  employees: { total: number; active: number; inactive: number };
  projects: { total: number; active: number };
  tasks: { total: number; done: number };
  recentActivity: { id: string; type: string; content: string; created_at: string; client_name: string }[];
}

// The ADMIN dashboard (spec section 11) — organization-scoped, built
// only from the resources this phase actually isolates (users, projects,
// tasks) rather than reusing the CEO dashboard's much wider aggregation.
// Exported so OrganizationDetailPage can reuse it verbatim: a super admin
// "switching into" an organization's dashboard (spec section 11) sees
// exactly what that org's own admin sees, just by passing organizationId
// explicitly instead of relying on the caller's own (server derives the
// caller's own org for a real admin, and requires this param for a
// super admin — see dashboard.controller.js#getOrgDashboard).
interface UnassignedTask {
  id: string;
  title: string;
  priority: string;
  due_date: string | null;
  project_id: string;
  project_name: string;
}

export function AdminDashboard({ organizationId, showHeading = true }: { organizationId?: string; showHeading?: boolean }) {
  const { data, isLoading } = useQuery<OrgDashboardData>({
    queryKey: ['dashboard-org-summary', organizationId],
    queryFn: async () => (await api.get('/dashboard/org-summary', { params: organizationId ? { organizationId } : undefined })).data,
    refetchInterval: LIVE_REFETCH_MS,
  });

  const { data: unassignedData } = useQuery<{ tasks: UnassignedTask[] }>({
    queryKey: ['unassigned-tasks', organizationId],
    queryFn: async () => (await api.get('/projects/tasks/unassigned')).data,
    refetchInterval: LIVE_REFETCH_MS,
  });
  const unassignedTasks = unassignedData?.tasks ?? [];

  return (
    <div className="space-y-6">
      {showHeading && (
        <div>
          <h1 className="text-xl font-semibold text-slate-100">{isLoading ? 'Dashboard' : data?.organization.name}</h1>
          <p className="text-sm text-slate-500">Your organization, at a glance.</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Employees" value={isLoading ? '…' : String(data?.employees.total ?? 0)} hint={data ? `${data.employees.active} active` : undefined} icon={Users} />
        <StatCard label="Inactive Employees" value={isLoading ? '…' : String(data?.employees.inactive ?? 0)} icon={UserX} />
        <StatCard label="Projects" value={isLoading ? '…' : String(data?.projects.total ?? 0)} hint={data ? `${data.projects.active} active` : undefined} icon={KanbanSquare} />
        <StatCard label="Tasks" value={isLoading ? '…' : String(data?.tasks.total ?? 0)} hint={data ? `${data.tasks.done} done` : undefined} icon={ListTodo} />
      </div>

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-200">Unassigned Tasks</h2>
          {unassignedTasks.length > 0 && (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300">{unassignedTasks.length}</span>
          )}
        </div>
        {unassignedTasks.length > 0 ? (
          <ul className="space-y-2">
            {unassignedTasks.slice(0, 8).map((t) => (
              <li key={t.id}>
                <Link
                  to={`/projects/${t.project_id}`}
                  className="flex items-center justify-between rounded-lg border border-surface-border px-3 py-2 text-sm hover:border-accent/40"
                >
                  <span className="text-slate-200">{t.title}</span>
                  <span className="text-xs text-slate-500">{t.project_name}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Every open task is assigned — nothing waiting on you here.</p>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Recent Activity</h2>
        {data?.recentActivity.length ? (
          <ul className="space-y-2">
            {data.recentActivity.map((a) => (
              <li key={a.id} className="rounded-lg border border-surface-border px-3 py-2 text-sm">
                <p className="text-slate-200">{a.client_name} · {a.type}</p>
                <p className="text-xs text-slate-500">{a.content}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No recent activity yet.</p>
        )}
      </Card>
    </div>
  );
}

interface MyDashboardData {
  myTasks: { id: string; title: string; status: string; priority: string; due_date: string | null; project_name: string }[];
  myProjects: { id: string; name: string; status: string }[];
  recentActivity: { id: string; title: string; status: string; updated_at: string; project_name: string }[];
}

const TASK_STATUS_OPTIONS = ['todo', 'in_progress', 'review', 'done'] as const;
const PRIORITY_STYLES: Record<string, string> = {
  low: 'bg-slate-500/15 text-slate-400',
  medium: 'bg-accent/15 text-accent-hover',
  high: 'bg-amber-500/15 text-amber-300',
  urgent: 'bg-red-500/15 text-red-400',
};

// The EMPLOYEE dashboard (spec section 11) — "My Tasks / My Projects",
// scoped to the logged-in user only. Status is editable right from this
// list (spec: employees should be able to "update and manage" assigned
// work, not just view it) — same PATCH /projects/tasks/:id endpoint
// TaskDrawer already uses, just without navigating into the full project.
function EmployeeDashboard() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery<MyDashboardData>({
    queryKey: ['dashboard-my-summary'],
    queryFn: async () => (await api.get('/dashboard/my-summary')).data,
    refetchInterval: LIVE_REFETCH_MS,
  });

  const updateTaskStatus = useMutation({
    mutationFn: async ({ taskId, status }: { taskId: string; status: string }) =>
      (await api.patch(`/projects/tasks/${taskId}`, { status })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard-my-summary'] });
      toast.success('Task status updated.');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error ?? 'Failed to update task'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">My Dashboard</h1>
        <p className="text-sm text-slate-500">Your tasks and projects.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard label="My Open Tasks" value={isLoading ? '…' : String(data?.myTasks.length ?? 0)} icon={ListTodo} />
        <StatCard label="My Projects" value={isLoading ? '…' : String(data?.myProjects.length ?? 0)} icon={KanbanSquare} />
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">My Tasks</h2>
        {data?.myTasks.length ? (
          <ul className="space-y-2">
            {data.myTasks.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate text-slate-200">{t.title}</p>
                  <p className="text-xs text-slate-500">{t.project_name}{t.due_date ? ` · due ${new Date(t.due_date).toLocaleDateString()}` : ''}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${PRIORITY_STYLES[t.priority] ?? PRIORITY_STYLES.medium}`}>
                    {t.priority}
                  </span>
                  <select
                    value={t.status}
                    onChange={(e) => updateTaskStatus.mutate({ taskId: t.id, status: e.target.value })}
                    className="rounded-full border border-surface-border bg-surface-raised px-2 py-0.5 text-xs capitalize text-slate-300 focus:outline-none focus:ring-1 focus:ring-accent"
                  >
                    {TASK_STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>{s.replace('_', ' ')}</option>
                    ))}
                  </select>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No open tasks assigned to you.</p>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">My Projects</h2>
        {data?.myProjects.length ? (
          <ul className="space-y-2">
            {data.myProjects.map((p) => (
              <li key={p.id} className="flex items-center justify-between rounded-lg border border-surface-border px-3 py-2 text-sm">
                <Link to={`/projects/${p.id}`} className="text-slate-200 hover:text-accent-hover hover:underline">{p.name}</Link>
                <span className="rounded-full bg-surface-raised px-2 py-0.5 text-xs capitalize text-slate-400">{p.status}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">You haven't been added to any projects yet.</p>
        )}
      </Card>
    </div>
  );
}

interface SystemSummaryData {
  organizations: { total: number; active: number; inactive: number };
  users: { admins: number; employees: number };
  recentOrganizations: { id: string; name: string; status: string; created_at: string }[];
  recentUsers: { id: string; name: string; email: string; role: string; organization_name: string | null; created_at: string }[];
  subscriptions: { subscription_status: string; count: number }[];
  supportTickets: { open: number; in_progress: number };
  revenueTotal: number;
  lowChatbotCredits: { id: string; name: string; chatbot_credits_remaining: number }[];
  failedAiAnalysesCount: number;
}

// The SUPER_ADMIN dashboard (spec section 11) — a platform/system-level
// overview, not the CEO Dashboard's company revenue view. A super admin
// operates the platform (organizations, users, permissions), not any
// single organization's day-to-day business — that CEO-style view now
// belongs to CeoDashboard/AdminDashboard, not here.
function SystemDashboard() {
  const { data, isLoading } = useQuery<SystemSummaryData>({
    queryKey: ['dashboard-system-summary'],
    queryFn: async () => (await api.get('/organizations/system-summary')).data,
    refetchInterval: LIVE_REFETCH_MS,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">System Overview</h1>
        <p className="text-sm text-slate-500">Every organization on HFA OS, at a glance.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Organizations" value={isLoading ? '…' : String(data?.organizations.total ?? 0)} hint={data ? `${data.organizations.active} active` : undefined} icon={Building2} />
        <StatCard label="Inactive Organizations" value={isLoading ? '…' : String(data?.organizations.inactive ?? 0)} icon={AlertCircle} />
        <StatCard label="Admins" value={isLoading ? '…' : String(data?.users.admins ?? 0)} icon={Users} />
        <StatCard label="Employees" value={isLoading ? '…' : String(data?.users.employees ?? 0)} icon={UserPlus} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Platform Revenue"
          value={isLoading ? '…' : `₹${(data?.revenueTotal ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
          icon={IndianRupee}
        />
        <StatCard
          label="Active Subscriptions"
          value={isLoading ? '…' : String(data?.subscriptions.find((s) => s.subscription_status === 'active')?.count ?? 0)}
          icon={CreditCard}
        />
        <StatCard
          label="Open Support Tickets"
          value={isLoading ? '…' : String((data?.supportTickets.open ?? 0) + (data?.supportTickets.in_progress ?? 0))}
          icon={LifeBuoy}
        />
        <StatCard
          label="Needs Attention"
          value={isLoading ? '…' : String((data?.failedAiAnalysesCount ?? 0) + (data?.lowChatbotCredits.length ?? 0))}
          icon={AlertTriangle}
        />
      </div>

      {((data?.failedAiAnalysesCount ?? 0) > 0 || (data?.lowChatbotCredits.length ?? 0) > 0) && (
        <Card className="border-amber-500/30 bg-amber-500/5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-300">
            <AlertTriangle size={14} /> Needs Attention
          </h2>
          <ul className="space-y-2 text-sm">
            {(data?.failedAiAnalysesCount ?? 0) > 0 && (
              <li className="text-amber-200">
                {data?.failedAiAnalysesCount} project(s) have failed AI task planning — retry from the project page.
              </li>
            )}
            {data?.lowChatbotCredits.map((o) => (
              <li key={o.id} className="text-amber-200">
                <Link to={`/organizations/${o.id}`} className="underline hover:no-underline">{o.name}</Link> is low on chatbot credits ({o.chatbot_credits_remaining} left).
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Recent Organizations</h2>
          {data?.recentOrganizations.length ? (
            <ul className="space-y-2">
              {data.recentOrganizations.map((o) => (
                <li key={o.id} className="flex items-center justify-between rounded-lg border border-surface-border px-3 py-2 text-sm">
                  <Link to={`/organizations/${o.id}`} className="text-slate-200 hover:text-accent-hover hover:underline">{o.name}</Link>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${o.status === 'active' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-400'}`}>{o.status}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No organizations yet.</p>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Recent Users</h2>
          {data?.recentUsers.length ? (
            <ul className="space-y-2">
              {data.recentUsers.map((u) => (
                <li key={u.id} className="rounded-lg border border-surface-border px-3 py-2 text-sm">
                  <p className="text-slate-200">{u.name} <span className="text-xs capitalize text-slate-500">· {u.role}</span></p>
                  <p className="text-xs text-slate-500">{u.email}{u.organization_name ? ` · ${u.organization_name}` : ''}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No users yet.</p>
          )}
        </Card>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const viewAsOrgId = useViewAsOrgStore((s) => s.organizationId);
  // "View as Organization" mode swaps the platform-level System Overview
  // for that specific org's own dashboard — the same one its real admin
  // would land on, consistent with the sidebar/CRM/Finance/etc. also
  // switching to that org's data while this mode is active.
  // Admins (and a super admin viewing an organization) get the live command
  // centre first, with the team / tasks / activity view underneath.
  if (isSuperAdmin(user) && viewAsOrgId)
    return (
      <div className="space-y-8">
        <LiveDashboard />
        <AdminDashboard organizationId={viewAsOrgId} showHeading={false} />
      </div>
    );
  if (isSuperAdmin(user)) return <SystemDashboard />;
  if (isAdmin(user))
    return (
      <div className="space-y-8">
        <LiveDashboard />
        <AdminDashboard showHeading={false} />
      </div>
    );
  return <EmployeeDashboard />;
}
