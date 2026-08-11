import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, X } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { useAuthStore } from '@/store/auth.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface Member {
  user_id: string;
  name: string;
  email: string;
  role: string;
  designation: string | null;
}

interface AllUser {
  id: string;
  name: string;
  email: string;
}

export function TeamView({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canManage = user?.role === 'super_admin' || user?.role === 'owner' || user?.role === 'admin';
  const [selectedUserId, setSelectedUserId] = useState('');

  const { data: membersData, isLoading } = useQuery<{ members: Member[] }>({
    queryKey: ['project-members', projectId],
    queryFn: async () => (await api.get(`/super-admin/projects/${projectId}/members`)).data,
  });

  // Only super admins can list every user — for owner/admin this endpoint
  // 403s, so the "add member" picker degrades to hidden rather than
  // broken for a canManage user who isn't a super admin.
  const { data: usersData } = useQuery<{ users: AllUser[] }>({
    queryKey: ['super-admin-users-lite'],
    queryFn: async () => (await api.get('/super-admin/users')).data,
    enabled: canManage && user?.role === 'super_admin',
  });

  const addMember = useMutation({
    mutationFn: async (userId: string) => (await api.post(`/super-admin/projects/${projectId}/members`, { userId })).data,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['project-members', projectId] });
      setSelectedUserId('');
      if (data.tasksAssigned > 0) {
        // Lightweight, non-blocking feedback — matches this app's existing
        // preference for inline state over toast libraries elsewhere.
        window.alert(`Added. ${data.tasksAssigned} existing unassigned task(s) were auto-assigned to the team based on designation.`);
      }
    },
  });

  const removeMember = useMutation({
    mutationFn: async (userId: string) => api.delete(`/super-admin/projects/${projectId}/members/${userId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['project-members', projectId] }),
  });

  async function handleRemove(member: Member) {
    if (await confirmAction({ title: 'Remove from project?', message: `${member.name} will be removed from this project's team.` })) {
      removeMember.mutate(member.user_id);
    }
  }

  const members = membersData?.members ?? [];
  const memberIds = new Set(members.map((m) => m.user_id));
  const availableUsers = (usersData?.users ?? []).filter((u) => !memberIds.has(u.id));

  return (
    <Card>
      <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-200">
        <UserPlus size={15} /> Project Team
      </h2>
      <p className="mb-4 text-xs text-slate-500">
        Members here are matched against their HR designation to auto-assign daily tasks. Manage users and invites under Super Admin.
      </p>

      {canManage && user?.role === 'super_admin' && (
        <div className="mb-4 flex gap-2">
          <select
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            className="flex-1 rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100"
          >
            <option value="">Select a user to add…</option>
            {availableUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
          <Button disabled={!selectedUserId || addMember.isPending} onClick={() => addMember.mutate(selectedUserId)}>
            {addMember.isPending ? 'Adding…' : 'Add'}
          </Button>
        </div>
      )}

      {isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {!isLoading && members.length === 0 && <p className="text-sm text-slate-500">No team members added yet.</p>}

      <div className="space-y-1.5">
        {members.map((m) => (
          <div key={m.user_id} className="flex items-center gap-3 rounded-lg border border-surface-border px-3 py-2">
            <div className="min-w-[180px] flex-1">
              <p className="text-sm text-slate-200">{m.name}</p>
              <p className="text-xs text-slate-500">{m.email}</p>
            </div>
            <span className="rounded-full bg-surface-raised px-2 py-0.5 text-xs text-slate-400">
              {m.designation || 'No designation set'}
            </span>
            {canManage && (
              <button onClick={() => handleRemove(m)} className="text-slate-500 hover:text-red-400">
                <X size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}
