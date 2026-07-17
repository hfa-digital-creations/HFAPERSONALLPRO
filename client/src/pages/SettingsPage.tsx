import { useAuthStore } from '@/store/auth.store';
import { Card } from '@/components/ui/Card';

export function SettingsPage() {
  const { user } = useAuthStore();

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
    </div>
  );
}
