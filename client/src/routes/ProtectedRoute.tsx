import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { connectSocket } from '@/lib/socket';

export function ProtectedRoute() {
  const { user, accessToken, setSession, setAccessToken } = useAuthStore();
  const [checking, setChecking] = useState(!user);

  useEffect(() => {
    if (user) return;

    (async () => {
      try {
        // Access token lives only in memory, so a hard refresh needs to
        // exchange the httpOnly refresh cookie for a new one on boot.
        const refreshRes = await api.post('/auth/refresh');
        setAccessToken(refreshRes.data.accessToken);
        const meRes = await api.get('/auth/me');
        setSession(meRes.data.user, refreshRes.data.accessToken);
        connectSocket(refreshRes.data.accessToken);
      } catch {
        // Not authenticated — ProtectedRoute will redirect below.
      } finally {
        setChecking(false);
      }
    })();
  }, [user, setSession, setAccessToken]);

  if (checking) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface text-slate-400">
        Loading HFA OS…
      </div>
    );
  }

  if (!user && !accessToken) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
