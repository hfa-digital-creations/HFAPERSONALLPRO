import { type FormEvent, useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Pencil,
  Phone,
  Mail,
  Globe,
  MapPin,
  Tag,
  CalendarClock,
  Plus,
  FileText,
  Receipt,
  KanbanSquare,
  CalendarDays,
  Check,
  X,
  Trash2,
  Sparkles,
  ClipboardList,
  Wallet,
} from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { useAiContextStore } from '@/store/aiContext.store';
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
  phone_confirmed: boolean;
  city: string | null;
  budget: string | null;
  requirement_details: string | null;
  status: 'lead' | 'active' | 'paused' | 'churned';
  notes: string | null;
  address: string | null;
  website: string | null;
  source: string | null;
  next_follow_up_date: string | null;
  owner_name: string | null;
  ai_lead_score: number | null;
  ai_conversion_probability: number | null;
  ai_summary: string | null;
  ai_services_interested: string | null;
  ai_recommended_owner_id: string | null;
  ai_recommended_owner_reason: string | null;
  ai_follow_up_hours: number | null;
  ai_follow_up_reason: string | null;
  ai_recommended_follow_up_at: string | null;
  ai_first_message: string | null;
  ai_insights_generated_at: string | null;
}

const PLACEHOLDER_NAME = 'New WhatsApp Lead';

interface Activity {
  id: string;
  type: 'note' | 'call' | 'meeting' | 'email' | 'status_change';
  content: string;
  created_by_name: string | null;
  created_at: string;
}

interface ClientDetail {
  client: Client;
  activities: Activity[];
  projects: { id: string; name: string; status: string; due_date: string | null }[];
  proposals: { id: string; title: string; status: string; total_amount: string }[];
  invoices: { id: string; invoice_number: string; status: string; total_amount: string }[];
  meetings: { id: string; title: string; scheduled_at: string }[];
}

const STATUS_STYLES: Record<Client['status'], string> = {
  lead: 'bg-amber-500/15 text-amber-400',
  active: 'bg-emerald-500/15 text-emerald-400',
  paused: 'bg-slate-500/15 text-slate-400',
  churned: 'bg-red-500/15 text-red-400',
};

const ACTIVITY_LABELS: Record<Activity['type'], string> = {
  note: 'Note',
  call: 'Call',
  meeting: 'Meeting',
  email: 'Email',
  status_change: 'Status Change',
};

function money(value: string | number) {
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Partial<Client>>({});
  const [activityType, setActivityType] = useState<Activity['type']>('note');
  const [activityContent, setActivityContent] = useState('');

  const { data, isLoading } = useQuery<ClientDetail>({
    queryKey: ['client', id],
    queryFn: async () => (await api.get(`/clients/${id}`)).data,
  });

  const setEntityContext = useAiContextStore((s) => s.setEntityContext);
  const clearEntityContext = useAiContextStore((s) => s.clearEntityContext);
  useEffect(() => {
    if (!data?.client) return;
    setEntityContext({ type: 'client', id: data.client.id, label: data.client.name });
    return () => clearEntityContext();
  }, [data?.client.id, data?.client.name, setEntityContext, clearEntityContext]);

  const updateClient = useMutation({
    mutationFn: async (patch: Partial<Client>) => (await api.patch(`/clients/${id}`, patch)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['client', id] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setEditing(false);
    },
  });

  const deleteClient = useMutation({
    mutationFn: async () => api.delete(`/clients/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      navigate('/crm');
    },
  });

  async function handleDelete() {
    if (!data) return;
    if (
      await confirmAction({
        title: 'Delete client?',
        message: `"${data.client.name}" will move to Trash and can be restored within 30 days, after which it's permanently deleted, along with its activity history. Linked projects, deals, proposals, and invoices stay linked and come back together on restore.`,
      })
    ) {
      deleteClient.mutate();
    }
  }

  const addActivity = useMutation({
    mutationFn: async () =>
      (await api.post(`/clients/${id}/activities`, { type: activityType, content: activityContent })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['client', id] });
      setActivityContent('');
    },
  });

  const { data: usersData } = useQuery<{ users: { id: string; name: string; is_active: boolean }[] }>({
    queryKey: ['users'],
    queryFn: async () => (await api.get('/auth/users')).data,
  });
  const userNameById = new Map((usersData?.users || []).map((u) => [u.id, u.name]));

  const generateInsights = useMutation({
    mutationFn: async () => (await api.post(`/clients/${id}/ai-insights`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['client', id] }),
  });

  function startEdit() {
    if (!data) return;
    setForm({
      name: data.client.name,
      company: data.client.company ?? '',
      email: data.client.email ?? '',
      phone: data.client.phone ?? '',
      city: data.client.city ?? '',
      address: data.client.address ?? '',
      website: data.client.website ?? '',
      source: data.client.source ?? '',
      next_follow_up_date: data.client.next_follow_up_date?.slice(0, 10) ?? '',
      notes: data.client.notes ?? '',
      budget: data.client.budget ?? '',
    });
    setEditing(true);
  }

  function saveEdit(e: FormEvent) {
    e.preventDefault();
    updateClient.mutate({
      name: form.name,
      company: form.company || undefined,
      email: form.email || undefined,
      phone: form.phone || undefined,
      city: form.city || undefined,
      address: form.address || undefined,
      website: form.website || undefined,
      source: form.source || undefined,
      // @ts-expect-error -- server accepts nextFollowUpDate (camelCase) via the same PATCH body
      nextFollowUpDate: form.next_follow_up_date || null,
      notes: form.notes || undefined,
      budget: form.budget || undefined,
    });
  }

  function handleActivitySubmit(e: FormEvent) {
    e.preventDefault();
    if (!activityContent.trim()) return;
    addActivity.mutate();
  }

  if (isLoading || !data) {
    return <p className="text-sm text-slate-500">Loading…</p>;
  }

  const { client, activities, projects, proposals, invoices, meetings } = data;

  return (
    <div className="space-y-6">
      <Link to="/crm?tab=contacts" className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-300">
        <ArrowLeft size={14} /> Back to CRM
      </Link>

      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className={`text-xl font-semibold ${client.name === PLACEHOLDER_NAME ? 'text-slate-500 italic' : 'text-slate-100'}`}>
              {client.name === PLACEHOLDER_NAME ? 'Name not given yet' : client.name}
            </h1>
            <span className={`rounded-full px-2 py-1 text-xs ${STATUS_STYLES[client.status]}`}>{client.status}</span>
          </div>
          {/* WhatsApp's own display name (often a nickname, not their real
              name) is shown separately — never used as the main name. */}
          {client.whatsapp_name && client.whatsapp_name !== client.name && (
            <p className="text-xs text-slate-500">WhatsApp name: {client.whatsapp_name}</p>
          )}
          {client.company && <p className="text-sm text-slate-500">{client.company}</p>}
        </div>
        {!editing && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={startEdit}>
              <Pencil size={14} /> Edit
            </Button>
            <Button variant="outline" onClick={handleDelete}>
              <Trash2 size={14} /> Delete
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-1">
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">Contact Info</h2>
              {editing && (
                <div className="flex gap-2">
                  <button onClick={saveEdit} className="text-emerald-400 hover:text-emerald-300">
                    <Check size={16} />
                  </button>
                  <button onClick={() => setEditing(false)} className="text-slate-500 hover:text-slate-300">
                    <X size={16} />
                  </button>
                </div>
              )}
            </div>

            {editing ? (
              <form onSubmit={saveEdit} className="space-y-2">
                <Input placeholder="Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                <Input placeholder="Company" value={form.company || ''} onChange={(e) => setForm({ ...form, company: e.target.value })} />
                <Input placeholder="Email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                <Input placeholder="Phone" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                <Input placeholder="City" value={form.city || ''} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                <Input placeholder="Address" value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                <Input placeholder="Website" value={form.website || ''} onChange={(e) => setForm({ ...form, website: e.target.value })} />
                <Input placeholder="Source (referral, ads...)" value={form.source || ''} onChange={(e) => setForm({ ...form, source: e.target.value })} />
                <Input placeholder="Budget (e.g. ₹50,000 - ₹1,00,000)" value={form.budget || ''} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Next follow-up</label>
                  <Input
                    type="date"
                    value={form.next_follow_up_date || ''}
                    onChange={(e) => setForm({ ...form, next_follow_up_date: e.target.value })}
                  />
                </div>
                <textarea
                  placeholder="Notes"
                  value={form.notes || ''}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent"
                  rows={3}
                />
              </form>
            ) : (
              <div className="space-y-2 text-sm text-slate-300">
                {client.email && (
                  <p className="flex items-center gap-2">
                    <Mail size={14} className="text-slate-500" /> {client.email}
                  </p>
                )}
                {client.phone && (
                  <p className="flex items-center gap-2">
                    <Phone size={14} className="text-slate-500" /> {client.phone}
                    {!client.phone_confirmed && (
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-400">not confirmed</span>
                    )}
                  </p>
                )}
                {client.city && (
                  <p className="flex items-center gap-2">
                    <MapPin size={14} className="text-slate-500" /> {client.city}
                  </p>
                )}
                {client.budget && (
                  <p className="flex items-center gap-2">
                    <Wallet size={14} className="text-slate-500" /> {client.budget}
                  </p>
                )}
                {client.website && (
                  <p className="flex items-center gap-2">
                    <Globe size={14} className="text-slate-500" /> {client.website}
                  </p>
                )}
                {client.address && (
                  <p className="flex items-center gap-2">
                    <MapPin size={14} className="text-slate-500" /> {client.address}
                  </p>
                )}
                {client.source && (
                  <p className="flex items-center gap-2">
                    <Tag size={14} className="text-slate-500" /> {client.source}
                  </p>
                )}
                {client.next_follow_up_date && (
                  <p className="flex items-center gap-2">
                    <CalendarClock size={14} className="text-slate-500" />
                    Follow up: {new Date(client.next_follow_up_date).toLocaleDateString('en-IN')}
                  </p>
                )}
                {client.notes && <p className="border-t border-surface-border pt-2 text-slate-400">{client.notes}</p>}
                {!client.email && !client.phone && !client.city && !client.website && !client.address && !client.budget && (
                  <p className="text-slate-500">No contact details yet — click Edit to add some.</p>
                )}
              </div>
            )}
          </Card>

          {(client.ai_services_interested || client.ai_summary || client.requirement_details || client.budget) && (
            <Card>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
                <ClipboardList size={14} /> What They Need
              </h2>
              {client.ai_services_interested && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {client.ai_services_interested.split(',').map((s) => (
                    <span key={s} className="rounded-full bg-accent/15 px-2.5 py-1 text-xs text-accent-hover">
                      {s.trim()}
                    </span>
                  ))}
                </div>
              )}
              <p className="text-sm text-slate-300">
                {client.ai_summary && client.ai_summary !== 'No specific requirement mentioned yet'
                  ? client.ai_summary
                  : 'Not established yet — nothing specific from them so far.'}
              </p>
              {client.requirement_details && (
                <div className="mt-3 border-t border-surface-border pt-3">
                  <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Detailed Requirement</p>
                  <p className="text-sm text-slate-300">{client.requirement_details}</p>
                </div>
              )}
              {client.budget && (
                <div className="mt-3 flex items-center gap-2 border-t border-surface-border pt-3">
                  <Wallet size={14} className="text-slate-500" />
                  <span className="text-sm text-slate-300">Budget: {client.budget}</span>
                </div>
              )}
            </Card>
          )}

          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Sparkles size={14} /> Lead Scoring
            </h2>
            {!client.ai_insights_generated_at ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-500">
                  Generate an AI-powered score, conversion estimate, follow-up timing, salesperson match, and a draft
                  first message for this lead.
                </p>
                <Button variant="outline" onClick={() => generateInsights.mutate()} disabled={generateInsights.isPending}>
                  {generateInsights.isPending ? 'Generating…' : 'Generate Insights'}
                </Button>
                {generateInsights.isError && <p className="text-xs text-red-400">Generation failed — please try again.</p>}
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="flex gap-4">
                  <div>
                    <p className="text-xs text-slate-500">Lead Score</p>
                    <p className="text-lg font-semibold text-slate-100">{client.ai_lead_score}/100</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Conversion Probability</p>
                    <p className="text-lg font-semibold text-slate-100">{client.ai_conversion_probability}%</p>
                  </div>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Recommended Owner</p>
                  <p className="text-slate-300">
                    {client.ai_recommended_owner_id
                      ? userNameById.get(client.ai_recommended_owner_id) || 'Unknown user'
                      : 'No confident recommendation'}
                  </p>
                  {client.ai_recommended_owner_reason && (
                    <p className="text-xs text-slate-500">{client.ai_recommended_owner_reason}</p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-slate-500">Follow-up Timing</p>
                  <p className="text-slate-300">
                    In {client.ai_follow_up_hours}h
                    {client.ai_recommended_follow_up_at &&
                      ` (${new Date(client.ai_recommended_follow_up_at).toLocaleString('en-IN')})`}
                  </p>
                  {client.ai_follow_up_reason && <p className="text-xs text-slate-500">{client.ai_follow_up_reason}</p>}
                </div>
                {client.ai_first_message && (
                  <div>
                    <p className="mb-1 text-xs text-slate-500">Draft First Message</p>
                    <textarea
                      readOnly
                      value={client.ai_first_message}
                      rows={4}
                      className="w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-300"
                    />
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-surface-border pt-2">
                  <p className="text-xs text-slate-500">Generated {timeAgo(client.ai_insights_generated_at)}</p>
                  <Button variant="outline" onClick={() => generateInsights.mutate()} disabled={generateInsights.isPending}>
                    {generateInsights.isPending ? 'Regenerating…' : 'Regenerate'}
                  </Button>
                </div>
                {generateInsights.isError && <p className="text-xs text-red-400">Regeneration failed — please try again.</p>}
              </div>
            )}
          </Card>

          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
              <KanbanSquare size={14} /> Projects ({projects.length})
            </h2>
            {projects.length === 0 && <p className="text-xs text-slate-500">No linked projects.</p>}
            {projects.map((p) => (
              <div key={p.id} className="border-b border-surface-border py-2 text-sm last:border-0">
                <p className="text-slate-200">{p.name}</p>
                <p className="text-xs text-slate-500">{p.status}</p>
              </div>
            ))}
          </Card>

          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
              <FileText size={14} /> Proposals ({proposals.length})
            </h2>
            {proposals.length === 0 && <p className="text-xs text-slate-500">No linked proposals.</p>}
            {proposals.map((p) => (
              <div key={p.id} className="flex justify-between border-b border-surface-border py-2 text-sm last:border-0">
                <span className="text-slate-200">{p.title}</span>
                <span className="text-slate-500">{money(p.total_amount)}</span>
              </div>
            ))}
          </Card>

          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Receipt size={14} /> Invoices ({invoices.length})
            </h2>
            {invoices.length === 0 && <p className="text-xs text-slate-500">No linked invoices.</p>}
            {invoices.map((inv) => (
              <div key={inv.id} className="flex justify-between border-b border-surface-border py-2 text-sm last:border-0">
                <span className="text-slate-200">{inv.invoice_number}</span>
                <span className="text-slate-500">{money(inv.total_amount)}</span>
              </div>
            ))}
          </Card>

          {meetings.length > 0 && (
            <Card>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
                <CalendarDays size={14} /> Meetings ({meetings.length})
              </h2>
              {meetings.map((m) => (
                <div key={m.id} className="border-b border-surface-border py-2 text-sm last:border-0">
                  <p className="text-slate-200">{m.title}</p>
                  <p className="text-xs text-slate-500">{new Date(m.scheduled_at).toLocaleString('en-IN')}</p>
                </div>
              ))}
            </Card>
          )}
        </div>

        <div className="lg:col-span-2">
          <Card>
            <h2 className="mb-3 text-sm font-semibold text-slate-200">Activity Timeline</h2>

            <form onSubmit={handleActivitySubmit} className="mb-4 space-y-2 border-b border-surface-border pb-4">
              <div className="flex gap-2">
                <select
                  value={activityType}
                  onChange={(e) => setActivityType(e.target.value as Activity['type'])}
                  className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <option value="note">Note</option>
                  <option value="call">Call</option>
                  <option value="meeting">Meeting</option>
                  <option value="email">Email</option>
                </select>
                <input
                  value={activityContent}
                  onChange={(e) => setActivityContent(e.target.value)}
                  placeholder="Log a note, call, meeting…"
                  className="flex-1 rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent"
                />
                <Button type="submit" disabled={addActivity.isPending || !activityContent.trim()}>
                  <Plus size={14} />
                </Button>
              </div>
            </form>

            <div className="space-y-3">
              {activities.length === 0 && <p className="text-sm text-slate-500">No activity logged yet.</p>}
              {activities.map((a) => (
                <div key={a.id} className="flex gap-3 border-b border-surface-border pb-3 last:border-0">
                  <span className="mt-0.5 shrink-0 rounded-full bg-accent/15 px-2 py-1 text-[10px] uppercase text-accent-hover">
                    {ACTIVITY_LABELS[a.type]}
                  </span>
                  <div className="flex-1">
                    <p className="text-sm text-slate-300">{a.content}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {a.created_by_name || 'System'} · {new Date(a.created_at).toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
