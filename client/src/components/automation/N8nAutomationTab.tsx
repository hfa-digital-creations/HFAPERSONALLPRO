import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Download, RefreshCw, CheckCircle2, XCircle, Clock3 } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

const N8N_DIRECT_URL = 'http://localhost:5678';
// https://automation.localhost:4443 — HTTPS on a dedicated port
// (server/src/index.js's second listener, separate from the main HTTP
// API on 4000), not the app's usual http://localhost:4000. Two real,
// live-confirmed reasons neither plain HTTP nor a subpath would work:
// (1) n8n's own SPA requests its JS/CSS bundles with root-absolute
// paths, which broke under a /automation-proxy subpath — a subdomain
// (automation.localhost) is n8n's own documented supported pattern
// instead (see n8nProxy.js); (2) n8n refuses to log in over plain HTTP
// unless the hostname is literally "localhost", and even bypassing
// that, its session cookie can't survive a cross-site iframe embed
// without SameSite=None; Secure — which requires HTTPS. Chromium/
// Firefox resolve *.localhost to 127.0.0.1 natively, no /etc/hosts
// entry needed. The browser will show a one-time self-signed-cert trust
// warning the first time (see server/certs/README.md) — expected, not
// a bug.
const N8N_EMBED_URL = 'https://automation.localhost:4443/';

interface AutomationEvent {
  id: string;
  event_type: string;
  payload: Record<string, unknown>;
  delivered: boolean;
  error: string | null;
  fired_at: string;
}

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function N8nAutomationTab() {
  const [iframeKey, setIframeKey] = useState(0);
  const [iframeError, setIframeError] = useState(false);

  const { data: eventsData, refetch: refetchEvents } = useQuery<{ events: AutomationEvent[] }>({
    queryKey: ['automation-events'],
    queryFn: async () => (await api.get('/automation/events/recent')).data,
    refetchInterval: 15000,
  });

  async function downloadTemplate() {
    const res = await api.get('/automation/templates/client-payment-automation', { responseType: 'blob' });
    const url = URL.createObjectURL(new Blob([res.data], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'client-payment-automation.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex h-full flex-col space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          Advanced: the self-hosted n8n editor. Most automations are easier in the Workflows tab — use a "Call webhook" step to hand off to n8n when you need it.
        </p>
        <Button variant="outline" onClick={() => window.open(N8N_DIRECT_URL, '_blank')}>
          <ExternalLink size={14} /> Open in new tab
        </Button>
      </div>

      <Card>
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-200">Templates</p>
          <Button variant="outline" onClick={downloadTemplate}>
            <Download size={14} /> Client Payment Automation.json
          </Button>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Client pays → invoice marked paid → receipt generated → email sent → CRM updated → dashboard refreshed →
          sales &amp; finance notified. Download, then import into the editor below via n8n's own "Import from File"
          (top-right menu) — replace the placeholder <code className="rounded bg-surface px-1 py-0.5">x-api-key</code>{' '}
          header value in each HTTP Request node with your real <code className="rounded bg-surface px-1 py-0.5">N8N_SERVICE_API_KEY</code>{' '}
          before activating it.
        </p>
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-200">Recent Events</p>
          <button onClick={() => refetchEvents()} className="text-slate-500 hover:text-accent-hover">
            <RefreshCw size={14} />
          </button>
        </div>
        {(eventsData?.events.length ?? 0) === 0 ? (
          <p className="text-sm text-slate-500">No automation events fired yet — they'll appear here as real business events happen (a lead comes in, an invoice gets paid, a deal is won...).</p>
        ) : (
          <div className="max-h-56 space-y-1.5 overflow-y-auto">
            {eventsData?.events.map((e) => (
              <div key={e.id} className="flex items-center justify-between rounded-md bg-surface px-3 py-1.5 text-xs">
                <span className="flex items-center gap-2 text-slate-300">
                  {e.delivered ? (
                    <CheckCircle2 size={13} className="text-emerald-400" />
                  ) : e.error ? (
                    <XCircle size={13} className="text-red-400" />
                  ) : (
                    <Clock3 size={13} className="text-slate-500" />
                  )}
                  <code>{e.event_type}</code>
                  {e.error && <span className="text-red-400">— {e.error}</span>}
                </span>
                <span className="text-slate-500">{timeAgo(e.fired_at)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="flex-1 overflow-hidden !p-0">
        {iframeError ? (
          <div className="flex h-full min-h-[500px] flex-col items-center justify-center gap-3 text-sm text-slate-400">
            <p>n8n failed to load inside AI CEO — try reloading.</p>
            <Button
              onClick={() => {
                setIframeError(false);
                setIframeKey((k) => k + 1);
              }}
            >
              Retry
            </Button>
          </div>
        ) : (
          <iframe
            key={iframeKey}
            src={N8N_EMBED_URL}
            title="n8n workflow editor"
            className="h-full min-h-[600px] w-full border-0"
            onError={() => setIframeError(true)}
          />
        )}
      </Card>
    </div>
  );
}
