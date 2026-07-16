import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles, Copy, Check, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface ContentItem {
  id: string;
  platform: string;
  topic: string;
  hook: string | null;
  caption: string | null;
  hashtags: string | null;
  suggested_posting_time: string | null;
  client_name: string | null;
  created_at: string;
}

const PLATFORMS = ['instagram', 'facebook', 'linkedin', 'google', 'general'] as const;

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="flex items-center gap-1 text-xs text-slate-500 hover:text-accent-hover"
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

export function MarketingPage() {
  const queryClient = useQueryClient();
  const [topic, setTopic] = useState('');
  const [platform, setPlatform] = useState<(typeof PLATFORMS)[number]>('instagram');

  const { data, isLoading } = useQuery<{ content: ContentItem[] }>({
    queryKey: ['marketing-content'],
    queryFn: async () => (await api.get('/marketing/content')).data,
  });

  const generate = useMutation({
    mutationFn: async () => (await api.post('/marketing/content/generate', { topic, platform })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['marketing-content'] });
      setTopic('');
    },
  });

  const deleteContent = useMutation({
    mutationFn: async (id: string) => api.delete(`/marketing/content/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['marketing-content'] }),
  });

  async function handleDeleteContent(item: ContentItem) {
    if (
      await confirmAction({
        title: 'Delete content?',
        message: `"${item.topic}" (${item.platform}) will be permanently deleted, along with its entry in the knowledge base.`,
      })
    ) {
      deleteContent.mutate(item.id);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!topic.trim()) return;
    generate.mutate();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Marketing</h1>
        <p className="text-sm text-slate-500">Generate hooks, captions, and hashtags with the AI Assistant.</p>
      </div>

      <Card>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
          <Input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Topic (e.g. Diwali sale on logo design packages)"
            className="flex-1"
            required
          />
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value as typeof platform)}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 capitalize focus:outline-none focus:ring-2 focus:ring-accent"
          >
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <Button type="submit" disabled={generate.isPending || !topic.trim()}>
            <Sparkles size={16} /> {generate.isPending ? 'Generating…' : 'Generate'}
          </Button>
        </form>
        {generate.isPending && (
          <p className="mt-2 text-xs text-slate-500">
            First generation after Ollama has been idle can take ~15-20s while the model warms up.
          </p>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {isLoading && <Card className="text-sm text-slate-500">Loading…</Card>}
        {!isLoading && data?.content.length === 0 && (
          <Card className="text-sm text-slate-500 md:col-span-2">
            No content generated yet. Try a topic above.
          </Card>
        )}
        {data?.content.map((item) => (
          <Card key={item.id} className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-accent/15 px-2 py-1 text-xs capitalize text-accent-hover">
                {item.platform}
              </span>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500">
                  {new Date(item.created_at).toLocaleDateString('en-IN')}
                </span>
                <button
                  onClick={() => handleDeleteContent(item)}
                  disabled={deleteContent.isPending && deleteContent.variables === item.id}
                  className="text-slate-500 hover:text-red-400 disabled:opacity-50"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            <p className="text-sm font-semibold text-slate-100">{item.hook}</p>
            <p className="text-sm text-slate-300">{item.caption}</p>
            <p className="text-xs text-accent-hover">{item.hashtags}</p>
            <div className="flex items-center justify-between border-t border-surface-border pt-2">
              <p className="text-xs text-slate-500">
                {item.suggested_posting_time ? `Best time: ${item.suggested_posting_time}` : ''}
              </p>
              <CopyButton text={`${item.caption}\n\n${item.hashtags}`} />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
