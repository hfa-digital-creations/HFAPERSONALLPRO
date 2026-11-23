import { NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { api } from '@/lib/api';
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
  PhoneCall,
  Bot,
  Lock,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useViewAsOrgStore } from '@/store/viewAsOrg.store';
import { isSuperAdmin as checkIsSuperAdmin } from '@/lib/rbac';

// featureKey is null for items that can never be disabled per-user
// (Dashboard/Settings/Super Admin) — see server/src/config/features.js.
const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, featureKey: null as string | null },
  { to: '/ai-company', label: 'AI Company', icon: Bot, featureKey: null, adminOnly: true },
  { to: '/crm', label: 'CRM', icon: Users, featureKey: 'crm' },
  { to: '/sales-caller', label: 'Sales Caller', icon: PhoneCall, featureKey: 'crm', adminOnly: true },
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

// Confidential to a super admin even while "viewing as" an organization
// (see server/src/services/permissions.service.js#blockSuperAdmin) —
// shown disabled/locked rather than removed entirely, since this is the
// same visual treatment a future Razorpay-subscription plan gate will
// reuse for "not on your organization's plan" modules. Analytics reads
// straight from /finance/summary (AnalyticsPage.tsx), so it carries the
// same revenue data and is locked for the same reason, not a separate one.
const SUPER_ADMIN_LOCKED_KEYS = new Set(['finance', 'analytics']);

export function Sidebar({ isMobileOpen, setIsMobileOpen }: { isMobileOpen: boolean; setIsMobileOpen: (v: boolean) => void }) {
  const user = useAuthStore((s) => s.user);
  const disabled = new Set(user?.disabledFeatures ?? []);
  const isSuperAdmin = checkIsSuperAdmin(user);
  const viewAsOrgId = useViewAsOrgStore((s) => s.organizationId);
  // A super admin operates the platform (organizations, users,
  // permissions), not any one organization's day-to-day business — so
  // CRM/Projects/Finance/etc. stay out of their nav by default. Entering
  // "View as Organization" from the Super Admin panel (viewAsOrgId set)
  // switches them to the full business nav — same as that org's own
  // admin would see, since super_admin is never feature-restricted
  // (featureAccess.service.js's UNGATABLE_ROLES).
  // A super admin with no active "view as" org still only ever sees
  // Dashboard/Settings — that's a deliberate absence (they have no
  // organization to browse), not the same thing as a disabled feature,
  // so those items stay fully removed rather than shown locked.
  const isOrgAdmin = user?.role === 'admin';
  const visibleItems = (
    isSuperAdmin && !viewAsOrgId ? NAV_ITEMS.filter((item) => item.to === '/' || item.to === '/settings') : NAV_ITEMS
  ).filter((item) => !('adminOnly' in item && item.adminOnly) || isSuperAdmin || isOrgAdmin);

  // Per-organization branding (spec section 15) — the effective org is
  // the same one everything else in "view as" mode already keys off:
  // the super admin's active viewAsOrgId, or a normal user's own org.
  const effectiveOrgId = viewAsOrgId || user?.organization_id;
  const { data: brandingData } = useQuery<{ branding: { name: string; brand_color: string | null; has_logo: boolean } }>({
    queryKey: ['org-branding', effectiveOrgId],
    queryFn: async () => (await api.get(`/organizations/${effectiveOrgId}/branding`)).data,
    enabled: !!effectiveOrgId,
    staleTime: 5 * 60 * 1000,
  });
  const branding = brandingData?.branding;

  return (
    <aside
      className={clsx(
        'fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 flex-col border-r border-surface-border bg-surface transition-transform duration-300 md:relative md:translate-x-0',
        isMobileOpen ? 'translate-x-0' : '-translate-x-full'
      )}
    >
      <div className="flex items-center gap-2 px-5 py-5">
        {branding?.has_logo ? (
          <img
            src={`${api.defaults.baseURL}/organizations/${effectiveOrgId}/logo`}
            alt={branding.name}
            className="h-8 w-8 shrink-0 rounded-lg object-cover"
          />
        ) : (
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-orange-500 to-amber-500 font-bold text-white shadow-[0_0_15px_rgba(249,115,22,0.4)]"
            style={branding?.brand_color ? { background: branding.brand_color, boxShadow: `0 0 15px ${branding.brand_color}66` } : undefined}
          >
            {branding?.name ? branding.name.charAt(0).toUpperCase() : 'H'}
          </div>
        )}
        <div>
          <p className="truncate text-sm font-semibold text-slate-100 tracking-wide">{branding?.name || 'HFA OS'}</p>
          <p className="text-[10px] uppercase font-bold text-orange-500/80 tracking-widest">
            {branding ? 'Powered by HFA OS' : 'Digital Creations'}
          </p>
        </div>
      </div>

      <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 py-2">
        {visibleItems.map(({ to, label, icon: Icon, end, featureKey }) => {
          // Two distinct reasons an item can be locked rather than hidden:
          // a super admin browsing confidential modules (Finance/Analytics,
          // regardless of which org they're viewing), or a real admin/
          // employee whose access to that module was disabled by a super
          // admin (Super Admin -> Users -> Features). Either way the item
          // stays visible so its existence — and that it's off-limits —
          // isn't hidden from the person looking at this sidebar.
          const isSuperAdminLocked = isSuperAdmin && !!featureKey && SUPER_ADMIN_LOCKED_KEYS.has(featureKey);
          const isFeatureDisabled = !isSuperAdmin && !!featureKey && disabled.has(featureKey);
          const isLocked = isSuperAdminLocked || isFeatureDisabled;
          if (isLocked) {
            return (
              <div
                key={to}
                title={
                  isSuperAdminLocked
                    ? 'Confidential — not accessible to super admins. Will follow this organization\'s subscription plan.'
                    : 'Disabled for your account by a super admin.'
                }
                className="mb-1 flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600"
              >
                <Icon size={18} />
                {label}
                <Lock size={13} className="ml-auto" />
              </div>
            );
          }
          return (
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
          );
        })}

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
