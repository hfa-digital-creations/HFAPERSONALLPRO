import { Fragment, type FormEvent, type MouseEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Send, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { confirmAction } from '@/store/confirm.store';

interface Client {
  id: string;
  name: string;
}

interface Ticket {
  id: string;
  client_id: string | null;
  client_name: string | null;
  subject: string;
  description: string | null;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  assigned_to_name: string | null;
  comment_count: number;
  created_at: string;
}

interface Comment {
  id: string;
  author_name: string | null;
  body: string;
  created_at: string;
}

const STATUS_STYLES: Record<Ticket['status'], string> = {
  open: 'bg-amber-500/15 text-amber-400',
  in_progress: 'bg-sky-500/15 text-sky-400',
  resolved: 'bg-emerald-500/15 text-emerald-400',
  closed: 'bg-slate-500/15 text-slate-400',
};

const PRIORITY_STYLES: Record<Ticket['priority'], string> = {
  low: 'bg-slate-500/15 text-slate-400',
  medium: 'bg-sky-500/15 text-sky-400',
  high: 'bg-amber-500/15 text-amber-400',
  urgent: 'bg-red-500/15 text-red-400',
};

export function SupportPage() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<Ticket['status'] | 'all'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [commentBody, setCommentBody] = useState('');
  const [form, setForm] = useState({ clientId: '', subject: '', description: '', priority: 'medium' as Ticket['priority'] });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data: clientsData } = useQuery<{ clients: Client[] }>({
    queryKey: ['clients'],
    queryFn: async () => (await api.get('/clients')).data,
  });

  const { data, isLoading } = useQuery<{ tickets: Ticket[] }>({
    queryKey: ['tickets', statusFilter],
    queryFn: async () =>
      (await api.get('/support/tickets', { params: statusFilter === 'all' ? {} : { status: statusFilter } })).data,
  });

  const { data: report } = useQuery<{
    byStatus: { status: string; count: number }[];
    byPriority: { priority: string; count: number }[];
    avgResolutionHours: number | null;
  }>({
    queryKey: ['support-report'],
    queryFn: async () => (await api.get('/support/report')).data,
  });

  const { data: detail } = useQuery<{ ticket: Ticket; comments: Comment[] }>({
    queryKey: ['ticket', expandedId],
    queryFn: async () => (await api.get(`/support/tickets/${expandedId}`)).data,
    enabled: !!expandedId,
  });

  const createTicket = useMutation({
    mutationFn: async () =>
      (
        await api.post('/support/tickets', {
          clientId: form.clientId || undefined,
          subject: form.subject,
          description: form.description || undefined,
          priority: form.priority,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
      setForm({ clientId: '', subject: '', description: '', priority: 'medium' });
      setShowForm(false);
    },
  });

  const updateTicket = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Pick<Ticket, 'status' | 'priority'>> }) =>
      (await api.patch(`/support/tickets/${id}`, patch)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
      queryClient.invalidateQueries({ queryKey: ['ticket', expandedId] });
    },
  });

  const addComment = useMutation({
    mutationFn: async (id: string) => (await api.post(`/support/tickets/${id}/comments`, { body: commentBody })).data,
    onSuccess: () => {
      setCommentBody('');
      queryClient.invalidateQueries({ queryKey: ['ticket', expandedId] });
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
    },
  });

  const deleteTicket = useMutation({
    mutationFn: async (id: string) => api.delete(`/support/tickets/${id}`),
    onSuccess: () => {
      setExpandedId(null);
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
    },
  });

  const bulkDeleteTickets = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/support/tickets/${id}`))),
    onSuccess: () => {
      setExpandedId(null);
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
      setSelectedIds(new Set());
    },
  });

  async function handleDeleteTicket(e: MouseEvent, ticket: Ticket) {
    e.stopPropagation();
    if (
      await confirmAction({
        title: 'Delete ticket?',
        message: `"${ticket.subject}" will move to Trash and can be restored within 30 days, after which it's permanently deleted.`,
      })
    ) {
      deleteTicket.mutate(ticket.id);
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
        title: `Delete ${ids.length} ticket${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteTickets.mutate(ids);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.subject.trim()) return;
    createTicket.mutate();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Support</h1>
          <p className="text-sm text-slate-500">Internal ticket tracking for client issues.</p>
        </div>
        <Button onClick={() => setShowForm((v) => !v)}>
          <Plus size={16} /> New Ticket
        </Button>
      </div>

      {report && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {['open', 'in_progress', 'resolved', 'closed'].map((s) => (
            <Card key={s} className="text-center">
              <p className="text-2xl font-semibold text-slate-100">
                {report.byStatus.find((r) => r.status === s)?.count ?? 0}
              </p>
              <p className="text-xs capitalize text-slate-500">{s.replace('_', ' ')}</p>
            </Card>
          ))}
          <Card className="col-span-2 text-center sm:col-span-4">
            <p className="text-sm text-slate-400">
              Avg. resolution time:{' '}
              <span className="font-semibold text-slate-100">
                {report.avgResolutionHours != null ? `${report.avgResolutionHours.toFixed(1)}h` : 'No resolved tickets yet'}
              </span>
            </p>
          </Card>
        </div>
      )}

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              placeholder="Subject"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              className="sm:col-span-2"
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
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value as Ticket['priority'] })}
              className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <textarea
              placeholder="Description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="sm:col-span-2 rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
              rows={3}
            />
            <Button type="submit" className="sm:col-span-2" disabled={createTicket.isPending}>
              {createTicket.isPending ? 'Creating…' : 'Create Ticket'}
            </Button>
          </form>
        </Card>
      )}

      <div className="flex gap-2">
        {(['all', 'open', 'in_progress', 'resolved', 'closed'] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`rounded-full px-3 py-1 text-xs capitalize ${
              statusFilter === s ? 'bg-accent/15 text-accent-hover' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            {s.replace('_', ' ')}
          </button>
        ))}
      </div>

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedIds.size} ticket{selectedIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteTickets.isPending}>
              <Trash2 size={14} /> {bulkDeleteTickets.isPending ? 'Deleting…' : 'Delete Selected'}
            </Button>
          </div>
        </div>
      )}

      <Card className="p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  checked={!!data && data.tickets.length > 0 && selectedIds.size === data.tickets.length}
                  onChange={() => setSelectedIds((prev) => (data && prev.size === data.tickets.length ? new Set() : new Set(data?.tickets.map((t) => t.id))))}
                  className="cursor-pointer accent-accent"
                  aria-label="Select all tickets"
                />
              </th>
              <th className="px-4 py-3">Subject</th>
              <th className="px-4 py-3">Client</th>
              <th className="px-4 py-3">Priority</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Comments</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={7}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && data?.tickets.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={7}>
                  No tickets.
                </td>
              </tr>
            )}
            {data?.tickets.map((t) => (
              <Fragment key={t.id}>
                <tr
                  onClick={() => setExpandedId(expandedId === t.id ? null : t.id)}
                  className={`cursor-pointer border-b border-surface-border last:border-0 hover:bg-surface-raised ${selectedIds.has(t.id) ? 'bg-accent/5' : ''}`}
                >
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(t.id)}
                      onClick={(e) => toggleSelected(e, t.id)}
                      onChange={() => {}}
                      className="cursor-pointer accent-accent"
                      aria-label={`Select ${t.subject}`}
                    />
                  </td>
                  <td className="px-4 py-3 text-slate-200">{t.subject}</td>
                  <td className="px-4 py-3 text-slate-400">{t.client_name || '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs ${PRIORITY_STYLES[t.priority]}`}>
                      {t.priority}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs ${STATUS_STYLES[t.status]}`}>
                      {t.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-400">{t.comment_count}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={(e) => handleDeleteTicket(e, t)}
                      disabled={deleteTicket.isPending && deleteTicket.variables === t.id}
                      className="text-slate-500 hover:text-red-400 disabled:opacity-50"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
                {expandedId === t.id && (
                  <tr className="border-b border-surface-border last:border-0">
                    <td colSpan={7} className="bg-surface px-4 py-4">
                      <div className="space-y-3">
                        {detail?.ticket.description && (
                          <p className="text-sm text-slate-400">{detail.ticket.description}</p>
                        )}
                        <div className="flex items-center gap-3">
                          <select
                            value={detail?.ticket.status || t.status}
                            onChange={(e) => updateTicket.mutate({ id: t.id, patch: { status: e.target.value as Ticket['status'] } })}
                            className="rounded-lg border border-surface-border bg-surface-raised px-2 py-1 text-xs text-slate-100"
                          >
                            {(['open', 'in_progress', 'resolved', 'closed'] as const).map((s) => (
                              <option key={s} value={s}>
                                {s.replace('_', ' ')}
                              </option>
                            ))}
                          </select>
                          <select
                            value={detail?.ticket.priority || t.priority}
                            onChange={(e) => updateTicket.mutate({ id: t.id, patch: { priority: e.target.value as Ticket['priority'] } })}
                            className="rounded-lg border border-surface-border bg-surface-raised px-2 py-1 text-xs text-slate-100"
                          >
                            {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-2">
                          {detail?.comments.map((c) => (
                            <div key={c.id} className="rounded-lg bg-surface-raised px-3 py-2 text-xs">
                              <p className="text-slate-300">{c.body}</p>
                              <p className="mt-1 text-slate-600">
                                {c.author_name || 'Unknown'} · {new Date(c.created_at).toLocaleString('en-IN')}
                              </p>
                            </div>
                          ))}
                          {detail?.comments.length === 0 && (
                            <p className="text-xs text-slate-600">No comments yet.</p>
                          )}
                        </div>

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!commentBody.trim()) return;
                            addComment.mutate(t.id);
                          }}
                          className="flex items-center gap-2"
                        >
                          <Input
                            placeholder="Add a comment…"
                            value={commentBody}
                            onChange={(e) => setCommentBody(e.target.value)}
                            className="flex-1"
                          />
                          <Button type="submit" disabled={addComment.isPending}>
                            <Send size={14} />
                          </Button>
                        </form>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
