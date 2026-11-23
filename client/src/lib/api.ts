import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/store/auth.store';
import { useViewAsOrgStore } from '@/store/viewAsOrg.store';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Only meaningful when the backend sees a super_admin token — see
  // permissions.service.js#getEffectiveOrganizationId. Sent unconditionally
  // here (no role check) since a non-super-admin's own org always wins
  // server-side regardless of this header.
  const viewAsOrgId = useViewAsOrgStore.getState().organizationId;
  if (viewAsOrgId) {
    config.headers['X-View-As-Organization'] = viewAsOrgId;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

// Exported and shared with ProtectedRoute's own mount-time refresh call
// (previously a separate, un-deduplicated api.post('/auth/refresh')) so
// two refresh attempts firing around the same moment — e.g. this
// interceptor reacting to some other request's 401 while ProtectedRoute
// is also refreshing on initial load — collapse into one in-flight
// call instead of racing each other against the single-use rotating
// refresh token (server/src/services/token.service.js#rotateRefreshToken).
export function refreshAccessToken(): Promise<string | null> {
  refreshPromise ??= doRefresh().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

async function doRefresh(): Promise<string | null> {
  try {
    const { data } = await axios.post(
      `${import.meta.env.VITE_API_URL}/auth/refresh`,
      {},
      { withCredentials: true }
    );
    useAuthStore.getState().setAccessToken(data.accessToken);
    return data.accessToken;
  } catch {
    useAuthStore.getState().clearSession();
    return null;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status === 401 && !original._retry && !original.url?.includes('/auth/')) {
      original._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      }
    }

    return Promise.reject(error);
  }
);
