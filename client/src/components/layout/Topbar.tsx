import { LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth.store';
import { api } from '@/lib/api';
import { disconnectSocket } from '@/lib/socket';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function Topbar() {
  const { user, clearSession } = useAuthStore();
  const navigate = useNavigate();

  async function handleLogout() {
    try {
      await api.post('/auth/logout');
    } finally {
      disconnectSocket();
      clearSession();
      navigate('/login');
    }
  }

  return (
    <header className="flex h-16 items-center justify-between border-b border-surface-border bg-surface px-6">
      <div>
        <p className="text-sm text-slate-400">
          {greeting()}, <span className="text-slate-100">{user?.name}</span>
        </p>
      </div>
      <button
        onClick={handleLogout}
        className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-400 hover:bg-surface-raised hover:text-slate-200"
      >
        <LogOut size={16} />
        Logout
      </button>
    </header>
  );
}
