import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, UserPlus, Mail, Ban, Check, Lock } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { useAuthStore } from '@/store/auth.store';
import { isSuperAdmin, isAdmin } from '@/lib/rbac';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

const FEATURE_LABELS: Record<string, string> = {
  crm: 'CRM',
  support: 'Support',
  projects: 'Projects',
  finance: 'Finance',
  hr: 'HR',
  marketing: 'Marketing',
  research: 'Research',
  website: 'Website',
  analytics: 'Analytics',
  knowledge: 'Knowledge',
  documents: 'Documents',
  automation: 'Automation',
};

const RESOURCE_LABELS: Record<string, string> = {
  organizations: 'Organizations',
  users: 'Users',
  clients: 'Clients',
  projects: 'Projects',
  tasks: 'Tasks',
  invoices: 'Invoices',
  proposals: 'Proposals',
  deals: 'Deals',
};

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'super_admin' | 'owner' | 'admin' | 'employee';
  organization_id: string | null;
  organization_name: string | null;
  is_active: boolean;
  email_verified: boolean;
  disabledFeatures: string[];
}

interface Invite {
  id: string;
  email: string;
  name: string;
  role: string;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
  expires_at: string;
  project_name: string | null;
  organization_name: string | null;
  invited_by_name: string | null;
  created_at: string;
  token: string;
}

interface Designation {
  id: string;
  title: string;
}

interface ProjectLite {
  id: string;
  name: string;
  organization_id?: string;
}

interface OrganizationLite {
  id: string;
  name: string;
}

type PermissionGrid = Record<string, Record<string, boolean>>;

function PermissionsPanel({ userId }: { userId: string }) {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<{ permissions: PermissionGrid; resources: string[]; actions: string[] }>({
    queryKey: ['super-admin-user-permissions', userId],
    queryFn: async () => (await api.get(`/super-admin/users/${userId}/permissions`)).data,
  });

  const setPermission = useMutation({
    mutationFn: async ({ resource, action, granted }: { resource: string; action: string; granted: boolean }) =>
      (await api.put(`/super-admin/users/${userId}/permissions`, { resource, action, granted })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['super-admin-user-permissions', userId] }),
  });

  if (isLoading || !data) return <p className="p-3 text-xs text-slate-500">Loading permissions…</p>;

  return (
    <div className="overflow-x-auto p-3">
      {setPermission.isError && (
        <p className="mb-2 text-xs text-red-400">
          {(setPermission.error as any)?.response?.data?.error ?? 'Failed to update permission'}
        </p>
      )}
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="text-slate-500">
            <th className="pb-1.5 pr-3 font-normal">Resource</th>
            {data.actions.map((action) => (
              <th key={action} className="pb-1.5 px-2 font-normal capitalize">{action}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.resources.map((resource) => (
            <tr key={resource} className="border-t border-surface-border">
              <td className="py-1.5 pr-3 text-slate-300">{RESOURCE_LABELS[resource] || resource}</td>
              {data.actions.map((action) => (
                <td key={action} className="px-2 py-1.5 text-center">
                  <input
                    type="checkbox"
                    checked={data.permissions[resource]?.[action] === true}
                    onChange={(e) => setPermission.mutate({ resource, action, granted: e.target.checked })}
                    className="cursor-pointer accent-accent"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UsersTab() {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedSection, setExpandedSection] = useState<'features' | 'permissions'>('features');

  const { data, isLoading } = useQuery<{ users: AdminUser[]; featureKeys: string[] }>({
    queryKey: ['super-admin-users'],
    queryFn: async () => (await api.get('/super-admin/users')).data,
  });

  const updateUser = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<{ role: string; isActive: boolean }> }) =>
      (await api.patch(`/super-admin/users/${id}`, patch)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['super-admin-users'] }),
  });

  const toggleFeature = useMutation({
    mutationFn: async ({ id, featureKey, enabled }: { id: string; featureKey: string; enabled: boolean }) =>
      (await api.put(`/super-admin/users/${id}/features`, { featureKey, enabled })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['super-admin-users'] }),
  });

  const users = data?.users ?? [];
  const featureKeys = data?.featureKeys ?? [];
  const viewerIsSuperAdmin = isSuperAdmin(currentUser);

  function toggleExpanded(id: string, section: 'features' | 'permissions') {
    if (expandedId === id && expandedSection === section) {
      setExpandedId(null);
    } else {
      setExpandedId(id);
      setExpandedSection(section);
    }
  }

  return (
    <Card>
      <h2 className="mb-1 text-sm font-semibold text-slate-200">Users</h2>
      <p className="mb-4 text-xs text-slate-500">
        {viewerIsSuperAdmin
          ? 'Manage roles, organizations, per-user feature access, and granular permissions across every organization.'
          : "Manage your organization's employees — activate/deactivate, toggle feature access, and grant permissions up to your own."}
      </p>

      {isLoading && <p className="text-sm text-slate-500">Loading…</p>}

      <div className="space-y-1.5">
        {users.map((u) => (
          <div key={u.id} className="rounded-lg border border-surface-border">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              <div className="min-w-[200px] flex-1">
                <p className="text-sm text-slate-200">{u.name}</p>
                <p className="text-xs text-slate-500">
                  {u.email}
                  {viewerIsSuperAdmin && u.organization_name && ` · ${u.organization_name}`}
                </p>
              </div>

              {viewerIsSuperAdmin ? (
                <select
                  value={u.role}
                  onChange={(e) => updateUser.mutate({ id: u.id, patch: { role: e.target.value } })}
                  className="rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-xs text-slate-100"
                >
                  <option value="super_admin">Super Admin</option>
                  <option value="owner">Owner</option>
                  <option value="admin">Admin</option>
                  <option value="employee">Employee</option>
                </select>
              ) : (
                <span className="rounded-full bg-surface-raised px-2 py-1 text-xs capitalize text-slate-400">{u.role}</span>
              )}

              <button
                onClick={() => updateUser.mutate({ id: u.id, patch: { isActive: !u.is_active } })}
                className={`flex items-center gap-1 rounded-full px-2 py-1 text-xs ${
                  u.is_active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
                }`}
              >
                {u.is_active ? <Check size={12} /> : <Ban size={12} />}
                {u.is_active ? 'Active' : 'Deactivated'}
              </button>
              <button onClick={() => toggleExpanded(u.id, 'features')} className="text-xs text-accent-hover hover:underline">
                {u.disabledFeatures.length > 0 ? `${u.disabledFeatures.length} disabled` : 'Features'}
              </button>
              <button onClick={() => toggleExpanded(u.id, 'permissions')} className="flex items-center gap-1 text-xs text-accent-hover hover:underline">
                <Lock size={11} /> Permissions
              </button>
            </div>

            {expandedId === u.id && expandedSection === 'features' && (
              <div className="flex flex-wrap gap-2 border-t border-surface-border px-3 py-2">
                {featureKeys.map((key) => {
                  const isDisabled = u.disabledFeatures.includes(key);
                  return (
                    <label key={key} className="flex items-center gap-1.5 text-xs text-slate-400">
                      <input
                        type="checkbox"
                        checked={!isDisabled}
                        onChange={(e) => toggleFeature.mutate({ id: u.id, featureKey: key, enabled: e.target.checked })}
                        className="cursor-pointer accent-accent"
                      />
                      {FEATURE_LABELS[key] || key}
                    </label>
                  );
                })}
              </div>
            )}

            {expandedId === u.id && expandedSection === 'permissions' && (
              <div className="border-t border-surface-border">
                <PermissionsPanel userId={u.id} />
              </div>
            )}
          </div>
        ))}
        {users.length === 0 && !isLoading && <p className="text-sm text-slate-500">No users to manage.</p>}
      </div>
    </Card>
  );
}

function InvitesTab() {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const viewerIsSuperAdmin = isSuperAdmin(currentUser);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('employee');
  const [organizationId, setOrganizationId] = useState('');
  const [designationId, setDesignationId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [lastAcceptUrl, setLastAcceptUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data: invitesData, isLoading } = useQuery<{ invites: Invite[] }>({
    queryKey: ['super-admin-invites'],
    queryFn: async () => (await api.get('/super-admin/invites')).data,
  });

  const { data: designationsData } = useQuery<{ designations: Designation[] }>({
    queryKey: ['designations'],
    queryFn: async () => (await api.get('/hr/designations')).data,
  });

  const { data: projectsData } = useQuery<{ projects: ProjectLite[] }>({
    queryKey: ['projects-lite'],
    queryFn: async () => (await api.get('/projects')).data,
  });

  const { data: orgsData } = useQuery<{ organizations: OrganizationLite[] }>({
    queryKey: ['organizations-lite'],
    queryFn: async () => (await api.get('/organizations')).data,
    enabled: viewerIsSuperAdmin,
  });

  const createInvite = useMutation({
    mutationFn: async () =>
      (
        await api.post('/super-admin/invites', {
          email,
          name,
          role: viewerIsSuperAdmin ? role : 'employee',
          organizationId: viewerIsSuperAdmin ? organizationId || undefined : undefined,
          designationId: designationId || undefined,
          projectId: projectId || undefined,
        })
      ).data,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-invites'] });
      setEmail('');
      setName('');
      setRole('employee');
      setOrganizationId('');
      setDesignationId('');
      setProjectId('');
      setLastAcceptUrl(data.emailSent ? null : data.acceptUrl);
    },
  });

  const revokeInvite = useMutation({
    mutationFn: async (id: string) => (await api.post(`/super-admin/invites/${id}/revoke`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['super-admin-invites'] }),
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !name.trim()) return;
    if (viewerIsSuperAdmin && !organizationId) return;
    createInvite.mutate();
  }

  async function handleRevoke(invite: Invite) {
    if (await confirmAction({ title: 'Revoke this invite?', message: `${invite.email} will no longer be able to accept it.` })) {
      revokeInvite.mutate(invite.id);
    }
  }

  const invites = invitesData?.invites ?? [];
  const designations = designationsData?.designations ?? [];
  const allProjects = projectsData?.projects ?? [];
  const organizations = orgsData?.organizations ?? [];
  // For a super admin, a project must belong to the org being invited
  // into — filter the picker so it's impossible to pick a mismatched
  // pair the backend would reject anyway.
  const projects = viewerIsSuperAdmin
    ? allProjects.filter((p) => !organizationId || p.organization_id === organizationId)
    : allProjects;

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-200">
          <UserPlus size={15} /> Invite a Member
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          {viewerIsSuperAdmin
            ? 'Sends a verification email with a link to set a password.'
            : "Invites are always Employees, automatically assigned to your organization."}
          {' '}If SMTP isn't configured, the accept link is shown here to share manually.
        </p>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Input placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} required />
          <Input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />

          {viewerIsSuperAdmin ? (
            <>
              <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100">
                <option value="employee">Employee</option>
                <option value="admin">Admin</option>
              </select>
              <select
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                required
                className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
              >
                <option value="">Select organization…</option>
                {organizations.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </>
          ) : (
            <div className="flex items-center rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-400 sm:col-span-2">
              Role: Employee (fixed) · Organization: yours (automatic)
            </div>
          )}

          <select value={designationId} onChange={(e) => setDesignationId(e.target.value)} className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100">
            <option value="">Designation (optional)</option>
            {designations.map((d) => (
              <option key={d.id} value={d.id}>{d.title}</option>
            ))}
          </select>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 sm:col-span-2">
            <option value="">Invite directly to a project (optional)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <Button type="submit" className="sm:col-span-2" disabled={createInvite.isPending}>
            {createInvite.isPending ? 'Sending…' : 'Send Invite'}
          </Button>
        </form>

        {createInvite.isError && (
          <p className="mt-2 text-sm text-red-400">
            {(createInvite.error as any)?.response?.data?.error ?? 'Failed to send invite'}
          </p>
        )}
        {lastAcceptUrl && (
          <p className="mt-3 break-all rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
            SMTP isn't configured, so no email was sent — share this link manually:{' '}
            <a href={lastAcceptUrl} className="underline" target="_blank" rel="noreferrer">{lastAcceptUrl}</a>
          </p>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Mail size={15} /> Invites
        </h2>
        {isLoading && <p className="text-sm text-slate-500">Loading…</p>}
        <div className="space-y-1.5">
          {invites.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-surface-border px-3 py-2">
              <div className="min-w-[200px] flex-1">
                <p className="text-sm text-slate-200">{inv.name} · {inv.email}</p>
                <p className="text-xs text-slate-500">
                  {inv.role}{inv.organization_name ? ` @ ${inv.organization_name}` : ''}{inv.project_name ? ` → ${inv.project_name}` : ''} · invited by {inv.invited_by_name || 'unknown'}
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  inv.status === 'pending'
                    ? 'bg-amber-500/15 text-amber-400'
                    : inv.status === 'accepted'
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-slate-500/15 text-slate-400'
                }`}
              >
                {inv.status}
              </span>
              {inv.status === 'pending' && (
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/accept-invite?token=${inv.token}`);
                    setCopiedId(inv.id);
                    setTimeout(() => setCopiedId((id) => (id === inv.id ? null : id)), 2000);
                  }}
                  className="text-xs text-accent-hover hover:underline"
                >
                  {copiedId === inv.id ? 'Copied!' : 'Copy link'}
                </button>
              )}
              {inv.status === 'pending' && (
                <button onClick={() => handleRevoke(inv)} className="text-xs text-red-400 hover:underline">
                  Revoke
                </button>
              )}
            </div>
          ))}
          {invites.length === 0 && !isLoading && <p className="text-sm text-slate-500">No invites sent yet.</p>}
        </div>
      </Card>
    </div>
  );
}

export function SuperAdminPage() {
  const [tab, setTab] = useState<'users' | 'invites'>('users');
  const user = useAuthStore((s) => s.user);

  if (!isSuperAdmin(user) && !isAdmin(user)) {
    return (
      <Card>
        <p className="text-sm text-slate-400">Only super admins and admins can access this page.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-100">
          <ShieldCheck size={20} className="text-orange-400" /> {isSuperAdmin(user) ? 'Super Admin' : 'Team Management'}
        </h1>
        <p className="text-sm text-slate-500">
          {isSuperAdmin(user)
            ? 'Users, organizations, per-feature access, permissions, and invites across the whole system.'
            : "Your organization's users, feature access, permissions, and invites."}
        </p>
      </div>

      <div className="flex gap-2 border-b border-surface-border">
        {(['users', 'invites'] as const).map((key) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 text-sm capitalize ${
              tab === key ? 'border-b-2 border-accent text-slate-100' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            {key}
          </button>
        ))}
      </div>

      {tab === 'users' && <UsersTab />}
      {tab === 'invites' && <InvitesTab />}
    </div>
  );
}
