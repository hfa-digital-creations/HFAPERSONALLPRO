import { Fragment, type FormEvent, type MouseEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Send, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { confirmAction } from '@/store/confirm.store';

interface EmployeeOption {
  id: string;
  name: string;
}

interface Ticket {
  id: string;
  employee_id: string | null;
  employee_name: string | null;
  category: 'general' | 'hr_policy' | 'hr_it' | 'hr_payroll' | 'hr_asset' | 'hr_complaint';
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

const HR_CATEGORIES = ['hr_policy', 'hr_it', 'hr_payroll', 'hr_asset', 'hr_complaint'] as const;
const CATEGORY_LABELS: Record<string, string> = {
  hr_policy: 'Policy Question',
  hr_it: 'IT Request',
  hr_payroll: 'Payroll Query',
  hr_asset: 'Asset Request',
  hr_complaint: 'Complaint',
};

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

export function HelpDeskTab() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<Ticket['status'] | 'all'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [commentBody, setCommentBody] = useState('');
  const [form, setForm] = useState({
    employeeId: '',
    category: 'hr_policy' as (typeof HR_CATEGORIES)[number],
    subject: '',
    description: '',
    priority: 'medium' as Ticket['priority'],
  });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data: employeesData } = useQuery<{ employees: EmployeeOption[] }>({
    queryKey: ['employees'],
    queryFn: async () => (await api.get('/hr/employees')).data,
  });

  const { data, isLoading } = useQuery<{ tickets: Ticket[] }>({
    queryKey: ['hr-tickets', statusFilter],
    queryFn: async () =>
      (await api.get('/support/tickets', { params: statusFilter === 'all' ? {} : { status: statusFilter } })).data,
    // The server's ?category= filter only accepts one exact value, so
    // narrowing to the 5 HR categories (vs. this app's other, client-tied
    // "general" tickets) happens client-side here instead.
    select: (result) => ({
      tickets: result.tickets.filter((t: Ticket) => HR_CATEGORIES.includes(t.category as (typeof HR_CATEGORIES)[number])),
    }),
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
          employeeId: form.employeeId || undefined,
          category: form.category,
          subject: form.subject,
          description: form.description || undefined,
          priority: form.priority,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-tickets'] });
      setForm({ employeeId: '', category: 'hr_policy', subject: '', description: '', priority: 'medium' });
      setShowForm(false);
    },
  });

  const updateTicket = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Pick<Ticket, 'status' | 'priority'>> }) =>
      (await api.patch(`/support/tickets/${id}`, patch)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['ticket', expandedId] });
    },
  });

  const addComment = useMutation({
    mutationFn: async (id: string) => (await api.post(`/support/tickets/${id}/comments`, { body: commentBody })).data,
    onSuccess: () => {
      setCommentBody('');
      queryClient.invalidateQueries({ queryKey: ['ticket', expandedId] });
      queryClient.invalidateQueries({ queryKey: ['hr-tickets'] });
    },
  });

  const deleteTicket = useMutation({
    mutationFn: async (id: string) => api.delete(`/support/tickets/${id}`),
    onSuccess: () => {
      setExpandedId(null);
      queryClient.invalidateQueries({ queryKey: ['hr-tickets'] });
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

  const bulkDeleteTickets = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/support/tickets/${id}`))),
    onSuccess: () => {
      setExpandedId(null);
      queryClient.invalidateQueries({ queryKey: ['hr-tickets'] });
      setSelectedIds(new Set());
    },
  });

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
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          Employee help desk — policy questions, IT requests, payroll queries, asset requests, complaints. Shares the
          same ticket system as Support, filtered to HR categories.
        </p>
        <Button onClick={() => setShowForm((v) => !v)}>
          <Plus size={16} /> New Ticket
        </Button>
      </div>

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
              value={form.employeeId}
              onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
              className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="">No employee linked</option>
              {employeesData?.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as (typeof HR_CATEGORIES)[number] })}
              className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {HR_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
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
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Priority</th>
              <th className="px-4 py-3">Status</th>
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
                  No HR tickets.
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
                  <td className="px-4 py-3 text-slate-400">{CATEGORY_LABELS[t.category] || t.category}</td>
                  <td className="px-4 py-3 text-slate-400">{t.employee_name || '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs ${PRIORITY_STYLES[t.priority]}`}>{t.priority}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs ${STATUS_STYLES[t.status]}`}>
                      {t.status.replace('_', ' ')}
                    </span>
                  </td>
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
                        {detail?.ticket.description && <p className="text-sm text-slate-400">{detail.ticket.description}</p>}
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
                          <span className="text-xs text-slate-500">Bump priority to urgent + reassign to escalate.</span>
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
                          {detail?.comments.length === 0 && <p className="text-xs text-slate-600">No comments yet.</p>}
                        </div>

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!commentBody.trim()) return;
                            addComment.mutate(t.id);
                          }}
                          className="flex items-center gap-2"
                        >
                          <Input placeholder="Add a comment…" value={commentBody} onChange={(e) => setCommentBody(e.target.value)} className="flex-1" />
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
