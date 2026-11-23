import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Users, Briefcase, FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { AdminDashboard } from '@/pages/DashboardPage';

interface OrgUser {
  id: string;
  name: string;
  email: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

interface OrgDetail {
  organization: { id: string; name: string; status: string; created_at: string };
  users: OrgUser[];
  stats: { clients: number; projects: number; invoices: number };
}

export function OrganizationDetailPage() {
  const { id } = useParams<{ id: string }>();

  const { data, isLoading } = useQuery<OrgDetail>({
    queryKey: ['organization', id],
    queryFn: async () => (await api.get(`/organizations/${id}`)).data,
  });

  if (isLoading || !data) {
    return <p className="text-sm text-slate-500">Loading…</p>;
  }

  const { organization, users, stats } = data;

  return (
    <div className="space-y-6">
      <div>
        <Link to="/super-admin" className="mb-2 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-300">
          <ArrowLeft size={12} /> Super Admin
        </Link>
        <h1 className="text-xl font-semibold text-slate-100">{organization.name}</h1>
        <span
          className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs ${
            organization.status === 'active' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-400'
          }`}
        >
          {organization.status}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-3">
          <Users size={18} className="text-orange-400" />
          <div>
            <p className="text-lg font-semibold text-slate-100">{stats.clients}</p>
            <p className="text-xs text-slate-500">Clients</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <Briefcase size={18} className="text-orange-400" />
          <div>
            <p className="text-lg font-semibold text-slate-100">{stats.projects}</p>
            <p className="text-xs text-slate-500">Projects</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <FileText size={18} className="text-orange-400" />
          <div>
            <p className="text-lg font-semibold text-slate-100">{stats.invoices}</p>
            <p className="text-xs text-slate-500">Invoices</p>
          </div>
        </Card>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Full Dashboard — as this organization's admin sees it</h2>
        {id && <AdminDashboard organizationId={id} showHeading={false} />}
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Users</h2>
        <div className="space-y-1.5">
          {users.map((u) => (
            <div key={u.id} className="flex items-center gap-3 rounded-lg border border-surface-border px-3 py-2">
              <div className="min-w-[180px] flex-1">
                <p className="text-sm text-slate-200">{u.name}</p>
                <p className="text-xs text-slate-500">{u.email}</p>
              </div>
              <span className="rounded-full bg-surface-raised px-2 py-0.5 text-xs capitalize text-slate-400">{u.role}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs ${u.is_active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                {u.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>
          ))}
          {users.length === 0 && <p className="text-sm text-slate-500">No users in this organization yet.</p>}
        </div>
      </Card>
    </div>
  );
}
