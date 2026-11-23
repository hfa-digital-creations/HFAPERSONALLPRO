import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Ticket, Plus, Check, Ban } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

const FEATURE_LABELS: Record<string, string> = {
  crm: 'CRM',
  support: 'Support',
  projects: 'Projects',
  finance: 'Finance',
  hr: 'HR',
  marketing: 'Marketing',
  research: 'Research',
  website: 'Website',
  analytics: 'Analytics',
  knowledge: 'Knowledge',
  documents: 'Documents',
  automation: 'Automation',
};

interface Plan {
  id: string;
  name: string;
  price: string;
  billing_interval: 'monthly' | 'yearly';
  description: string | null;
  is_active: boolean;
  featureKeys: string[];
  chatbot_credits_included: number | null;
}

interface Voucher {
  id: string;
  code: string;
  discount_type: 'percentage' | 'fixed_amount' | 'free_trial_days';
  discount_value: string;
  plan_name: string | null;
  max_redemptions: number | null;
  times_redeemed: number;
  expires_at: string | null;
  is_active: boolean;
}

function PlanForm({ plan, featureKeys, onDone }: { plan?: Plan; featureKeys: string[]; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(plan?.name ?? '');
  const [price, setPrice] = useState(plan?.price ?? '');
  const [billingInterval, setBillingInterval] = useState<'monthly' | 'yearly'>(plan?.billing_interval ?? 'monthly');
  const [description, setDescription] = useState(plan?.description ?? '');
  const [selected, setSelected] = useState<Set<string>>(new Set(plan?.featureKeys ?? []));
  const [chatbotCredits, setChatbotCredits] = useState(plan?.chatbot_credits_included?.toString() ?? '');

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        name,
        price: Number(price),
        billingInterval,
        description: description || undefined,
        featureKeys: Array.from(selected),
        chatbotCreditsIncluded: chatbotCredits.trim() ? Number(chatbotCredits) : undefined,
      };
      return plan ? (await api.patch(`/plans/${plan.id}`, body)).data : (await api.post('/plans', body)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      onDone();
    },
  });

  function toggleFeature(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !price.trim()) return;
    save.mutate();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-lg border border-surface-border p-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Input placeholder="Plan name" value={name} onChange={(e) => setName(e.target.value)} required />
        <Input type="number" placeholder="Price (₹)" value={price} onChange={(e) => setPrice(e.target.value)} required min={0} step="0.01" />
        <select value={billingInterval} onChange={(e) => setBillingInterval(e.target.value as 'monthly' | 'yearly')} className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100">
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
      </div>
      <Input placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
      <Input
        type="number"
        placeholder="Chatbot credits included per cycle (optional — leave blank for unlimited)"
        value={chatbotCredits}
        onChange={(e) => setChatbotCredits(e.target.value)}
        min={0}
      />
      <div>
        <p className="mb-1.5 text-xs text-slate-500">Features included in this plan</p>
        <div className="flex flex-wrap gap-2">
          {featureKeys.map((key) => (
            <label key={key} className="flex items-center gap-1.5 rounded-full border border-surface-border px-2.5 py-1 text-xs text-slate-300">
              <input type="checkbox" checked={selected.has(key)} onChange={() => toggleFeature(key)} className="cursor-pointer accent-accent" />
              {FEATURE_LABELS[key] || key}
            </label>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : plan ? 'Save Changes' : 'Create Plan'}</Button>
        <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
      </div>
      {save.isError && <p className="text-sm text-red-400">{(save.error as any)?.response?.data?.error ?? 'Failed to save plan'}</p>}
    </form>
  );
}

function PlansTab() {
  const queryClient = useQueryClient();
  const [showNewForm, setShowNewForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{ plans: Plan[]; featureKeys: string[] }>({
    queryKey: ['plans'],
    queryFn: async () => (await api.get('/plans')).data,
  });

  const toggleActive = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => (await api.patch(`/plans/${id}`, { isActive })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['plans'] }),
  });

  const deletePlan = useMutation({
    mutationFn: async (id: string) => api.delete(`/plans/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['plans'] }),
  });

  async function handleDelete(plan: Plan) {
    if (await confirmAction({ title: 'Delete this plan?', message: `"${plan.name}" will be permanently removed. Fails if any organization is currently on it.` })) {
      deletePlan.mutate(plan.id);
    }
  }

  const plans = data?.plans ?? [];
  const featureKeys = data?.featureKeys ?? [];

  return (
    <div className="space-y-4">
      <Card>
        <div className="mb-1 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <CreditCard size={15} /> Plans
          </h2>
          <Button variant="outline" onClick={() => setShowNewForm((v) => !v)}>
            <Plus size={14} /> New Plan
          </Button>
        </div>
        <p className="mb-4 text-xs text-slate-500">
          Custom pricing plans, each unlocking a specific set of features for whichever organizations are assigned to it.
        </p>

        {showNewForm && <div className="mb-4"><PlanForm featureKeys={featureKeys} onDone={() => setShowNewForm(false)} /></div>}
        {isLoading && <p className="text-sm text-slate-500">Loading…</p>}

        <div className="space-y-2">
          {plans.map((plan) => (
            <div key={plan.id} className={plan.is_active ? '' : 'opacity-50'}>
              {editingId === plan.id ? (
                <PlanForm plan={plan} featureKeys={featureKeys} onDone={() => setEditingId(null)} />
              ) : (
                <div className="rounded-lg border border-surface-border px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-[150px] flex-1">
                      <p className="text-sm text-slate-200">{plan.name}</p>
                      <p className="text-xs text-slate-500">
                        ₹{Number(plan.price).toLocaleString('en-IN')} / {plan.billing_interval}
                        {plan.chatbot_credits_included != null ? ` · ${plan.chatbot_credits_included} chatbot credits` : ''}
                      </p>
                    </div>
                    <button onClick={() => setEditingId(plan.id)} className="text-xs text-accent-hover hover:underline">Edit</button>
                    <button
                      onClick={() => toggleActive.mutate({ id: plan.id, isActive: !plan.is_active })}
                      className={`rounded-full px-2 py-0.5 text-xs ${plan.is_active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-400'}`}
                    >
                      {plan.is_active ? 'Active' : 'Inactive'}
                    </button>
                    <button onClick={() => handleDelete(plan)} className="text-xs text-red-400 hover:underline">Delete</button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {plan.featureKeys.length === 0 ? (
                      <span className="text-xs text-slate-600">No features included</span>
                    ) : (
                      plan.featureKeys.map((key) => (
                        <span key={key} className="rounded-full bg-surface-raised px-2 py-0.5 text-[11px] text-slate-400">{FEATURE_LABELS[key] || key}</span>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
          {plans.length === 0 && !isLoading && <p className="text-sm text-slate-500">No plans created yet.</p>}
        </div>
      </Card>
    </div>
  );
}

function VouchersTab() {
  const queryClient = useQueryClient();
  const [showNewForm, setShowNewForm] = useState(false);
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed_amount' | 'free_trial_days'>('percentage');
  const [discountValue, setDiscountValue] = useState('');
  const [maxRedemptions, setMaxRedemptions] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const { data, isLoading } = useQuery<{ vouchers: Voucher[] }>({
    queryKey: ['vouchers'],
    queryFn: async () => (await api.get('/vouchers')).data,
  });

  const createVoucher = useMutation({
    mutationFn: async () =>
      (
        await api.post('/vouchers', {
          code: code.trim() || undefined,
          discountType,
          discountValue: Number(discountValue),
          maxRedemptions: maxRedemptions ? Number(maxRedemptions) : undefined,
          expiresAt: expiresAt || undefined,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vouchers'] });
      setCode('');
      setDiscountValue('');
      setMaxRedemptions('');
      setExpiresAt('');
      setShowNewForm(false);
    },
  });

  const toggleActive = useMutation({
    mutationFn: async ({ id, activate }: { id: string; activate: boolean }) =>
      (await api.post(`/vouchers/${id}/${activate ? 'reactivate' : 'deactivate'}`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['vouchers'] }),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!discountValue.trim()) return;
    createVoucher.mutate();
  }

  const vouchers = data?.vouchers ?? [];
  const discountLabel = (v: Voucher) =>
    v.discount_type === 'percentage' ? `${v.discount_value}% off`
    : v.discount_type === 'fixed_amount' ? `₹${v.discount_value} off`
    : `${v.discount_value} free trial day(s)`;

  return (
    <Card>
      <div className="mb-1 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Ticket size={15} /> Vouchers
        </h2>
        <Button variant="outline" onClick={() => setShowNewForm((v) => !v)}>
          <Plus size={14} /> New Voucher
        </Button>
      </div>
      <p className="mb-4 text-xs text-slate-500">Every code is HFA-prefixed. Applied to an organization from its card below.</p>

      {showNewForm && (
        <form onSubmit={handleSubmit} className="mb-4 grid grid-cols-1 gap-2 rounded-lg border border-surface-border p-3 sm:grid-cols-2">
          <Input placeholder="Code (blank = auto-generate HFA-XXXXXXXX)" value={code} onChange={(e) => setCode(e.target.value)} />
          <select value={discountType} onChange={(e) => setDiscountType(e.target.value as any)} className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100">
            <option value="percentage">Percentage off</option>
            <option value="fixed_amount">Fixed amount off (₹)</option>
            <option value="free_trial_days">Free trial days</option>
          </select>
          <Input type="number" placeholder="Value" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} required min={0} step="0.01" />
          <Input type="number" placeholder="Max redemptions (optional)" value={maxRedemptions} onChange={(e) => setMaxRedemptions(e.target.value)} min={1} />
          <Input type="date" placeholder="Expires (optional)" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={createVoucher.isPending}>{createVoucher.isPending ? 'Creating…' : 'Create Voucher'}</Button>
            <Button type="button" variant="outline" onClick={() => setShowNewForm(false)}>Cancel</Button>
          </div>
          {createVoucher.isError && (
            <p className="text-sm text-red-400 sm:col-span-2">{(createVoucher.error as any)?.response?.data?.error ?? 'Failed to create voucher'}</p>
          )}
        </form>
      )}

      {isLoading && <p className="text-sm text-slate-500">Loading…</p>}

      <div className="space-y-1.5">
        {vouchers.map((v) => (
          <div key={v.id} className={`flex flex-wrap items-center gap-2 rounded-lg border border-surface-border px-3 py-2 ${v.is_active ? '' : 'opacity-50'}`}>
            <div className="min-w-[160px] flex-1">
              <p className="font-mono text-sm text-slate-200">{v.code}</p>
              <p className="text-xs text-slate-500">
                {discountLabel(v)}{v.plan_name ? ` · ${v.plan_name} only` : ''} · {v.times_redeemed}{v.max_redemptions ? `/${v.max_redemptions}` : ''} redeemed
                {v.expires_at ? ` · expires ${new Date(v.expires_at).toLocaleDateString()}` : ''}
              </p>
            </div>
            <button
              onClick={() => toggleActive.mutate({ id: v.id, activate: !v.is_active })}
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${v.is_active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-400'}`}
            >
              {v.is_active ? <Check size={11} /> : <Ban size={11} />}
              {v.is_active ? 'Active' : 'Inactive'}
            </button>
          </div>
        ))}
        {vouchers.length === 0 && !isLoading && <p className="text-sm text-slate-500">No vouchers created yet.</p>}
      </div>
    </Card>
  );
}

export function PlansVouchersTabs() {
  const [tab, setTab] = useState<'plans' | 'vouchers'>('plans');
  return (
    <div className="space-y-4">
      <div className="flex gap-2 border-b border-surface-border">
        {(['plans', 'vouchers'] as const).map((key) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 text-sm capitalize ${tab === key ? 'border-b-2 border-accent text-slate-100' : 'text-slate-500 hover:text-slate-300'}`}
          >
            {key}
          </button>
        ))}
      </div>
      {tab === 'plans' && <PlansTab />}
      {tab === 'vouchers' && <VouchersTab />}
    </div>
  );
}
