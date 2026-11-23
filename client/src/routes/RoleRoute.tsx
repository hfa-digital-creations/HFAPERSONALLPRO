import { Navigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth.store';
import { isSuperAdmin, isAdmin } from '@/lib/rbac';

// Same enforcement-point reasoning as FeatureRoute.tsx — hiding a nav
// link/icon doesn't stop someone typing the URL directly.
export function AdminOnlyRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (!isSuperAdmin(user) && !isAdmin(user)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

// Finance is confidential to a super admin (server/src/services
// /permissions.service.js#blockSuperAdmin blocks the API too) — the
// sidebar shows it locked rather than hiding it (Sidebar.tsx's
// SUPER_ADMIN_LOCKED_KEYS), but this is the actual enforcement point
// for someone typing /finance directly.
export function NotSuperAdminRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (isSuperAdmin(user)) return <Navigate to="/" replace />;
  return <>{children}</>;
}
