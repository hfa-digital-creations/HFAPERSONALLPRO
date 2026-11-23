import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, AlertTriangle, ExternalLink, Trash2, Gauge } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { toast } from '@/store/toast.store';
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

export function QuickResearchTab() {
  const queryClient = useQueryClient();
  const [topic, setTopic] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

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

  const [seoUrl, setSeoUrl] = useState('');
  const runSeoAudit = useMutation({
    mutationFn: async () => (await api.post('/research/seo-audit', { url: seoUrl })).data,
    onSuccess: () => {
      setSeoUrl('');
      queryClient.invalidateQueries({ queryKey: ['research-reports'] });
      toast.success('SEO audit complete.');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error ?? 'SEO audit failed — is the URL publicly reachable?'),
  });

  function handleSeoAuditSubmit(e: FormEvent) {
    e.preventDefault();
    if (!seoUrl.trim()) return;
    runSeoAudit.mutate();
  }

  const deleteReport = useMutation({
    mutationFn: async (id: string) => api.delete(`/research/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['research-reports'] }),
  });

  async function handleDeleteReport(report: ResearchReport) {
    if (
      await confirmAction({
        title: 'Delete research report?',
        message: `"${report.topic}" will move to Trash and can be restored within 30 days, after which it's permanently deleted.`,
      })
    ) {
      deleteReport.mutate(report.id);
    }
  }

  const bulkDeleteReports = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/research/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['research-reports'] });
      setSelectedIds(new Set());
    },
  });

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} report${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteReports.mutate(ids);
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

      <Card>
        <h2 className="mb-2 text-sm font-semibold text-slate-200">SEO Audit</h2>
        <p className="mb-3 text-xs text-slate-500">Real Core Web Vitals, SEO, accessibility, and best-practices scores via Google PageSpeed Insights.</p>
        <form onSubmit={handleSeoAuditSubmit} className="flex gap-2">
          <Input
            type="url"
            value={seoUrl}
            onChange={(e) => setSeoUrl(e.target.value)}
            placeholder="https://example.com"
            className="flex-1"
            required
          />
          <Button type="submit" disabled={runSeoAudit.isPending || !seoUrl.trim()}>
            <Gauge size={16} /> {runSeoAudit.isPending ? 'Auditing…' : 'Run Audit'}
          </Button>
        </form>
      </Card>

      {notice && (
        <Card className="flex items-start gap-3 border-amber-500/30 bg-amber-500/5">
          <AlertTriangle className="mt-0.5 shrink-0 text-amber-400" size={18} />
          <p className="text-sm text-amber-200">{notice}</p>
        </Card>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedIds.size} report{selectedIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteReports.isPending}>
              <Trash2 size={14} /> {bulkDeleteReports.isPending ? 'Deleting…' : 'Delete Selected'}
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-4">
        {isLoading && <Card className="text-sm text-slate-500">Loading…</Card>}
        {!isLoading && data?.reports.length === 0 && !notice && (
          <Card className="text-sm text-slate-500">No research reports yet.</Card>
        )}
        {data?.reports.map((r) => (
          <Card key={r.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selectedIds.has(r.id)}
                  onChange={() => toggleSelected(r.id)}
                  className="cursor-pointer accent-accent"
                  aria-label={`Select ${r.topic}`}
                />
                <p className="text-sm font-semibold text-slate-100">{r.topic}</p>
              </div>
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
