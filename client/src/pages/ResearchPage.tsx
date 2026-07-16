import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, AlertTriangle, ExternalLink, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface ResearchReport {
  id: string;
  topic: string;
  summary: string;
  sources: { title: string; url: string }[];
  created_at: string;
}

export function ResearchPage() {
  const queryClient = useQueryClient();
  const [topic, setTopic] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{ reports: ResearchReport[] }>({
    queryKey: ['research-reports'],
    queryFn: async () => (await api.get('/research')).data,
  });

  const runResearch = useMutation({
    mutationFn: async () => (await api.post('/research', { topic })).data,
    onSuccess: (result) => {
      if (result.available === false) {
        setNotice(result.message);
      } else {
        setNotice(null);
        setTopic('');
        queryClient.invalidateQueries({ queryKey: ['research-reports'] });
      }
    },
  });

  const deleteReport = useMutation({
    mutationFn: async (id: string) => api.delete(`/research/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['research-reports'] }),
  });

  async function handleDeleteReport(report: ResearchReport) {
    if (
      await confirmAction({
        title: 'Delete research report?',
        message: `"${report.topic}" will be permanently deleted, along with its entry in the knowledge base.`,
      })
    ) {
      deleteReport.mutate(report.id);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!topic.trim()) return;
    setNotice(null);
    runResearch.mutate();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Research Agent</h1>
        <p className="text-sm text-slate-500">Competitor and market research with cited sources.</p>
      </div>

      <Card>
        <form onSubmit={handleSubmit} className="flex gap-2">
          <Input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g. competitors of Mayna Diamonds"
            className="flex-1"
            required
          />
          <Button type="submit" disabled={runResearch.isPending || !topic.trim()}>
            <Search size={16} /> {runResearch.isPending ? 'Researching…' : 'Research'}
          </Button>
        </form>
      </Card>

      {notice && (
        <Card className="flex items-start gap-3 border-amber-500/30 bg-amber-500/5">
          <AlertTriangle className="mt-0.5 shrink-0 text-amber-400" size={18} />
          <p className="text-sm text-amber-200">{notice}</p>
        </Card>
      )}

      <div className="space-y-4">
        {isLoading && <Card className="text-sm text-slate-500">Loading…</Card>}
        {!isLoading && data?.reports.length === 0 && !notice && (
          <Card className="text-sm text-slate-500">No research reports yet.</Card>
        )}
        {data?.reports.map((r) => (
          <Card key={r.id}>
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-semibold text-slate-100">{r.topic}</p>
              <button
                onClick={() => handleDeleteReport(r)}
                disabled={deleteReport.isPending && deleteReport.variables === r.id}
                className="shrink-0 text-slate-500 hover:text-red-400 disabled:opacity-50"
              >
                <Trash2 size={14} />
              </button>
            </div>
            <p className="mt-2 whitespace-pre-line text-sm text-slate-300">{r.summary}</p>
            {r.sources?.length > 0 && (
              <div className="mt-3 space-y-1 border-t border-surface-border pt-2">
                <p className="text-xs text-slate-500">Sources</p>
                {r.sources.map((s, i) => (
                  <a
                    key={i}
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 text-xs text-accent-hover hover:underline"
                  >
                    <ExternalLink size={10} /> [{i + 1}] {s.title}
                  </a>
                ))}
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
