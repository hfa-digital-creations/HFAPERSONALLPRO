import clsx from 'clsx';
import { useUrlTab } from '@/lib/useUrlTab';
import { ResearchStudio } from '@/components/research/ResearchStudio';
import { QuickResearchTab } from '@/components/research/QuickResearchTab';

const TABS = [
  { key: 'studio', label: 'Research Studio' },
  { key: 'quick', label: 'Quick research & SEO audit' },
] as const;

export function ResearchPage() {
  const [tab, setTab] = useUrlTab<(typeof TABS)[number]['key']>(TABS.map((t) => t.key), 'studio');
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Research Agent</h1>
        <p className="text-sm text-slate-500">Client brief → requirement → competitor analysis → script, with cited sources.</p>
      </div>
      <div className="flex gap-1 border-b border-surface-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={clsx('-mb-px border-b-2 px-4 py-2 text-sm', tab === t.key ? 'border-accent text-slate-100' : 'border-transparent text-slate-400 hover:text-slate-200')}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'studio' ? <ResearchStudio /> : <QuickResearchTab />}
    </div>
  );
}
