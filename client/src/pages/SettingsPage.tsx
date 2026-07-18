import { useMutation } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth.store';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';

export function SettingsPage() {
  const { user, setUser } = useAuthStore();

  const toggleEmailNotifications = useMutation({
    mutationFn: async (enabled: boolean) =>
      (await api.patch('/auth/notification-preferences', { emailNotificationsEnabled: enabled })).data,
    onSuccess: (data) => setUser(data.user),
  });

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Settings</h1>
        <p className="text-sm text-slate-500">Account and assistant preferences.</p>
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Account</h2>
        <div className="space-y-2 text-sm">
          <p className="text-slate-400">
            Name: <span className="text-slate-200">{user?.name}</span>
          </p>
          <p className="text-slate-400">
            Email: <span className="text-slate-200">{user?.email}</span>
          </p>
          <p className="text-slate-400">
            Role: <span className="text-slate-200 capitalize">{user?.role}</span>
          </p>
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Notifications</h2>
        <label className="flex items-center gap-2 text-sm text-slate-400">
          <input
            type="checkbox"
            checked={user?.email_notifications_enabled ?? false}
            onChange={(e) => toggleEmailNotifications.mutate(e.target.checked)}
            className="rounded"
          />
          Email me when I get an in-app notification
        </label>
        <p className="mt-2 text-xs text-slate-500">
          In-app notifications (the bell icon) are always on. This only controls whether a copy is also emailed to
          you.
        </p>
      </Card>
    </div>
  );
}
