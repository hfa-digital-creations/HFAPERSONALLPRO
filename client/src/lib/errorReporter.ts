import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';

/**
 * Sends browser errors to the server's System health log (so the voice
 * assistant can say "the app has an error" and Claude can fix it). Each
 * distinct message is sent at most once per minute, and only when signed in.
 */
const lastSent = new Map<string, number>();
const IGNORE = [/ResizeObserver loop/i, /^Script error\.?$/i, /Failed to fetch dynamically imported module/i, /Network Error/i, /Request aborted/i];

function report(message: string, stack?: string) {
  if (!message || IGNORE.some((re) => re.test(message))) return;
  if (!useAuthStore.getState().accessToken) return;
  const now = Date.now();
  if (now - (lastSent.get(message) || 0) < 60_000) return;
  lastSent.set(message, now);
  api.post('/system-health/client-errors', { message: message.slice(0, 2000), stack: stack?.slice(0, 8000), page: window.location.pathname }).catch(() => {});
}

export function installErrorReporter() {
  window.addEventListener('error', (e) => report(e.message || String(e.error), e.error?.stack));
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    // API failures are the server's to record (with the real cause) — skip axios errors here.
    if (r?.isAxiosError) return;
    report(r?.message || String(r), r?.stack);
  });
}
