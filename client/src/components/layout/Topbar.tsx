import { useEffect, useRef, useState } from 'react';
import { LogOut, Sun, Moon, Bell, Menu, Trash2, Building2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth.store';
import { useViewAsOrgStore } from '@/store/viewAsOrg.store';
import { isSuperAdmin, isAdmin } from '@/lib/rbac';
import { api } from '@/lib/api';
import { disconnectSocket } from '@/lib/socket';
import { useNotifications, type AppNotification } from '@/hooks/useNotifications';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function Topbar({ toggleMobileSidebar }: { toggleMobileSidebar: () => void }) {
  const { user, clearSession } = useAuthStore();
  const { organizationId: viewAsOrgId, organizationName: viewAsOrgName, clearViewAsOrg } = useViewAsOrgStore();
  const navigate = useNavigate();
  // index.html hardcodes class="dark" on <html> for the pre-login pages
  // (no Topbar mounted yet to apply a theme). Default here must match, or
  // every first-time visitor sees a flash from dark -> light the instant
  // this component mounts and syncs its default state to the DOM.
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();

  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  async function handleLogout() {
    try {
      await api.post('/auth/logout');
    } finally {
      disconnectSocket();
      clearSession();
      clearViewAsOrg();
      navigate('/login');
    }
  }

  function handleNotificationClick(n: AppNotification) {
    if (!n.is_read) markRead.mutate(n.id);
    setNotifOpen(false);
    if (n.link) navigate(n.link);
  }

  return (
    <header className="flex h-16 items-center justify-between border-b border-surface-border bg-surface px-4 md:px-6 z-20">
      <div className="flex items-center gap-3">
        <button
          onClick={toggleMobileSidebar}
          className="md:hidden rounded-lg p-2 text-slate-400 hover:bg-surface-raised hover:text-slate-200 transition-colors"
        >
          <Menu size={20} />
        </button>
        <div>
          <p className="text-sm text-slate-400">
            {greeting()}, <span className="text-slate-100">{user?.name}</span>
          </p>
        </div>
        {viewAsOrgId && (
          <button
            onClick={() => {
              clearViewAsOrg();
              navigate('/super-admin');
            }}
            className="flex items-center gap-2 rounded-full border border-orange-500/30 bg-orange-500/10 px-3 py-1.5 text-xs text-orange-300 hover:bg-orange-500/20"
            title="Exit — return to the Super Admin panel"
          >
            <Building2 size={13} />
            Viewing as: <span className="font-semibold">{viewAsOrgName}</span>
            <X size={13} />
          </button>
        )}
      </div>
      <div className="flex items-center gap-3">
        {(isSuperAdmin(user) || isAdmin(user)) && (
          <button
            onClick={() => navigate('/trash')}
            className="rounded-lg p-2 text-slate-400 hover:bg-surface-raised hover:text-slate-200 transition-colors"
            title="Trash"
          >
            <Trash2 size={18} />
          </button>
        )}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => setNotifOpen((o) => !o)}
            className="relative rounded-lg p-2 text-slate-400 hover:bg-surface-raised hover:text-slate-200 transition-colors"
            title="Notifications"
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          {notifOpen && (
            <div className="absolute right-0 top-12 z-30 w-80 rounded-xl border border-surface-border bg-surface-raised shadow-xl">
              <div className="flex items-center justify-between border-b border-surface-border px-4 py-2.5">
                <span className="text-sm font-semibold text-slate-200">Notifications</span>
                {unreadCount > 0 && (
                  <button onClick={() => markAllRead.mutate()} className="text-xs text-accent-hover hover:underline">
                    Mark all read
                  </button>
                )}
              </div>
              <div className="scrollbar-thin max-h-96 overflow-y-auto">
                {notifications.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-slate-500">No notifications yet.</p>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      onClick={() => handleNotificationClick(n)}
                      className={`block w-full border-b border-surface-border/50 px-4 py-2.5 text-left last:border-0 hover:bg-surface ${
                        n.is_read ? 'opacity-60' : ''
                      }`}
                    >
                      <p className="text-sm text-slate-200">{n.title}</p>
                      {n.body && <p className="mt-0.5 text-xs text-slate-500">{n.body}</p>}
                      <p className="mt-1 text-[10px] text-slate-600">{timeAgo(n.created_at)}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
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
