import { useMutation, useQuery } from '@tanstack/react-query';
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
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api } from '@/lib/api';
import { StatCard } from '@/components/dashboard/StatCard';
import { AttentionItem } from '@/components/dashboard/AttentionItem';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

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

export function DashboardPage() {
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
