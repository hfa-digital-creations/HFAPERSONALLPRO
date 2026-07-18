import { useState } from 'react';
import { LayoutDashboard, LineChart as LineChartIcon, Route } from 'lucide-react';
import { MetaOverviewTab } from '@/components/crm/MetaOverviewTab';
import { MetaCampaignAnalyticsTab } from '@/components/crm/MetaCampaignAnalyticsTab';
import { MetaRoutingTab } from '@/components/crm/MetaRoutingTab';

export function MetaAdsTab() {
  const [subTab, setSubTab] = useState<'overview' | 'analytics' | 'routing'>('overview');

  return (
    <div className="space-y-4">
      <div className="flex gap-2 border-b border-surface-border/60">
        {(
          [
            { key: 'overview', label: 'Overview', icon: LayoutDashboard },
            { key: 'analytics', label: 'Campaigns', icon: LineChartIcon },
            { key: 'routing', label: 'Routing', icon: Route },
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

      {subTab === 'overview' ? <MetaOverviewTab /> : subTab === 'analytics' ? <MetaCampaignAnalyticsTab /> : <MetaRoutingTab />}
    </div>
  );
}
