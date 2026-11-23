import { useEffect } from 'react';
import { useUrlTab } from '@/lib/useUrlTab';
import { LayoutDashboard, LineChart as LineChartIcon, Route, FileBarChart, Megaphone } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { MetaCampaignManagerTab } from '@/components/crm/MetaCampaignManagerTab';
import { META_CONNECT_CHANNEL, type MetaConnectMessage } from '@/lib/metaConnect';
import { toast } from '@/store/toast.store';
import { useAuthStore } from '@/store/auth.store';
import { isAdmin, isSuperAdmin } from '@/lib/rbac';
import { MetaOverviewTab } from '@/components/crm/MetaOverviewTab';
import { MetaCampaignAnalyticsTab } from '@/components/crm/MetaCampaignAnalyticsTab';
import { MetaRoutingTab } from '@/components/crm/MetaRoutingTab';
import { MetaReportsTab } from '@/components/crm/MetaReportsTab';

export function MetaAdsTab() {
  const [subTab, setSubTab] = useUrlTab<'overview' | 'manage' | 'analytics' | 'routing' | 'reports'>(['overview', 'manage', 'analytics', 'routing', 'reports'], 'overview', 'sub');
  const user = useAuthStore((s) => s.user);
  const canManage = isAdmin(user) || isSuperAdmin(user);
  const queryClient = useQueryClient();

  // The Meta login runs in its own tab; when it finishes there, refresh
  // everything Meta-related here (accounts, permissions, campaigns, billing).
  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(META_CONNECT_CHANNEL);
      ch.onmessage = (e: MessageEvent<MetaConnectMessage>) => {
        if (e.data?.type === 'connected') {
          toast.success('Meta connected — permissions updated.');
          queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('meta') });
        } else if (e.data?.type === 'error') {
          toast.error(`Meta connection failed: ${e.data.message}`);
        }
      };
    } catch {
      // BroadcastChannel unsupported — refresh manually.
    }
    return () => ch?.close();
  }, [queryClient]);

  return (
    <div className="space-y-4">
      <div className="flex gap-2 border-b border-surface-border/60">
        {(
          [
            { key: 'overview', label: 'Overview', icon: LayoutDashboard },
            ...(canManage ? [{ key: 'manage', label: 'Campaign Manager', icon: Megaphone } as const] : []),
            { key: 'analytics', label: 'Campaigns', icon: LineChartIcon },
            { key: 'routing', label: 'Routing', icon: Route },
            { key: 'reports', label: 'Reports', icon: FileBarChart },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setSubTab(key)}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-1.5 text-xs ${
              subTab === key ? 'border-accent text-slate-200' : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}
      </div>

      {subTab === 'overview' ? (
        <MetaOverviewTab />
      ) : subTab === 'manage' ? (
        <MetaCampaignManagerTab />
      ) : subTab === 'analytics' ? (
        <MetaCampaignAnalyticsTab />
      ) : subTab === 'routing' ? (
        <MetaRoutingTab />
      ) : (
        <MetaReportsTab />
      )}
    </div>
  );
}
