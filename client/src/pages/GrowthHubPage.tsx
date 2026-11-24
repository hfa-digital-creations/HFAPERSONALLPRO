import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { BarChart3, BookOpen, Megaphone, Search } from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { isSuperAdmin } from '@/lib/rbac';
import { MarketingPage } from '@/pages/MarketingPage';
import { ResearchPage } from '@/pages/ResearchPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { KnowledgePage } from '@/pages/KnowledgePage';

/**
 * Growth Hub — Marketing, Research, Analytics and Knowledge in one menu.
 * The section lives in ?section=… (each section keeps its own ?tab=…), and
 * the old /marketing, /research, /analytics, /knowledge links redirect here.
 * A section the user has disabled (or Analytics for a super admin) is hidden,
 * exactly as the separate menu items were.
 */
const SECTIONS = [
  { key: 'marketing', label: 'Marketing', icon: Megaphone, featureKey: 'marketing', Page: MarketingPage },
  { key: 'research', label: 'Research', icon: Search, featureKey: 'research', Page: ResearchPage },
  { key: 'analytics', label: 'Analytics', icon: BarChart3, featureKey: 'analytics', Page: AnalyticsPage },
  { key: 'knowledge', label: 'Knowledge', icon: BookOpen, featureKey: 'knowledge', Page: KnowledgePage },
] as const;

export function GrowthHubPage() {
  const user = useAuthStore((s) => s.user);
  const [params, setParams] = useSearchParams();
  const allowed = SECTIONS.filter((s) => !user?.disabledFeatures?.includes(s.featureKey) && !(s.key === 'analytics' && isSuperAdmin(user)));
  const active = allowed.find((s) => s.key === params.get('section')) || allowed[0];

  if (!active) return <p className="text-sm text-slate-400">None of the Growth Hub sections are enabled for your account.</p>;
  const Page = active.Page;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-surface-border bg-surface-raised/40 p-1.5">
        <span className="px-2 text-sm font-semibold text-slate-200">Growth Hub</span>
        {allowed.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setParams({ section: s.key })}
            className={clsx(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors',
              active.key === s.key ? 'bg-accent text-white' : 'text-slate-400 hover:bg-surface-raised hover:text-slate-200'
            )}
          >
            <s.icon size={14} /> {s.label}
          </button>
        ))}
      </div>
      <Page key={active.key} />
    </div>
  );
}
