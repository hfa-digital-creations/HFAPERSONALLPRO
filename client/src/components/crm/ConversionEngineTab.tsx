import { useQuery } from '@tanstack/react-query';
import { Bot, MessagesSquare, RefreshCw, Send, Target, Ban, IndianRupee } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { StatCard } from '@/components/dashboard/StatCard';

interface Agent {
  key: string;
  name: string;
  description: string;
  triggeredBy: string[];
}

interface DealStage {
  stage: string;
  sortOrder: number;
  isWon: boolean;
  isLost: boolean;
  count: number;
}

interface ConversionEngineOverview {
  agents: Agent[];
  dealsByStage: DealStage[];
  messagesBySender: { ai: number; human: number; system: number };
  followUpEffectiveness: { totalSent: number; gotReplyAfter: number };
  autonomyMode: 'draft_and_approve' | 'fully_autonomous';
  pendingDrafts: number;
  resolvedDrafts: { approved: number; declined: number };
}

const AGENT_ICONS: Record<string, typeof Bot> = {
  qualification: Target,
  conversation: MessagesSquare,
  followup: RefreshCw,
  reporting: Send,
};

export function ConversionEngineTab() {
  const { data } = useQuery<ConversionEngineOverview>({
    queryKey: ['conversion-engine'],
    queryFn: async () => (await api.get('/whatsapp-web/conversion-engine')).data,
  });

  const totalMessages = (data?.messagesBySender.ai ?? 0) + (data?.messagesBySender.human ?? 0);
  const aiSharePct = totalMessages > 0 ? Math.round(((data?.messagesBySender.ai ?? 0) / totalMessages) * 100) : null;
  const followUpRatePct =
    data && data.followUpEffectiveness.totalSent > 0
      ? Math.round((data.followUpEffectiveness.gotReplyAfter / data.followUpEffectiveness.totalSent) * 100)
      : null;

  return (
    <div className="space-y-6">
      <Card>
        <div className="mb-3 flex items-center gap-2">
          <Bot size={18} className="text-accent-hover" />
          <h2 className="text-sm font-semibold text-slate-200">Your AI Agents</h2>
        </div>
        <p className="mb-4 text-xs text-slate-500">
          Four named, documented configurations of the same AI provider this app already calls — not four separate
          systems.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {data?.agents.map((agent) => {
            const Icon = AGENT_ICONS[agent.key] || Bot;
            return (
              <div key={agent.key} className="rounded-lg border border-surface-border p-3">
                <div className="mb-1.5 flex items-center gap-2">
                  <Icon size={14} className="text-accent-hover" />
                  <p className="text-sm font-medium text-slate-200">{agent.name}</p>
                </div>
                <p className="text-xs text-slate-400">{agent.description}</p>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="WhatsApp Autonomy"
          value={data?.autonomyMode === 'fully_autonomous' ? 'Fully Autonomous' : 'Draft & Approve'}
          icon={Bot}
        />
        <StatCard label="Drafts Awaiting Approval" value={String(data?.pendingDrafts ?? 0)} icon={MessagesSquare} />
        <StatCard
          label="AI Share of Replies"
          value={aiSharePct != null ? `${aiSharePct}%` : '—'}
          icon={Send}
          hint={
            data
              ? `${data.messagesBySender.ai} AI, ${data.messagesBySender.human} human-composed`
              : undefined
          }
        />
        <StatCard
          label="Follow-Up Reply Rate"
          value={followUpRatePct != null ? `${followUpRatePct}%` : '—'}
          icon={RefreshCw}
          hint={data ? `${data.followUpEffectiveness.gotReplyAfter} of ${data.followUpEffectiveness.totalSent} follow-ups` : undefined}
        />
      </div>

      <Card>
        <div className="mb-3 flex items-center gap-2">
          <IndianRupee size={18} className="text-accent-hover" />
          <h2 className="text-sm font-semibold text-slate-200">Deals by Stage</h2>
        </div>
        <p className="mb-3 text-xs text-slate-500">
          Current snapshot — this app doesn't track stage-change history yet, so this shows where deals stand right
          now, not how long they spent in each stage.
        </p>
        <div className="space-y-2">
          {data?.dealsByStage.map((stage) => (
            <div key={stage.stage} className="flex items-center justify-between rounded-md bg-surface px-3 py-2 text-sm">
              <span className="flex items-center gap-1.5 text-slate-300">
                {stage.isLost && <Ban size={12} className="text-red-400" />}
                {stage.stage}
              </span>
              <span className="font-medium text-slate-200">{stage.count}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
