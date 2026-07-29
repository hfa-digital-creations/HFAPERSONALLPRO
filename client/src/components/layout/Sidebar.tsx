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
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/crm', label: 'CRM', icon: Users },
  { to: '/support', label: 'Support', icon: LifeBuoy },
  { to: '/projects', label: 'Projects', icon: KanbanSquare },
  { to: '/finance', label: 'Finance', icon: Wallet },
  { to: '/hr', label: 'HR', icon: UserSquare2 },
  { to: '/marketing', label: 'Marketing', icon: Megaphone },
  { to: '/research', label: 'Research', icon: Search },
  { to: '/website', label: 'Website', icon: Globe },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/knowledge', label: 'Knowledge', icon: BookOpen },
  { to: '/documents', label: 'Documents', icon: FileText },
  { to: '/automation', label: 'Automation', icon: Workflow },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ isMobileOpen, setIsMobileOpen }: { isMobileOpen: boolean; setIsMobileOpen: (v: boolean) => void }) {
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
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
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
      </nav>
    </aside>
  );
}
