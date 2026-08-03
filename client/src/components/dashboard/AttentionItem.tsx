import { type LucideIcon } from 'lucide-react';

// The stat cards above this (StatCard.tsx) are headline KPIs, always
// the same accent color regardless of value — these are status/alert
// signals where the color itself is the information (something's wrong
// vs. everything's fine vs. just FYI), so a compact row with a tone-
// colored icon fits better than another full-size stat tile for what
// would otherwise be 9 more cards on one page.
type Tone = 'critical' | 'warning' | 'good' | 'info';

const TONE_STYLES: Record<Tone, { bg: string; text: string }> = {
  critical: { bg: 'bg-red-500/15', text: 'text-red-400' },
  warning: { bg: 'bg-amber-500/15', text: 'text-amber-400' },
  good: { bg: 'bg-emerald-500/15', text: 'text-emerald-400' },
  info: { bg: 'bg-sky-500/15', text: 'text-sky-400' },
};

interface AttentionItemProps {
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  tone: Tone;
}

export function AttentionItem({ label, value, hint, icon: Icon, tone }: AttentionItemProps) {
  const styles = TONE_STYLES[tone];
  return (
    <div className="flex items-center gap-3 rounded-lg border border-surface-border px-3 py-2.5 transition-colors hover:border-accent/40">
      <div className={`shrink-0 rounded-lg p-2 ${styles.bg} ${styles.text}`}>
        <Icon size={16} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-slate-500">{label}</p>
        <p className="text-sm font-semibold text-slate-100">{value}</p>
        {hint && <p className="truncate text-xs text-slate-500">{hint}</p>}
      </div>
    </div>
  );
}
