import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, Plus, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { isSuperAdmin } from '@/lib/rbac';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface Organization {
  id: string;
  name: string;
  status: 'active' | 'inactive';
  admin_count: number;
  employee_count: number;
  created_at: string;
}

export function OrganizationsPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [newName, setNewName] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  const { data, isLoading } = useQuery<{ organizations: Organization[] }>({
    queryKey: ['organizations', search, statusFilter],
    queryFn: async () => (await api.get('/organizations', { params: { search: search || undefined, status: statusFilter || undefined } })).data,
    enabled: isSuperAdmin(user),
  });

  const createOrg = useMutation({
    mutationFn: async () => (await api.post('/organizations', { name: newName })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organizations'] });
      setNewName('');
      setShowAddForm(false);
    },
  });

  const toggleStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'active' | 'inactive' }) =>
      (await api.patch(`/organizations/${id}`, { status })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['organizations'] }),
  });

  function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    createOrg.mutate();
  }

  const organizations = data?.organizations ?? [];

  if (!isSuperAdmin(user)) {
    return (
      <Card>
        <p className="text-sm text-slate-400">Only super admins can access this page.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-100">
          <Building2 size={20} className="text-orange-400" /> Organizations
        </h1>
        <p className="text-sm text-slate-500">Every tenant using HFA OS, isolated from each other by design.</p>
      </div>

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Input placeholder="Search organizations…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <Button variant="outline" onClick={() => setShowAddForm((v) => !v)}>
            <Plus size={14} /> New Organization
          </Button>
        </div>

        {showAddForm && (
          <form onSubmit={handleAddSubmit} className="mb-4 flex gap-2 rounded-lg border border-surface-border p-3">
            <Input placeholder="Organization name" value={newName} onChange={(e) => setNewName(e.target.value)} required className="flex-1" />
            <Button type="submit" disabled={createOrg.isPending}>
              {createOrg.isPending ? 'Creating…' : 'Create'}
            </Button>
          </form>
        )}

        {isLoading && <p className="text-sm text-slate-500">Loading…</p>}

        <div className="space-y-1.5">
          {organizations.map((org) => (
            <div key={org.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-surface-border px-3 py-2.5">
              <div className="min-w-[200px] flex-1">
                <Link to={`/organizations/${org.id}`} className="text-sm text-slate-200 hover:text-accent-hover hover:underline">
                  {org.name}
                </Link>
                <p className="text-xs text-slate-500">
                  {org.admin_count} admin{org.admin_count === 1 ? '' : 's'} · {org.employee_count} employee{org.employee_count === 1 ? '' : 's'}
                </p>
              </div>
              <button
                onClick={() => toggleStatus.mutate({ id: org.id, status: org.status === 'active' ? 'inactive' : 'active' })}
                className={`rounded-full px-2 py-0.5 text-xs ${
                  org.status === 'active' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-400'
                }`}
              >
                {org.status}
              </button>
            </div>
          ))}
          {organizations.length === 0 && !isLoading && <p className="text-sm text-slate-500">No organizations found.</p>}
        </div>
      </Card>
    </div>
  );
}
