import clsx from 'clsx';
import { useUrlTab } from '@/lib/useUrlTab';
import { StrategyLab } from '@/components/marketing/StrategyLab';
import { MarketingTools } from '@/components/marketing/MarketingTools';
import { ContentCalendar } from '@/components/marketing/ContentCalendar';
import { ContentTab } from '@/components/marketing/ContentTab';
import { AiMarketingPanel } from '@/components/marketing/AiMarketingPanel';

const TABS = [
  { key: 'ai', label: 'AI Marketing Manager' },
  { key: 'strategy', label: 'Strategy Lab' },
  { key: 'tools', label: 'AI Tools' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'content', label: 'Content' },
] as const;

export function MarketingPage() {
  const [tab, setTab] = useUrlTab<(typeof TABS)[number]['key']>(TABS.map((t) => t.key), 'ai');
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Marketing</h1>
        <p className="text-sm text-slate-500">An AI marketing manager that plans, posts, measures and learns — plus strategy, AI tools and your content calendar.</p>
      </div>
      <div className="flex gap-1 overflow-x-auto border-b border-surface-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={clsx('-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm', tab === t.key ? 'border-accent text-slate-100' : 'border-transparent text-slate-400 hover:text-slate-200')}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'ai' ? <AiMarketingPanel /> : tab === 'strategy' ? <StrategyLab /> : tab === 'tools' ? <MarketingTools /> : tab === 'calendar' ? <ContentCalendar /> : <ContentTab />}
    </div>
  );
}
