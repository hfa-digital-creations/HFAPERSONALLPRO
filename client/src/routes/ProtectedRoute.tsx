import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { api, refreshAccessToken } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { connectSocket } from '@/lib/socket';

export function ProtectedRoute() {
  const { user, accessToken, setSession } = useAuthStore();
  const [checking, setChecking] = useState(!user);

  useEffect(() => {
    if (user) return;

    (async () => {
      try {
        // Access token lives only in memory, so a hard refresh needs to
        // exchange the httpOnly refresh cookie for a new one on boot.
        // Goes through the same de-duplicated refreshAccessToken() the
        // axios interceptor uses (not a direct api.post('/auth/refresh'))
        // so this call can't race a concurrent interceptor-triggered
        // refresh against the single-use rotating refresh token — that
        // race previously bounced a legitimately-authenticated user to
        // /login with a spurious 401 on the loser.
        const newToken = await refreshAccessToken();
        if (newToken) {
          const meRes = await api.get('/auth/me');
          setSession(meRes.data.user, newToken);
          connectSocket(newToken);
        }
      } catch {
        // Not authenticated — ProtectedRoute will redirect below.
      } finally {
        setChecking(false);
      }
    })();
  }, [user, setSession]);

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
