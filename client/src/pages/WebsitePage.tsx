import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, XCircle, MinusCircle, Server, Cpu, Clock } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { StatCard } from '@/components/dashboard/StatCard';

interface ServiceStatus {
  name: string;
  healthy: boolean | null;
  latencyMs?: number;
  error?: string;
  note?: string;
}

interface SystemHealth {
  services: ServiceStatus[];
  process: { uptimeSeconds: number; memoryUsedMb: number; nodeVersion: string };
  timestamp: string;
}

function formatUptime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h}h ${m}m ${s}s`;
}

export function WebsitePage() {
  const { data, isLoading } = useQuery<SystemHealth>({
    queryKey: ['server-health'],
    queryFn: async () => (await api.get('/system/health')).data,
    refetchInterval: 15000,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Website &amp; Server</h1>
        <p className="text-sm text-slate-500">
          Live health of the services this app depends on — not simulated data.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Server Uptime"
          value={isLoading ? '…' : formatUptime(data?.process.uptimeSeconds ?? 0)}
          icon={Clock}
        />
        <StatCard
          label="Memory Used"
          value={isLoading ? '…' : `${data?.process.memoryUsedMb} MB`}
          icon={Cpu}
        />
        <StatCard label="Node Version" value={isLoading ? '…' : data?.process.nodeVersion ?? '—'} icon={Server} />
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Service health</h2>
        <div className="space-y-2">
          {data?.services.map((s) => (
            <div
              key={s.name}
              className="flex items-center justify-between rounded-lg border border-surface-border px-4 py-3"
            >
              <div className="flex items-center gap-3">
                {s.healthy === true && <CheckCircle2 className="text-emerald-400" size={18} />}
                {s.healthy === false && <XCircle className="text-red-400" size={18} />}
                {s.healthy === null && <MinusCircle className="text-slate-500" size={18} />}
                <span className="text-sm text-slate-200">{s.name}</span>
              </div>
              <span className="text-xs text-slate-500">
                {s.healthy === true && `${s.latencyMs}ms`}
                {s.healthy === false && s.error}
                {s.healthy === null && s.note}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="text-xs text-slate-500">
        This page reports real connectivity to Postgres and Redis, Gemini's configuration status, plus this Node process's own
        uptime/memory — not VPS-level CPU/RAM/SSL/Nginx stats, since this app isn't deployed to a VPS yet. That
        monitoring gets built in Phase 5 when there's an actual server to monitor.
      </Card>
    </div>
  );
}
