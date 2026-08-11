import { Navigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth.store';

// Sidebar.tsx already hides a disabled module's nav link, but that alone
// doesn't stop someone typing the URL directly or following an old
// bookmark — this is the actual enforcement point for that case.
export function FeatureRoute({ featureKey, children }: { featureKey: string; children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const disabled = user?.disabledFeatures?.includes(featureKey);
  if (disabled) return <Navigate to="/" replace />;
  return <>{children}</>;
}
