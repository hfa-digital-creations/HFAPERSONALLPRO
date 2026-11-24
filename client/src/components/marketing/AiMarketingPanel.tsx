import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CalendarPlus, Heart, Lightbulb, MessageCircle, Play, Send, Users } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface Post {
  id: string;
  date: string;
  type: string;
  likes: number;
  comments: number;
  engagement: number;
  caption: string;
  permalink: string;
}

interface Overview {
  instagram:
    | { account: string; posts: Post[]; stats: { posts: number; postsLast30Days: number; avgEngagement: number; byType: Record<string, { posts: number; avgEngagement: number }> } | null }
    | { error: string };
  upcoming: { id: string; topic: string; platform: string; format: string | null; status: string; scheduled_for: string; client_id: string | null }[];
  lessons: string[];
  lastReview: { brief: string; created_at: string } | null;
}

/** AI Marketing Manager: real results from Instagram, what's coming up, and the rules it learned. */
export function AiMarketingPanel() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery<Overview>({ queryKey: ['marketing-ai'], queryFn: async () => (await api.get('/marketing/ai')).data, refetchInterval: 120000 });
  const run = useMutation({
    mutationFn: async (job: string) => (await api.post('/marketing/ai/run', { job })).data,
    onSuccess: (d) => {
      toast.success(`Started: ${d.task.title}`);
      setTimeout(() => qc.invalidateQueries({ queryKey: ['marketing-ai'] }), 45000);
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Could not start'),
  });
  if (isLoading || !data) return <Card className="p-5 text-sm text-slate-400">Loading live marketing results…</Card>;
  const ig = 'posts' in data.instagram ? data.instagram : null;
  const maxEng = Math.max(1, ...(ig?.posts.map((p) => p.engagement) ?? [1]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bot size={18} className="text-accent-hover" />
          <div>
            <div className="font-medium text-slate-100">AI Marketing Manager</div>
            <div className="text-xs text-slate-500">Plans, posts, measures real results and learns what works — every week, automatically.</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => run.mutate('plan')} disabled={run.isPending}>
            <CalendarPlus size={14} /> Plan next 30 days
          </Button>
          <Button variant="outline" onClick={() => run.mutate('clients')} disabled={run.isPending}>
            <Users size={14} /> Plan clients
          </Button>
          <Button variant="outline" onClick={() => run.mutate('publish')} disabled={run.isPending}>
            <Send size={14} /> Post today’s content
          </Button>
          <Button onClick={() => run.mutate('review')} disabled={run.isPending}>
            <Play size={14} /> Review results now
          </Button>
        </div>
      </div>

      {ig?.stats && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="p-4">
            <div className="text-xs text-slate-400">Posts in last 30 days</div>
            <div className="text-xl font-semibold text-slate-100">{ig.stats.postsLast30Days}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-slate-400">Avg engagement / post</div>
            <div className="text-xl font-semibold text-slate-100">{ig.stats.avgEngagement}</div>
            <div className="text-xs text-slate-500">likes + 3× comments</div>
          </Card>
          {Object.entries(ig.stats.byType)
            .slice(0, 2)
            .map(([type, v]) => (
              <Card key={type} className="p-4">
                <div className="text-xs capitalize text-slate-400">{type} avg engagement</div>
                <div className="text-xl font-semibold text-slate-100">{v.avgEngagement}</div>
                <div className="text-xs text-slate-500">{v.posts} post(s)</div>
              </Card>
            ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="space-y-2 p-4 lg:col-span-3">
          <h2 className="text-sm font-semibold text-slate-200">Recent Instagram posts — live results{ig ? ` · ${ig.account}` : ''}</h2>
          {!ig ? (
            <p className="text-sm text-amber-300">{'error' in data.instagram ? data.instagram.error : ''}</p>
          ) : (
            <div className="max-h-80 space-y-2 overflow-auto pr-1">
              {ig.posts.map((p) => (
                <a key={p.id} href={p.permalink} target="_blank" rel="noreferrer" className="block rounded-lg bg-surface-raised p-2.5 hover:bg-surface-raised/70">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span>
                      {new Date(p.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {p.type}
                    </span>
                    <span className="flex items-center gap-3 text-slate-200">
                      <span className="flex items-center gap-1">
                        <Heart size={12} /> {p.likes}
                      </span>
                      <span className="flex items-center gap-1">
                        <MessageCircle size={12} /> {p.comments}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 truncate text-sm text-slate-300">{p.caption || '(no caption)'}</div>
                  <div className="mt-1.5 h-1 rounded bg-surface">
                    <div className={clsx('h-1 rounded', p.engagement >= maxEng * 0.6 ? 'bg-emerald-500' : 'bg-accent')} style={{ width: `${(p.engagement / maxEng) * 100}%` }} />
                  </div>
                </a>
              ))}
            </div>
          )}
        </Card>
        <div className="space-y-4 lg:col-span-2">
          <Card className="space-y-2 p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-200">
              <Lightbulb size={14} className="text-amber-300" /> What the AI learned (used for every new post)
            </h2>
            {data.lessons.length ? (
              <ul className="list-disc space-y-1 pl-4 text-sm text-slate-300">
                {data.lessons.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No lessons yet — run “Review results now” or wait for Monday’s review.</p>
            )}
          </Card>
          <Card className="space-y-2 p-4">
            <h2 className="text-sm font-semibold text-slate-200">Coming up</h2>
            {data.upcoming.length ? (
              data.upcoming.map((c) => (
                <div key={c.id} className="flex justify-between gap-2 text-xs">
                  <span className="truncate text-slate-300">{c.topic}</span>
                  <span className="shrink-0 text-slate-500">
                    {new Date(c.scheduled_for).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {c.format || c.platform}
                    {c.client_id ? ' · client' : ''}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-500">Nothing scheduled — click “Plan next 30 days”.</p>
            )}
          </Card>
        </div>
      </div>

      {data.lastReview && (
        <Card className="p-4">
          <h2 className="mb-1 text-sm font-semibold text-slate-200">
            Latest weekly review · {new Date(data.lastReview.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
          </h2>
          <div className="whitespace-pre-wrap text-sm text-slate-300">{data.lastReview.brief.replace(/^Marketing review\n\n/, '')}</div>
        </Card>
      )}
    </div>
  );
}
