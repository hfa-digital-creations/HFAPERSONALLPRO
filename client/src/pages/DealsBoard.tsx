import { type FormEvent, type MouseEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, TrendingUp, Target, Trophy, Percent, FileText, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface Stage {
  id: string;
  name: string;
  sort_order: number;
  probability_pct: number;
  is_won: boolean;
  is_lost: boolean;
}

interface Pipeline {
  id: string;
  name: string;
  is_default: boolean;
  stages: Stage[];
}

interface Deal {
  id: string;
  client_id: string | null;
  client_name: string | null;
  pipeline_id: string;
  stage_id: string;
  stage_name: string;
  probability_pct: number;
  is_won: boolean;
  is_lost: boolean;
  title: string;
  value: string;
  expected_close_date: string | null;
}

interface Client {
  id: string;
  name: string;
}

interface Summary {
  openDealsCount: number;
  totalPipelineValue: number;
  weightedForecast: number;
  wonValue: number;
  winRate: number | null;
}

function money(value: number | string) {
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

export function DealsBoard() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: '', clientId: '', value: '', expectedCloseDate: '' });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data: pipelinesData } = useQuery<{ pipelines: Pipeline[] }>({
    queryKey: ['pipelines'],
    queryFn: async () => (await api.get('/deals/pipelines')).data,
  });
  const pipeline = pipelinesData?.pipelines[0];

  const { data: dealsData, isLoading } = useQuery<{ deals: Deal[] }>({
    queryKey: ['deals'],
    queryFn: async () => (await api.get('/deals')).data,
  });

  const { data: summary } = useQuery<Summary>({
    queryKey: ['deals-summary'],
    queryFn: async () => (await api.get('/deals/summary')).data,
  });

  const { data: clientsData } = useQuery<{ clients: Client[] }>({
    queryKey: ['clients'],
    queryFn: async () => (await api.get('/clients')).data,
  });

  const createDeal = useMutation({
    mutationFn: async () =>
      (
        await api.post('/deals', {
          title: form.title,
          clientId: form.clientId || undefined,
          pipelineId: pipeline?.id,
          stageId: pipeline?.stages[0]?.id,
          value: form.value ? Number(form.value) : 0,
          expectedCloseDate: form.expectedCloseDate || undefined,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deals'] });
      queryClient.invalidateQueries({ queryKey: ['deals-summary'] });
      setForm({ title: '', clientId: '', value: '', expectedCloseDate: '' });
      setShowForm(false);
    },
  });

  const deleteDeal = useMutation({
    mutationFn: async (id: string) => api.delete(`/deals/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deals'] });
      queryClient.invalidateQueries({ queryKey: ['deals-summary'] });
    },
  });

  const bulkDeleteDeals = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/deals/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deals'] });
      queryClient.invalidateQueries({ queryKey: ['deals-summary'] });
      setSelectedIds(new Set());
    },
  });

  async function handleDeleteDeal(e: MouseEvent, deal: Deal) {
    e.stopPropagation();
    if (await confirmAction({ title: 'Delete deal?', message: `"${deal.title}" (${money(deal.value)}) will move to Trash and can be restored within 30 days, after which it's permanently deleted.` })) {
      deleteDeal.mutate(deal.id);
    }
  }

  function toggleSelected(e: MouseEvent, id: string) {
    e.stopPropagation();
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
        title: `Delete ${ids.length} deal${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteDeals.mutate(ids);
    }
  }

  const moveStage = useMutation({
    mutationFn: async ({ id, stageId }: { id: string; stageId: string }) =>
      (await api.patch(`/deals/${id}`, { stageId })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deals'] });
      queryClient.invalidateQueries({ queryKey: ['deals-summary'] });
    },
  });

  const createProposal = useMutation({
    mutationFn: async (dealId: string) => (await api.post(`/deals/${dealId}/create-proposal`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['deals'] });
      queryClient.invalidateQueries({ queryKey: ['deals-summary'] });
      queryClient.invalidateQueries({ queryKey: ['proposals'] });
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim() || !pipeline) return;
    createDeal.mutate();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Sales pipeline — drag deals between stages as they progress.</p>
        <Button onClick={() => setShowForm((v) => !v)} disabled={!pipeline}>
          <Plus size={16} /> New Deal
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="flex items-center gap-3">
          <div className="rounded-lg bg-accent/15 p-2 text-accent-hover">
            <Target size={18} />
          </div>
          <div>
            <p className="text-xs text-slate-500">Open Pipeline Value</p>
            <p className="text-lg font-semibold text-slate-100">{summary ? money(summary.totalPipelineValue) : '…'}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <div className="rounded-lg bg-accent/15 p-2 text-accent-hover">
            <TrendingUp size={18} />
          </div>
          <div>
            <p className="text-xs text-slate-500">Weighted Forecast</p>
            <p className="text-lg font-semibold text-slate-100">{summary ? money(summary.weightedForecast) : '…'}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <div className="rounded-lg bg-emerald-500/15 p-2 text-emerald-400">
            <Trophy size={18} />
          </div>
          <div>
            <p className="text-xs text-slate-500">Won Value</p>
            <p className="text-lg font-semibold text-slate-100">{summary ? money(summary.wonValue) : '…'}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <div className="rounded-lg bg-accent/15 p-2 text-accent-hover">
            <Percent size={18} />
          </div>
          <div>
            <p className="text-xs text-slate-500">Win Rate</p>
            <p className="text-lg font-semibold text-slate-100">
              {summary?.winRate === null || summary?.winRate === undefined ? 'No closed deals yet' : `${summary.winRate}%`}
            </p>
          </div>
        </Card>
      </div>

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedIds.size} deal{selectedIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteDeals.isPending}>
              <Trash2 size={14} /> {bulkDeleteDeals.isPending ? 'Deleting…' : 'Delete Selected'}
            </Button>
          </div>
        </div>
      )}

      {showForm && pipeline && (
        <Card>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              placeholder="Deal title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="lg:col-span-2"
              required
            />
            <select
              value={form.clientId}
              onChange={(e) => setForm({ ...form, clientId: e.target.value })}
              className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="">No client linked</option>
              {clientsData?.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <Input
              type="number"
              placeholder="Value (₹)"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
            />
            <div>
              <label className="mb-1 block text-xs text-slate-500">Expected close date</label>
              <Input
                type="date"
                value={form.expectedCloseDate}
                onChange={(e) => setForm({ ...form, expectedCloseDate: e.target.value })}
              />
            </div>
            <Button type="submit" disabled={createDeal.isPending}>
              {createDeal.isPending ? 'Creating…' : `Create Deal (starts at "${pipeline.stages[0]?.name}")`}
            </Button>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
        {pipeline?.stages.map((stage) => {
          const items = dealsData?.deals.filter((d) => d.stage_id === stage.id) ?? [];
          const stageValue = items.reduce((sum, d) => sum + Number(d.value), 0);
          return (
            <div key={stage.id}>
              <p className="mb-1 text-xs font-semibold uppercase text-slate-500">
                {stage.name} ({items.length})
              </p>
              <p className="mb-2 text-xs text-slate-600">{money(stageValue)}</p>
              <div
                className="space-y-3"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const dealId = e.dataTransfer.getData('text/deal-id');
                  if (dealId) moveStage.mutate({ id: dealId, stageId: stage.id });
                }}
              >
                {isLoading && <Card className="text-sm text-slate-500">Loading…</Card>}
                {items.map((d) => (
                  <Card
                    key={d.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/deal-id', d.id)}
                    className={`cursor-grab active:cursor-grabbing ${
                      stage.is_won ? 'border-emerald-500/30' : stage.is_lost ? 'border-red-500/30' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(d.id)}
                          onClick={(e) => toggleSelected(e, d.id)}
                          onChange={() => {}}
                          className="mt-0.5 cursor-pointer accent-accent"
                          aria-label={`Select ${d.title}`}
                        />
                        <p className="text-sm font-medium text-slate-200">{d.title}</p>
                      </div>
                      <button onClick={(e) => handleDeleteDeal(e, d)} className="shrink-0 text-slate-600 hover:text-red-400">
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{d.client_name || 'No client linked'}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <p className="text-xs font-medium text-accent-hover">{money(d.value)}</p>
                      {d.expected_close_date && (
                        <p className="text-xs text-slate-500">
                          {new Date(d.expected_close_date).toLocaleDateString('en-IN')}
                        </p>
                      )}
                    </div>
                    {!stage.is_won && !stage.is_lost && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          createProposal.mutate(d.id);
                        }}
                        disabled={createProposal.isPending && createProposal.variables === d.id}
                        className="mt-2 flex items-center gap-1 text-xs text-accent-hover hover:underline disabled:opacity-50"
                      >
                        <FileText size={12} />
                        {createProposal.isPending && createProposal.variables === d.id
                          ? 'Generating…'
                          : 'Create Proposal'}
                      </button>
                    )}
                  </Card>
                ))}
                {items.length === 0 && !isLoading && (
                  <Card className="border-dashed text-center text-xs text-slate-600">Drop here</Card>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
