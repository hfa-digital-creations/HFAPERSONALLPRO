import { type FormEvent, type MouseEvent, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Plus, List, KanbanSquare, Search, CalendarClock, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface Client {
  id: string;
  name: string;
  whatsapp_name: string | null;
  company: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  ai_summary: string | null;
  ai_services_interested: string | null;
  budget: string | null;
  status: 'lead' | 'active' | 'paused' | 'churned';
  source: string | null;
  next_follow_up_date: string | null;
}

const STATUS_STYLES: Record<Client['status'], string> = {
  lead: 'bg-amber-500/15 text-amber-400',
  active: 'bg-emerald-500/15 text-emerald-400',
  paused: 'bg-slate-500/15 text-slate-400',
  churned: 'bg-red-500/15 text-red-400',
};

const PIPELINE_COLUMNS: Client['status'][] = ['lead', 'active', 'paused', 'churned'];

function isOverdueFollowUp(date: string | null) {
  if (!date) return false;
  return new Date(date) < new Date(new Date().toDateString());
}

export function ClientsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showForm, setShowForm] = useState(false);
  const [view, setView] = useState<'list' | 'pipeline'>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<Client['status'] | 'all'>('all');
  const [form, setForm] = useState({ name: '', company: '', email: '', phone: '', source: '' });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data, isLoading } = useQuery<{ clients: Client[] }>({
    queryKey: ['clients'],
    queryFn: async () => (await api.get('/clients')).data,
  });

  const createClient = useMutation({
    mutationFn: async () => (await api.post('/clients', form)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setForm({ name: '', company: '', email: '', phone: '', source: '' });
      setShowForm(false);
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Client['status'] }) =>
      (await api.patch(`/clients/${id}`, { status })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['clients'] }),
  });

  const deleteClient = useMutation({
    mutationFn: async (id: string) => api.delete(`/clients/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['clients'] }),
  });

  const bulkDeleteClients = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/clients/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setSelectedIds(new Set());
    },
  });

  async function handleDeleteClient(e: MouseEvent, client: Client) {
    e.stopPropagation();
    if (
      await confirmAction({
        title: 'Delete client?',
        message: `"${client.name}" will move to Trash and can be restored within 30 days, after which it's permanently deleted, along with its activity history. Linked projects, deals, proposals, and invoices stay linked and come back together on restore.`,
      })
    ) {
      deleteClient.mutate(client.id);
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

  function toggleSelectAll() {
    setSelectedIds((prev) => (prev.size === filtered.length ? new Set() : new Set(filtered.map((c) => c.id))));
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} client${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted, along with their activity history. Linked projects, deals, proposals, and invoices stay linked.`,
      })
    ) {
      bulkDeleteClients.mutate(ids);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    createClient.mutate();
  }

  const filtered = useMemo(() => {
    const list = data?.clients ?? [];
    const term = search.trim().toLowerCase();
    return list.filter((c) => {
      const matchesSearch =
        !term ||
        c.name.toLowerCase().includes(term) ||
        c.whatsapp_name?.toLowerCase().includes(term) ||
        c.company?.toLowerCase().includes(term) ||
        c.email?.toLowerCase().includes(term) ||
        c.phone?.toLowerCase().includes(term) ||
        c.city?.toLowerCase().includes(term);
      const matchesStatus = statusFilter === 'all' || c.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [data, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-500">Every client, project, and follow-up in one place.</p>
        <Button onClick={() => setShowForm((v) => !v)} className="w-full sm:w-auto">
          <Plus size={16} /> New Client
        </Button>
      </div>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <Input placeholder="Company" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
            <Input placeholder="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Input
              placeholder="Source (referral, website, ads...)"
              value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
              className="sm:col-span-2"
            />
            <Button type="submit" className="sm:col-span-3" disabled={createClient.isPending}>
              {createClient.isPending ? 'Saving…' : 'Save Client'}
            </Button>
          </form>
        </Card>
      )}

      <div className="flex flex-col sm:flex-row flex-wrap items-start sm:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-auto">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={14} />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search clients…"
              className="w-full sm:w-56 pl-8"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="all">All statuses</option>
            {PIPELINE_COLUMNS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-1 rounded-lg border border-surface-border p-1">
          <button
            onClick={() => setView('list')}
            className={`flex items-center gap-1 rounded-md px-3 py-1.5 text-xs ${
              view === 'list' ? 'bg-accent text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <List size={14} /> List
          </button>
          <button
            onClick={() => setView('pipeline')}
            className={`flex items-center gap-1 rounded-md px-3 py-1.5 text-xs ${
              view === 'pipeline' ? 'bg-accent text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <KanbanSquare size={14} /> Pipeline
          </button>
        </div>
      </div>

      {view === 'list' && selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
          <p className="text-sm text-slate-200">
            {selectedIds.size} client{selectedIds.size === 1 ? '' : 's'} selected
          </p>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
              Clear
            </button>
            <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteClients.isPending}>
              <Trash2 size={14} /> {bulkDeleteClients.isPending ? 'Deleting…' : 'Delete Selected'}
            </Button>
          </div>
        </div>
      )}

      {view === 'list' ? (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[1200px] text-left text-sm">
            <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && selectedIds.size === filtered.length}
                    onChange={toggleSelectAll}
                    className="cursor-pointer accent-accent"
                    aria-label="Select all clients"
                  />
                </th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">WhatsApp Name</th>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">City</th>
                <th className="px-4 py-3">Services</th>
                <th className="px-4 py-3">Requirement</th>
                <th className="px-4 py-3">Budget</th>
                <th className="px-4 py-3">Follow-up</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td className="px-4 py-4 text-slate-500" colSpan={12}>
                    Loading…
                  </td>
                </tr>
              )}
              {!isLoading && filtered.length === 0 && (
                <tr>
                  <td className="px-4 py-4 text-slate-500" colSpan={12}>
                    No clients match. {data?.clients.length === 0 && 'Add your first one above.'}
                  </td>
                </tr>
              )}
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => navigate(`/crm/${c.id}`)}
                  className={`cursor-pointer border-b border-surface-border last:border-0 hover:bg-surface ${
                    selectedIds.has(c.id) ? 'bg-accent/5' : ''
                  }`}
                >
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(c.id)}
                      onClick={(e) => toggleSelected(e, c.id)}
                      onChange={() => {}}
                      className="cursor-pointer accent-accent"
                      aria-label={`Select ${c.name}`}
                    />
                  </td>
                  <td className={`px-4 py-3 ${c.name === 'New WhatsApp Lead' ? 'italic text-slate-500' : 'text-slate-200'}`}>
                    {c.name === 'New WhatsApp Lead' ? 'Name not given yet' : c.name}
                  </td>
                  <td className="px-4 py-3 text-slate-400">{c.whatsapp_name || '—'}</td>
                  <td className="px-4 py-3 text-slate-400">{c.company || '—'}</td>
                  <td className="px-4 py-3 text-slate-400">{c.phone || '—'}</td>
                  <td className="px-4 py-3 text-slate-400">{c.city || '—'}</td>
                  <td className="max-w-[180px] truncate px-4 py-3 text-slate-400" title={c.ai_services_interested || undefined}>
                    {c.ai_services_interested || '—'}
                  </td>
                  <td className="max-w-[240px] truncate px-4 py-3 text-slate-400" title={c.ai_summary || undefined}>
                    {c.ai_summary || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-400">{c.budget || '—'}</td>
                  <td className="px-4 py-3">
                    {c.next_follow_up_date ? (
                      <span
                        className={`flex items-center gap-1 text-xs ${
                          isOverdueFollowUp(c.next_follow_up_date) ? 'text-red-400' : 'text-slate-400'
                        }`}
                      >
                        <CalendarClock size={12} />
                        {new Date(c.next_follow_up_date).toLocaleDateString('en-IN')}
                      </span>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs ${STATUS_STYLES[c.status]}`}>{c.status}</span>
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={(e) => handleDeleteClient(e, c)} className="text-slate-500 hover:text-red-400">
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {PIPELINE_COLUMNS.map((status) => {
            const items = filtered.filter((c) => c.status === status);
            return (
              <div key={status}>
                <p className="mb-2 text-xs font-semibold uppercase text-slate-500">
                  {status} ({items.length})
                </p>
                <div
                  className="space-y-3"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    const clientId = e.dataTransfer.getData('text/client-id');
                    if (clientId) updateStatus.mutate({ id: clientId, status });
                  }}
                >
                  {items.map((c) => (
                    <Card
                      key={c.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('text/client-id', c.id)}
                      onClick={() => navigate(`/crm/${c.id}`)}
                      className="cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-slate-200">{c.name}</p>
                        <button onClick={(e) => handleDeleteClient(e, c)} className="shrink-0 text-slate-600 hover:text-red-400">
                          <Trash2 size={12} />
                        </button>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{c.company || c.phone || 'No company'}</p>
                      {c.ai_summary && <p className="mt-1 truncate text-xs text-slate-500">{c.ai_summary}</p>}
                      {c.next_follow_up_date && (
                        <p
                          className={`mt-2 flex items-center gap-1 text-xs ${
                            isOverdueFollowUp(c.next_follow_up_date) ? 'text-red-400' : 'text-accent-hover'
                          }`}
                        >
                          <CalendarClock size={12} />
                          {new Date(c.next_follow_up_date).toLocaleDateString('en-IN')}
                        </p>
                      )}
                    </Card>
                  ))}
                  {items.length === 0 && (
                    <Card className="border-dashed text-center text-xs text-slate-600">Drop here</Card>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
