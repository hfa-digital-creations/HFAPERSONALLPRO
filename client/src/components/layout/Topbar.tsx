import { useState, useEffect } from 'react';
import { LogOut, Sun, Moon } from 'lucide-react';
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
  // index.html hardcodes class="dark" on <html> for the pre-login pages
  // (no Topbar mounted yet to apply a theme). Default here must match, or
  // every first-time visitor sees a flash from dark -> light the instant
  // this component mounts and syncs its default state to the DOM.
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');

  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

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
    <header className="flex h-16 items-center justify-between border-b border-surface-border bg-surface px-6 z-20">
      <div>
        <p className="text-sm text-slate-400">
          {greeting()}, <span className="text-slate-100">{user?.name}</span>
        </p>
      </div>
      <div className="flex items-center gap-3">
        <button
          onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          className="rounded-lg p-2 text-slate-400 hover:bg-surface-raised hover:text-slate-200 transition-colors"
          title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
        >
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-400 hover:bg-surface-raised hover:text-slate-200 transition-colors"
        >
          <LogOut size={16} />
          Logout
        </button>
      </div>
    </header>
  );
}
