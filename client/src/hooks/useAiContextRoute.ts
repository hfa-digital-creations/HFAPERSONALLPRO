import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAiContextStore } from '@/store/aiContext.store';

// Mirrors client/src/components/layout/Sidebar.tsx's NAV_ITEMS. Matched by
// prefix (not exact path) so detail routes like /crm/:id or /projects/:id
// still resolve to a sensible label without listing every dynamic route.
const ROUTE_LABELS: { prefix: string; label: string }[] = [
  { prefix: '/crm', label: 'CRM' },
  { prefix: '/support', label: 'Support' },
  { prefix: '/projects', label: 'Projects' },
  { prefix: '/finance', label: 'Finance' },
  { prefix: '/hr', label: 'HR' },
  { prefix: '/marketing', label: 'Marketing' },
  { prefix: '/research', label: 'Research' },
  { prefix: '/website', label: 'Website' },
  { prefix: '/analytics', label: 'Analytics' },
  { prefix: '/knowledge', label: 'Knowledge' },
  { prefix: '/documents', label: 'Documents' },
  { prefix: '/automation', label: 'Automation' },
  { prefix: '/settings', label: 'Settings' },
];

function labelForPath(pathname: string): string {
  if (pathname === '/') return 'Dashboard';
  return ROUTE_LABELS.find((r) => pathname.startsWith(r.prefix))?.label ?? 'HFA OS';
}

export function useAiContextRoute() {
  const location = useLocation();
  const setRouteContext = useAiContextStore((s) => s.setRouteContext);
  const clearEntityContext = useAiContextStore((s) => s.clearEntityContext);

  useEffect(() => {
    setRouteContext(location.pathname, labelForPath(location.pathname));
    // A route change with no matching detail-page effect to set a fresh
    // entity should not leave a stale one from the previous page attached.
    clearEntityContext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);
}
