import { NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import clsx from 'clsx';
import {
  LayoutDashboard,
  Users,
  KanbanSquare,
  Wallet,
  Megaphone,
  Globe,
  BarChart3,
  BookOpen,
  FileText,
  Workflow,
  Settings,
  Search,
  UserSquare2,
  LifeBuoy,
  ShieldCheck,
  Building2,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { isSuperAdmin as checkIsSuperAdmin } from '@/lib/rbac';

// featureKey is null for items that can never be disabled per-user
// (Dashboard/Settings/Super Admin) — see server/src/config/features.js.
const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, featureKey: null as string | null },
  { to: '/crm', label: 'CRM', icon: Users, featureKey: 'crm' },
  { to: '/support', label: 'Support', icon: LifeBuoy, featureKey: 'support' },
  { to: '/projects', label: 'Projects', icon: KanbanSquare, featureKey: 'projects' },
  { to: '/finance', label: 'Finance', icon: Wallet, featureKey: 'finance' },
  { to: '/hr', label: 'HR', icon: UserSquare2, featureKey: 'hr' },
  { to: '/marketing', label: 'Marketing', icon: Megaphone, featureKey: 'marketing' },
  { to: '/research', label: 'Research', icon: Search, featureKey: 'research' },
  { to: '/website', label: 'Website', icon: Globe, featureKey: 'website' },
  { to: '/analytics', label: 'Analytics', icon: BarChart3, featureKey: 'analytics' },
  { to: '/knowledge', label: 'Knowledge', icon: BookOpen, featureKey: 'knowledge' },
  { to: '/documents', label: 'Documents', icon: FileText, featureKey: 'documents' },
  { to: '/automation', label: 'Automation', icon: Workflow, featureKey: 'automation' },
  { to: '/settings', label: 'Settings', icon: Settings, featureKey: null },
];

export function Sidebar({ isMobileOpen, setIsMobileOpen }: { isMobileOpen: boolean; setIsMobileOpen: (v: boolean) => void }) {
  const user = useAuthStore((s) => s.user);
  const disabled = new Set(user?.disabledFeatures ?? []);
  const visibleItems = NAV_ITEMS.filter((item) => !item.featureKey || !disabled.has(item.featureKey));
  const isSuperAdmin = checkIsSuperAdmin(user);
  return (
    <aside
      className={clsx(
        'fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 flex-col border-r border-surface-border bg-surface transition-transform duration-300 md:relative md:translate-x-0',
        isMobileOpen ? 'translate-x-0' : '-translate-x-full'
      )}
    >
      <div className="flex items-center gap-2 px-5 py-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-orange-500 to-amber-500 font-bold text-white shadow-[0_0_15px_rgba(249,115,22,0.4)]">
          H
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-100 tracking-wide">HFA OS</p>
          <p className="text-[10px] uppercase font-bold text-orange-500/80 tracking-widest">Digital Creations</p>
        </div>
      </div>

      <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 py-2">
        {visibleItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setIsMobileOpen(false)}
            className={({ isActive }) =>
              clsx(
                'relative mb-1 flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
                isActive
                  ? 'text-accent-hover'
                  : 'text-slate-400 hover:bg-surface-raised hover:text-slate-200'
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.div
                    layoutId="sidebar-active-pill"
                    className="absolute inset-0 rounded-lg bg-accent/15 z-0"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-3">
                  <Icon size={18} />
                  {label}
                </span>
              </>
            )}
          </NavLink>
        ))}

        {isSuperAdmin && (
          <NavLink
            to="/organizations"
            onClick={() => setIsMobileOpen(false)}
            className={({ isActive }) =>
              clsx(
                'relative mt-2 flex items-center gap-3 rounded-lg border border-orange-500/20 px-3 py-2 text-sm transition-colors',
                isActive
                  ? 'text-accent-hover bg-accent/15'
                  : 'text-orange-400/80 hover:bg-surface-raised hover:text-orange-300'
              )
            }
          >
            <Building2 size={18} />
            Organizations
          </NavLink>
        )}

        {isSuperAdmin && (
          <NavLink
            to="/super-admin"
            onClick={() => setIsMobileOpen(false)}
            className={({ isActive }) =>
              clsx(
                'relative mt-2 flex items-center gap-3 rounded-lg border border-orange-500/20 px-3 py-2 text-sm transition-colors',
                isActive
                  ? 'text-accent-hover bg-accent/15'
                  : 'text-orange-400/80 hover:bg-surface-raised hover:text-orange-300'
              )
            }
          >
            <ShieldCheck size={18} />
            Super Admin
          </NavLink>
        )}
      </nav>
    </aside>
  );
}
