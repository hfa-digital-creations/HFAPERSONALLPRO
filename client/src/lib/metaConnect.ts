import { api } from '@/lib/api';

/** Tabs of this app talk over this channel when a Meta connection finishes in another tab. */
export const META_CONNECT_CHANNEL = 'hfa-meta-connect';

export type MetaConnectMessage = { type: 'connected' } | { type: 'error'; message: string };

/**
 * Starts "Connect / Reconnect Meta" in a NEW tab, so the app stays open
 * here. The tab is opened synchronously inside the click (before the
 * connect-URL request) so popup blockers allow it, then pointed at Meta's
 * login. Meta redirects back to /crm?tab=meta&connected=1 in that tab,
 * which broadcasts the result to this one (see useMetaConnectListener).
 */
export async function openMetaConnect(preOpened?: Window | null): Promise<void> {
  // Callers should open the tab directly inside their click handler and pass
  // it in (strict browsers block window.open after any await).
  const win = preOpened === undefined ? window.open('', '_blank') : preOpened;
  if (win) {
    win.document.title = 'Connecting to Meta…';
    win.document.body.innerHTML =
      '<p style="font-family:system-ui,sans-serif;color:#555;padding:40px;text-align:center">Opening Meta login…</p>';
  }
  try {
    const { data } = await api.get<{ url: string }>('/crm/meta/connect-url');
    if (win && !win.closed) {
      win.location.href = data.url;
    } else if (!window.open(data.url, '_blank')) {
      // Popups fully blocked — fall back to this tab rather than doing nothing.
      window.location.href = data.url;
    }
  } catch (err) {
    win?.close();
    throw err;
  }
}

export function broadcastMetaConnect(msg: MetaConnectMessage) {
  try {
    const ch = new BroadcastChannel(META_CONNECT_CHANNEL);
    ch.postMessage(msg);
    ch.close();
  } catch {
    // BroadcastChannel unsupported — the original tab just won't auto-refresh.
  }
}
