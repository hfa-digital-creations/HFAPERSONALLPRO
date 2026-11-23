import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Archive, ChevronDown, ChevronRight, Copy, ExternalLink, Loader2, Pause, Pencil, Play, Plus, Search, Sparkles, Users, Wallet, X } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { openMetaConnect } from '@/lib/metaConnect';
import { MetaCampaignAgent } from '@/components/crm/MetaCampaignAgent';
import { toast } from '@/store/toast.store';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface AdAccount {
  id: string;
  ad_account_id: string;
  name: string;
  currency: string;
}
interface ManageMeta {
  objectives: Record<string, { label: string }>;
  ctaTypes: string[];
  permissions: { canManage: boolean; error?: string };
  pages: { page_id: string; name: string; instagram_business_account_id: string | null }[];
}
interface Campaign {
  campaign_id: string;
  name: string;
  status: string;
  objective: string;
  daily_budget: string | null;
  lifetime_budget: string | null;
  ad_sets: { ad_set_id: string; name: string; status: string; daily_budget: string | null; lifetime_budget: string | null }[];
  last30: { spend: number; clicks: number; impressions: number; reach: number } | null;
}
type Place = { key: string; name: string; region?: string };
type Interest = { id: string; name: string; audienceSize?: number | null };

interface Draft {
  name: string;
  objective: string;
  pageId: string;
  leadFormId: string;
  budgetType: 'daily' | 'lifetime';
  budget: string;
  startTime: string;
  endTime: string;
  cities: Place[];
  radiusKm: number;
  ageMin: number;
  ageMax: number;
  genders: 'all' | 'men' | 'women';
  interests: Interest[];
  customAudiences: { id: string; name: string }[];
  excludedAudiences: { id: string; name: string }[];
  advantageAudience: boolean;
  primaryText: string;
  headline: string;
  description: string;
  link: string;
  cta: string;
}

const EMPTY: Draft = {
  name: '',
  objective: 'whatsapp',
  pageId: '',
  leadFormId: '',
  budgetType: 'daily',
  budget: '500',
  startTime: '',
  endTime: '',
  cities: [],
  radiusKm: 15,
  ageMin: 18,
  ageMax: 65,
  genders: 'all',
  interests: [],
  customAudiences: [],
  excludedAudiences: [],
  advantageAudience: true,
  primaryText: '',
  headline: '',
  description: '',
  link: '',
  cta: 'LEARN_MORE',
};
const fieldCls =
  'w-full rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent';
const errorText = (err: unknown) => (err as { response?: { data?: { error?: string } } }).response?.data?.error || 'Something went wrong';
const inr = (minor: string | number | null) => (minor == null ? '—' : `₹${(Number(minor) / 100).toLocaleString('en-IN')}`);

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function SearchPicker<T extends { name: string }>({
  label,
  placeholder,
  endpoint,
  adAccountId,
  selected,
  onAdd,
  onRemove,
  getKey,
  render,
}: {
  label: string;
  placeholder: string;
  endpoint: string;
  adAccountId: string;
  selected: T[];
  onAdd: (t: T) => void;
  onRemove: (t: T) => void;
  getKey: (t: T) => string;
  render: (t: T) => string;
}) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const { data, isFetching } = useQuery<{ results: T[] }>({
    queryKey: [endpoint, adAccountId, dq],
    queryFn: async () => (await api.get(`/crm/meta/manage/${endpoint}`, { params: { adAccountId, q: dq } })).data,
    enabled: dq.trim().length >= 2,
  });
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-slate-400">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {selected.map((s) => (
          <span key={getKey(s)} className="inline-flex items-center gap-1 rounded-full bg-accent/20 px-2 py-0.5 text-xs text-accent-hover">
            {s.name}
            <button type="button" onClick={() => onRemove(s)} aria-label={`Remove ${s.name}`}>
              <X size={11} />
            </button>
          </span>
        ))}
      </div>
      <div className="relative">
        <Search size={14} className="absolute left-2.5 top-2.5 text-slate-500" />
        <input className={clsx(fieldCls, 'pl-8')} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
        {isFetching && <Loader2 size={14} className="absolute right-2.5 top-2.5 animate-spin text-slate-500" />}
      </div>
      {dq.trim().length >= 2 && data?.results && (
        <div className="max-h-40 overflow-y-auto rounded-lg border border-surface-border bg-surface">
          {data.results.length === 0 && <p className="p-2 text-xs text-slate-500">No matches</p>}
          {data.results
            .filter((r) => !selected.some((s) => getKey(s) === getKey(r)))
            .map((r) => (
              <button
                key={getKey(r)}
                type="button"
                onClick={() => {
                  onAdd(r);
                  setQ('');
                }}
                className="block w-full px-3 py-1.5 text-left text-xs text-slate-300 hover:bg-surface-raised"
              >
                {render(r)}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

function CreateWizard({ adAccount, meta, initial, onClose, onCreated }: { adAccount: AdAccount; meta: ManageMeta; initial: Draft; onClose: () => void; onCreated: () => void }) {
  const [d, setD] = useState<Draft>({ ...initial, pageId: initial.pageId || meta.pages[1]?.page_id || meta.pages[0]?.page_id || '' });
  const [step, setStep] = useState(1);
  const [image, setImage] = useState<File | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const { data: audiences } = useQuery<{ audiences: Audience[] }>({
    queryKey: ['meta-audiences', adAccount.ad_account_id],
    queryFn: async () => (await api.get('/crm/meta/manage/audiences', { params: { adAccountId: adAccount.ad_account_id } })).data,
  });
  const { data: forms } = useQuery<{ forms: { id: string; name: string }[] }>({
    queryKey: ['meta-lead-forms', d.pageId],
    queryFn: async () => (await api.get(`/crm/meta/manage/pages/${d.pageId}/lead-forms`)).data,
    enabled: d.objective === 'leads' && !!d.pageId,
  });

  const create = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append(
        'data',
        JSON.stringify({
          adAccountId: adAccount.ad_account_id,
          name: d.name,
          objective: d.objective,
          pageId: d.pageId,
          instagramActorId: meta.pages.find((p) => p.page_id === d.pageId)?.instagram_business_account_id || undefined,
          leadFormId: d.leadFormId || undefined,
          budgetType: d.budgetType,
          budget: Number(d.budget),
          startTime: d.startTime ? new Date(d.startTime).toISOString() : undefined,
          endTime: d.endTime ? new Date(d.endTime).toISOString() : undefined,
          audience: {
            cities: d.cities,
            radiusKm: d.radiusKm,
            ageMin: d.ageMin,
            ageMax: d.ageMax,
            genders: d.genders,
            interests: d.interests,
            customAudiences: d.customAudiences,
            excludedAudiences: d.excludedAudiences,
            advantageAudience: d.advantageAudience,
          },
          primaryText: d.primaryText,
          headline: d.headline || undefined,
          description: d.description || undefined,
          link: d.link || undefined,
          cta: d.objective === 'leads' || d.objective === 'whatsapp' ? undefined : d.cta,
        })
      );
      if (image) fd.append('image', image);
      return (await api.post('/crm/meta/manage/campaigns', fd)).data.result;
    },
    onSuccess: () => {
      toast.success('Campaign created — it is PAUSED. Review it, then press Activate.');
      onCreated();
    },
    onError: (err) => toast.error(errorText(err)),
  });

  const step1Ok = d.name.trim() && d.pageId && (d.objective !== 'leads' || d.leadFormId) && (d.objective !== 'traffic' || d.link);
  const step2Ok = Number(d.budget) > 0 && (d.budgetType === 'daily' || d.endTime);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
      <div className="flex h-full w-full max-w-2xl flex-col bg-background shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-surface-border px-5 py-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">New Meta campaign</h2>
            <p className="text-xs text-slate-500">
              {adAccount.name} · Step {step} of 3 · {['Campaign', 'Audience & budget', 'Ad'][step - 1]}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-surface-raised" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {step === 1 && (
            <>
              <label className="block space-y-1 text-xs text-slate-400">
                <span>Campaign name</span>
                <Input value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Salem bridal — WhatsApp — Dec" />
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(meta.objectives).map(([k, o]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => set('objective', k)}
                    className={clsx('rounded-xl border p-3 text-left text-sm', d.objective === k ? 'border-accent bg-accent/10 text-slate-100' : 'border-surface-border text-slate-300 hover:border-accent/40')}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <label className="block space-y-1 text-xs text-slate-400">
                <span>Facebook page</span>
                <select className={fieldCls} value={d.pageId} onChange={(e) => set('pageId', e.target.value)}>
                  {meta.pages.map((p) => (
                    <option key={p.page_id} value={p.page_id}>
                      {p.name}
                      {p.instagram_business_account_id ? ' (+ Instagram)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              {d.objective === 'leads' && (
                <label className="block space-y-1 text-xs text-slate-400">
                  <span>Instant form</span>
                  <select className={fieldCls} value={d.leadFormId} onChange={(e) => set('leadFormId', e.target.value)}>
                    <option value="">{forms ? (forms.forms.length ? 'Choose a form…' : 'No active forms on this page — create one in Meta first') : 'Loading forms…'}</option>
                    {forms?.forms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {d.objective === 'whatsapp' && <p className="text-xs text-slate-500">The page must be linked to your WhatsApp Business number in Meta.</p>}
              {(d.objective === 'traffic' || d.objective === 'awareness') && (
                <label className="block space-y-1 text-xs text-slate-400">
                  <span>Website link{d.objective === 'awareness' ? ' (optional)' : ''}</span>
                  <Input value={d.link} onChange={(e) => set('link', e.target.value)} placeholder="https://…" />
                </label>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <SearchPicker<Place>
                label="Cities (radius applies to each)"
                placeholder="Search a city, e.g. Salem"
                endpoint="locations"
                adAccountId={adAccount.ad_account_id}
                selected={d.cities}
                onAdd={(c) => set('cities', [...d.cities, c])}
                onRemove={(c) => set('cities', d.cities.filter((x) => x.key !== c.key))}
                getKey={(c) => c.key}
                render={(c) => `${c.name}${c.region ? `, ${c.region}` : ''}`}
              />
              <p className="text-[11px] text-slate-500">No city = all of India.</p>
              <div className="grid gap-3 sm:grid-cols-4">
                <label className="space-y-1 text-xs text-slate-400">
                  <span>Radius (km)</span>
                  <Input type="number" min={1} max={80} value={d.radiusKm} onChange={(e) => set('radiusKm', Number(e.target.value))} />
                </label>
                <label className="space-y-1 text-xs text-slate-400">
                  <span>Age from</span>
                  <Input type="number" min={18} max={65} value={d.ageMin} onChange={(e) => set('ageMin', Number(e.target.value))} />
                </label>
                <label className="space-y-1 text-xs text-slate-400">
                  <span>Age to</span>
                  <Input type="number" min={18} max={65} value={d.ageMax} onChange={(e) => set('ageMax', Number(e.target.value))} />
                </label>
                <label className="space-y-1 text-xs text-slate-400">
                  <span>Gender</span>
                  <select className={fieldCls} value={d.genders} onChange={(e) => set('genders', e.target.value as Draft['genders'])}>
                    <option value="all">All</option>
                    <option value="women">Women</option>
                    <option value="men">Men</option>
                  </select>
                </label>
              </div>
              <SearchPicker<Interest>
                label="Interests"
                placeholder="Search interests, e.g. weddings"
                endpoint="interests"
                adAccountId={adAccount.ad_account_id}
                selected={d.interests}
                onAdd={(i) => set('interests', [...d.interests, i])}
                onRemove={(i) => set('interests', d.interests.filter((x) => x.id !== i.id))}
                getKey={(i) => i.id}
                render={(i) => `${i.name}${i.audienceSize ? ` · ~${Number(i.audienceSize).toLocaleString('en-IN')}` : ''}`}
              />
              {!!audiences?.audiences.length && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ['customAudiences', 'Show to these audiences'],
                      ['excludedAudiences', "Don't show to (e.g. existing clients)"],
                    ] as const
                  ).map(([key, title]) => (
                    <div key={key} className="space-y-1">
                      <p className="text-xs text-slate-400">{title}</p>
                      <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-surface-border p-2">
                        {audiences.audiences.map((a) => (
                          <label key={a.id} className="flex items-center gap-2 text-xs text-slate-300">
                            <input
                              type="checkbox"
                              checked={d[key].some((x) => x.id === a.id)}
                              onChange={(e) => set(key, e.target.checked ? [...d[key], { id: a.id, name: a.name }] : d[key].filter((x) => x.id !== a.id))}
                            />
                            {a.name} <span className="text-slate-500">· {a.size}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <label className="flex items-center gap-2 text-xs text-slate-400">
                <input type="checkbox" checked={d.advantageAudience} onChange={(e) => set('advantageAudience', e.target.checked)} />
                Let Meta expand the audience when it finds better results (Advantage+ audience)
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-xs text-slate-400">
                  <span>Budget type</span>
                  <select className={fieldCls} value={d.budgetType} onChange={(e) => set('budgetType', e.target.value as Draft['budgetType'])}>
                    <option value="daily">Per day</option>
                    <option value="lifetime">Total (lifetime)</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs text-slate-400">
                  <span>Amount (₹)</span>
                  <Input type="number" min={1} value={d.budget} onChange={(e) => set('budget', e.target.value)} />
                </label>
                <div />
                <label className="space-y-1 text-xs text-slate-400">
                  <span>Start (optional)</span>
                  <input type="datetime-local" className={fieldCls} value={d.startTime} onChange={(e) => set('startTime', e.target.value)} />
                </label>
                <label className="space-y-1 text-xs text-slate-400">
                  <span>End {d.budgetType === 'lifetime' ? '(required)' : '(optional)'}</span>
                  <input type="datetime-local" className={fieldCls} value={d.endTime} onChange={(e) => set('endTime', e.target.value)} />
                </label>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <label className="block space-y-1 text-xs text-slate-400">
                <span>Primary text</span>
                <textarea className={clsx(fieldCls, 'min-h-[90px]')} value={d.primaryText} onChange={(e) => set('primaryText', e.target.value)} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs text-slate-400">
                  <span>Headline</span>
                  <Input value={d.headline} maxLength={255} onChange={(e) => set('headline', e.target.value)} />
                </label>
                <label className="space-y-1 text-xs text-slate-400">
                  <span>Description</span>
                  <Input value={d.description} maxLength={255} onChange={(e) => set('description', e.target.value)} />
                </label>
              </div>
              {(d.objective === 'traffic' || d.objective === 'awareness') && (
                <label className="block space-y-1 text-xs text-slate-400">
                  <span>Button</span>
                  <select className={fieldCls} value={d.cta} onChange={(e) => set('cta', e.target.value)}>
                    {meta.ctaTypes.filter((c) => c !== 'WHATSAPP_MESSAGE').map((c) => (
                      <option key={c} value={c}>
                        {c.replace(/_/g, ' ').toLowerCase()}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block space-y-1 text-xs text-slate-400">
                <span>Image (JPG/PNG, 1080×1080 recommended)</span>
                <input type="file" accept="image/jpeg,image/png" onChange={(e) => setImage(e.target.files?.[0] || null)} className="block text-xs text-slate-300" />
              </label>
              {image && <img src={URL.createObjectURL(image)} alt="Ad preview" className="max-h-56 rounded-lg border border-surface-border object-contain" />}
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                The campaign, ad set and ad are created <b>paused</b>. Nothing is spent until you press Activate in the list.
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-surface-border px-5 py-3">
          <Button variant="outline" onClick={() => (step === 1 ? onClose() : setStep(step - 1))}>
            {step === 1 ? 'Cancel' : 'Back'}
          </Button>
          {step < 3 ? (
            <Button onClick={() => setStep(step + 1)} disabled={step === 1 ? !step1Ok : !step2Ok}>
              Next
            </Button>
          ) : (
            <Button onClick={() => create.mutate()} disabled={create.isPending || !d.primaryText.trim()}>
              {create.isPending ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Create (paused)
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

interface Audience {
  id: string;
  name: string;
  subtype: string;
  size: string;
  status: string | null;
}
interface Billing {
  name: string;
  currency: string;
  status: string;
  healthy: boolean;
  amountSpent: number;
  balance: number;
  spendCap: number | null;
  prepaid: boolean;
  fundingSource: string | null;
  billingUrl: string;
  adsManagerUrl: string;
}
const rupees = (n: number) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

function BillingCard({ adAccountId, canManage }: { adAccountId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const { data, error } = useQuery<{ billing: Billing }>({
    queryKey: ['meta-billing', adAccountId],
    queryFn: async () => (await api.get('/crm/meta/manage/billing', { params: { adAccountId } })).data,
    refetchInterval: 60000,
  });
  const cap = useMutation({
    mutationFn: async (value: number) => api.post('/crm/meta/manage/billing/spend-cap', { adAccountId, rupees: value }),
    onSuccess: () => {
      toast.success('Spending limit updated on Meta');
      qc.invalidateQueries({ queryKey: ['meta-billing', adAccountId] });
    },
    onError: (err) => toast.error(errorText(err)),
  });
  if (error) return null;
  const b = data?.billing;
  if (!b) return <Card className="p-4 text-sm text-slate-400">Loading account…</Card>;
  const capReached = b.spendCap != null && b.amountSpent >= b.spendCap - 1;
  const noFunds = b.prepaid && b.balance <= 0 && /₹0\.00|0\.00/.test(b.fundingSource || '');
  const blocked = !b.healthy || capReached || noFunds;

  function editCap() {
    const v = window.prompt(
      `New account spending limit in ₹ (spent so far ${rupees(b!.amountSpent)}). Enter 0 to remove the limit.`,
      b!.spendCap ? String(Math.ceil(b!.amountSpent + 5000)) : '0'
    );
    if (v === null || !(Number(v) >= 0)) return;
    if (Number(v) > 0 && Number(v) <= b!.amountSpent) return toast.error('The limit must be higher than what has already been spent.');
    cap.mutate(Number(v));
  }

  return (
    <Card className={clsx('space-y-3 p-4', blocked && 'border-red-500/40')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wallet size={16} className="text-accent-hover" />
          <p className="text-sm font-semibold text-slate-100">Account & billing</p>
          <span className={clsx('rounded-full px-2 py-0.5 text-[11px]', b.healthy ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300')}>{b.status}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={b.billingUrl} target="_blank" rel="noreferrer">
            <Button>
              <Wallet size={14} /> Add funds
            </Button>
          </a>
          <Button variant="outline" onClick={editCap} disabled={!canManage || cap.isPending} title={canManage ? '' : 'Reconnect Meta first'}>
            <Pencil size={14} /> Spending limit
          </Button>
          <a href={b.adsManagerUrl} target="_blank" rel="noreferrer">
            <Button variant="outline">
              <ExternalLink size={14} /> Ads Manager
            </Button>
          </a>
        </div>
      </div>
      <div className="grid gap-3 text-sm sm:grid-cols-4">
        <div>
          <p className="text-xs text-slate-500">{b.prepaid ? 'Available funds' : 'Payment method'}</p>
          <p className="text-slate-100">{b.fundingSource || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Amount spent (lifetime)</p>
          <p className="text-slate-100">{rupees(b.amountSpent)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Spending limit</p>
          <p className="text-slate-100">{b.spendCap ? rupees(b.spendCap) : 'No limit'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">{b.prepaid ? 'Account type' : 'Amount due'}</p>
          <p className="text-slate-100">{b.prepaid ? 'Prepaid' : rupees(b.balance)}</p>
        </div>
      </div>
      {blocked && (
        <p className="flex items-start gap-2 rounded-lg bg-red-500/10 p-3 text-xs text-red-200">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          Ads in this account can't deliver right now:
          {noFunds && ' there are no prepaid funds — use “Add funds” (Meta only allows payments on its own billing page).'}
          {capReached && ' the account spending limit has been reached — raise or remove it with “Spending limit”.'}
          {!b.healthy && ` the account is ${b.status.toLowerCase()} — resolve it in Meta's billing page.`}
        </p>
      )}
    </Card>
  );
}

interface Detail {
  adSets: { id: string; name: string; status: string; effective_status: string; daily_budget?: string; lifetime_budget?: string }[];
  ads: { id: string; name: string; status: string; effectiveStatus: string; adSetId: string; thumbnail: string | null; text: string | null }[];
  last7: { spend: number; impressions: number; reach: number; clicks: number; ctr: number; cpc: number; leads: number; messages: number };
}

function CampaignDetailPanel({ adAccountId, campaignId, canManage }: { adAccountId: string; campaignId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const key = ['meta-campaign-detail', campaignId];
  const { data, isLoading, error } = useQuery<Detail>({
    queryKey: key,
    queryFn: async () => (await api.get(`/crm/meta/manage/campaigns/${campaignId}/detail`, { params: { adAccountId } })).data,
  });
  const status = useMutation({
    mutationFn: async ({ id, value }: { id: string; value: string }) => api.post(`/crm/meta/manage/objects/${id}/status`, { adAccountId, status: value }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (err) => toast.error(errorText(err)),
  });
  const budget = useMutation({
    mutationFn: async ({ id, daily }: { id: string; daily: number }) => api.post(`/crm/meta/manage/objects/${id}/budget`, { adAccountId, daily }),
    onSuccess: () => {
      toast.success('Budget updated');
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (err) => toast.error(errorText(err)),
  });
  if (isLoading) return <p className="px-4 pb-3 text-xs text-slate-500">Loading from Meta…</p>;
  if (error || !data) return <p className="px-4 pb-3 text-xs text-red-400">{errorText(error)}</p>;
  const l = data.last7;
  const toggle = (id: string, s: string) => (
    <Button
      variant="ghost"
      className="!px-1.5"
      disabled={!canManage}
      title={s === 'ACTIVE' ? 'Pause' : 'Activate'}
      onClick={() => status.mutate({ id, value: s === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' })}
    >
      {s === 'ACTIVE' ? <Pause size={13} /> : <Play size={13} />}
    </Button>
  );

  return (
    <div className="space-y-3 bg-surface-raised/30 px-4 pb-4 pt-2 text-xs">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {(
          [
            ['Spend (7d)', rupees(l.spend)],
            ['Impressions', l.impressions.toLocaleString('en-IN')],
            ['Reach', l.reach.toLocaleString('en-IN')],
            ['Clicks', l.clicks.toLocaleString('en-IN')],
            ['CTR', `${l.ctr.toFixed(2)}%`],
            ['CPC', rupees(l.cpc)],
            ['Leads', String(l.leads)],
            ['WhatsApp chats', String(l.messages)],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-lg bg-surface p-2">
            <p className="text-[10px] text-slate-500">{k}</p>
            <p className="text-sm text-slate-100">{v}</p>
          </div>
        ))}
      </div>
      {data.adSets.map((s) => (
        <div key={s.id} className="rounded-lg border border-surface-border">
          <div className="flex items-center gap-2 px-3 py-2">
            <span className="text-[10px] uppercase text-slate-500">Ad set</span>
            <span className="min-w-0 flex-1 truncate text-slate-200">{s.name}</span>
            <span className="text-slate-500">{s.effective_status.toLowerCase().replace(/_/g, ' ')}</span>
            <span className="text-slate-400">{inr(s.daily_budget || null)}/day</span>
            <Button
              variant="ghost"
              className="!px-1.5"
              disabled={!canManage || !s.daily_budget}
              title="Change daily budget"
              onClick={() => {
                const v = window.prompt(`New daily budget for "${s.name}" in ₹`, s.daily_budget ? String(Number(s.daily_budget) / 100) : '500');
                if (v && Number(v) > 0) budget.mutate({ id: s.id, daily: Number(v) });
              }}
            >
              <Pencil size={13} />
            </Button>
            {toggle(s.id, s.status)}
          </div>
          {data.ads
            .filter((a) => a.adSetId === s.id)
            .map((a) => (
              <div key={a.id} className="flex items-center gap-2 border-t border-surface-border px-3 py-2">
                {a.thumbnail ? <img src={a.thumbnail} alt="" className="h-9 w-9 rounded object-cover" /> : <div className="h-9 w-9 rounded bg-surface" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-slate-200">{a.name}</p>
                  {a.text && <p className="truncate text-slate-500">{a.text}</p>}
                </div>
                <span className="text-slate-500">{a.effectiveStatus.toLowerCase().replace(/_/g, ' ')}</span>
                {toggle(a.id, a.status)}
              </div>
            ))}
        </div>
      ))}
    </div>
  );
}

function AudiencesPanel({ adAccountId, canManage }: { adAccountId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const key = ['meta-audiences', adAccountId];
  const { data } = useQuery<{ audiences: Audience[] }>({
    queryKey: key,
    queryFn: async () => (await api.get('/crm/meta/manage/audiences', { params: { adAccountId } })).data,
  });
  const [name, setName] = useState('HFA CRM — all clients');
  const [statuses, setStatuses] = useState<string[]>([]);
  const fromCrm = useMutation({
    mutationFn: async () => (await api.post('/crm/meta/manage/audiences/from-crm', { adAccountId, name, statuses: statuses.length ? statuses : undefined })).data,
    onSuccess: (r) => {
      toast.success(`Audience created from ${r.uploaded} CRM contacts (hashed). Meta takes a little while to match them.`);
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (err) => toast.error(errorText(err)),
  });
  const lookalike = useMutation({
    mutationFn: async ({ id, ratio }: { id: string; ratio: number }) => api.post('/crm/meta/manage/audiences/lookalike', { adAccountId, originAudienceId: id, ratio }),
    onSuccess: () => {
      toast.success('Lookalike audience created');
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (err) => toast.error(errorText(err)),
  });

  return (
    <Card className="space-y-3 p-5">
      <div className="flex items-center gap-2">
        <Users size={16} className="text-accent-hover" />
        <p className="text-sm font-semibold text-slate-100">Audiences</p>
      </div>
      <p className="text-xs text-slate-500">
        Build a custom audience from your CRM clients (phone numbers and emails are hashed before they're sent to Meta), then a lookalike to find similar new customers. Use them when creating a campaign — or exclude existing clients.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input value={name} onChange={(e) => setName(e.target.value)} className="sm:max-w-xs" />
        <div className="flex flex-wrap gap-1">
          {['lead', 'active', 'paused', 'churned'].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatuses((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]))}
              className={clsx('rounded-full border px-2 py-0.5 text-xs capitalize', statuses.includes(s) ? 'border-accent bg-accent/20 text-accent-hover' : 'border-surface-border text-slate-400')}
            >
              {s}
            </button>
          ))}
        </div>
        <Button variant="outline" onClick={() => fromCrm.mutate()} disabled={!canManage || fromCrm.isPending || !name.trim()}>
          <Plus size={14} /> From CRM {statuses.length ? `(${statuses.join(', ')})` : '(all)'}
        </Button>
      </div>
      {data?.audiences.length ? (
        <div className="divide-y divide-surface-border rounded-lg border border-surface-border">
          {data.audiences.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
              <span className="min-w-0 flex-1 truncate text-slate-200">{a.name}</span>
              <span className="text-slate-500">{a.subtype.toLowerCase()}</span>
              <span className="text-slate-400">{a.size}</span>
              {a.subtype === 'CUSTOM' && (
                <Button variant="ghost" className="!px-2 !py-1 text-xs" disabled={!canManage} onClick={() => lookalike.mutate({ id: a.id, ratio: 0.01 })}>
                  + 1% lookalike
                </Button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-500">No audiences in this ad account yet.</p>
      )}
    </Card>
  );
}

export function MetaCampaignManagerTab() {
  const qc = useQueryClient();
  const { data: accountsData } = useQuery<{ adAccounts: AdAccount[] }>({ queryKey: ['meta-accounts'], queryFn: async () => (await api.get('/crm/meta/accounts')).data });
  const adAccounts = accountsData?.adAccounts || [];
  const [adAccountId, setAdAccountId] = useState('');
  useEffect(() => {
    if (!adAccountId && adAccounts[0]) setAdAccountId(adAccounts[0].ad_account_id);
  }, [adAccounts, adAccountId]);
  const adAccount = adAccounts.find((a) => a.ad_account_id === adAccountId);

  const { data: meta } = useQuery<ManageMeta>({
    queryKey: ['meta-manage', adAccountId],
    queryFn: async () => (await api.get('/crm/meta/manage/meta', { params: { adAccountId } })).data,
    enabled: !!adAccountId,
  });
  const { data: campaignsData, isLoading } = useQuery<{ campaigns: Campaign[] }>({
    queryKey: ['meta-manage-campaigns', adAccountId],
    queryFn: async () => (await api.get('/crm/meta/manage/campaigns', { params: { adAccountId } })).data,
    enabled: !!adAccountId,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['meta-manage-campaigns', adAccountId] });

  const [wizard, setWizard] = useState<Draft | null>(null);
  const [aiText, setAiText] = useState('');
  const aiDraft = useMutation({
    mutationFn: async () => (await api.post('/crm/meta/manage/ai-draft', { description: aiText })).data.draft,
    onSuccess: async (dr) => {
      // Resolve the AI's city names and interest keywords to real Meta targeting ids.
      const cities: Place[] = [];
      for (const c of (dr.audience?.cities || []).slice(0, 5)) {
        const r = (await api.get('/crm/meta/manage/locations', { params: { adAccountId, q: c } })).data.results?.[0];
        if (r) cities.push(r);
      }
      const interests: Interest[] = [];
      for (const k of (dr.audience?.interestKeywords || []).slice(0, 6)) {
        const r = (await api.get('/crm/meta/manage/interests', { params: { adAccountId, q: k } }).catch(() => ({ data: { results: [] } }))).data.results?.[0];
        if (r && !interests.some((i) => i.id === r.id)) interests.push(r);
      }
      setWizard({
        ...EMPTY,
        name: dr.name || '',
        objective: dr.objective in (meta?.objectives || {}) ? dr.objective : 'whatsapp',
        budget: String(dr.budget || 500),
        cities,
        radiusKm: dr.audience?.radiusKm || 15,
        ageMin: dr.audience?.ageMin || 18,
        ageMax: dr.audience?.ageMax || 65,
        genders: dr.audience?.genders || 'all',
        interests,
        primaryText: dr.primaryText || '',
        headline: dr.headline || '',
        description: dr.description || '',
        cta: dr.cta || 'LEARN_MORE',
      });
      if (dr.rationale) toast.info(dr.rationale);
    },
    onError: (err) => toast.error(errorText(err)),
  });

  const statusMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => api.post(`/crm/meta/manage/objects/${id}/status`, { adAccountId, status }),
    onSuccess: () => {
      toast.success('Updated on Meta');
      refresh();
    },
    onError: (err) => toast.error(errorText(err)),
  });
  const [expanded, setExpanded] = useState<string | null>(null);
  const dupMut = useMutation({
    mutationFn: async (campaignId: string) => api.post(`/crm/meta/manage/campaigns/${campaignId}/duplicate`, { adAccountId }),
    onSuccess: () => {
      toast.success('Duplicated — the copy is paused');
      refresh();
    },
    onError: (err) => toast.error(errorText(err)),
  });
  const budgetMut = useMutation({
    mutationFn: async ({ id, daily }: { id: string; daily: number }) => api.post(`/crm/meta/manage/objects/${id}/budget`, { adAccountId, daily }),
    onSuccess: () => {
      toast.success('Budget updated on Meta');
      refresh();
    },
    onError: (err) => toast.error(errorText(err)),
  });

  async function activate(c: Campaign) {
    const daily = c.daily_budget || c.ad_sets.find((s) => s.daily_budget)?.daily_budget;
    const ok = await confirmAction({
      title: 'Activate campaign',
      message: `"${c.name}" will start delivering and spending real money${daily ? ` — up to ${inr(daily)} per day` : ''}. Activate it?`,
      danger: true,
    });
    if (!ok) return;
    statusMut.mutate({ id: c.campaign_id, status: 'ACTIVE' });
    for (const s of c.ad_sets) if (s.status === 'PAUSED') statusMut.mutate({ id: s.ad_set_id, status: 'ACTIVE' });
  }
  async function editBudget(c: Campaign) {
    const target = c.daily_budget ? { id: c.campaign_id, current: c.daily_budget } : c.ad_sets[0] ? { id: c.ad_sets[0].ad_set_id, current: c.ad_sets[0].daily_budget } : null;
    if (!target) return toast.error('This campaign has no daily budget to edit');
    const value = window.prompt(`New daily budget in ₹ (now ${inr(target.current)})`, target.current ? String(Number(target.current) / 100) : '500');
    if (!value || !(Number(value) > 0)) return;
    budgetMut.mutate({ id: target.id, daily: Number(value) });
  }

  async function reconnect() {
    // New tab, opened inside the click; this tab refreshes when it finishes.
    const win = window.open('', '_blank');
    await openMetaConnect(win).catch((err) => toast.error(errorText(err)));
  }

  if (!adAccounts.length) return <Card className="p-5 text-sm text-slate-400">Connect a Meta account in the Overview tab first.</Card>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select className={clsx(fieldCls, '!w-auto')} value={adAccountId} onChange={(e) => setAdAccountId(e.target.value)}>
          {adAccounts.map((a) => (
            <option key={a.id} value={a.ad_account_id}>
              {a.name} ({a.ad_account_id})
            </option>
          ))}
        </select>
        <Button onClick={() => setWizard({ ...EMPTY })} disabled={!meta?.permissions.canManage}>
          <Plus size={15} /> New campaign
        </Button>
      </div>

      {meta && !meta.permissions.canManage && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-amber-500/40 p-4">
          <p className="flex items-start gap-2 text-sm text-amber-200">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            To create and edit campaigns, the app needs Meta's "manage ads" permission. Reconnect once and approve it.
          </p>
          <Button onClick={reconnect}>Reconnect Meta</Button>
        </Card>
      )}

      {adAccountId && <BillingCard adAccountId={adAccountId} canManage={!!meta?.permissions.canManage} />}

      {adAccountId && <MetaCampaignAgent adAccountId={adAccountId} canManage={!!meta?.permissions.canManage} onPublished={refresh} />}

      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-accent-hover" />
          <p className="text-sm font-semibold text-slate-100">Quick AI draft → edit it yourself in the wizard</p>
        </div>
        <textarea
          className={clsx(fieldCls, 'min-h-[64px]')}
          value={aiText}
          onChange={(e) => setAiText(e.target.value)}
          placeholder="e.g. “சேலம்ல bridal makeup-க்கு WhatsApp enquiries வேணும், 20-35 வயசு பெண்கள், நாளைக்கு ₹500”"
        />
        <div className="flex justify-end">
          <Button onClick={() => aiDraft.mutate()} disabled={aiDraft.isPending || aiText.trim().length < 5 || !meta}>
            {aiDraft.isPending ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {aiDraft.isPending ? 'Building…' : 'Build campaign'}
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden !p-0">
        <div className="border-b border-surface-border px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Campaigns</div>
        {isLoading ? (
          <p className="p-4 text-sm text-slate-400">Loading…</p>
        ) : !campaignsData?.campaigns.length ? (
          <p className="p-4 text-sm text-slate-400">No campaigns synced for this account yet.</p>
        ) : (
          campaignsData.campaigns.map((c) => (
            <div key={c.campaign_id} className="border-b border-surface-border last:border-0">
            <div className="flex flex-wrap items-center gap-3 px-4 py-3">
              <button
                type="button"
                onClick={() => setExpanded(expanded === c.campaign_id ? null : c.campaign_id)}
                className="text-slate-500 hover:text-slate-200"
                aria-label={expanded === c.campaign_id ? 'Collapse' : 'Show ad sets, ads and results'}
              >
                {expanded === c.campaign_id ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </button>
              <span className={clsx('h-2 w-2 shrink-0 rounded-full', c.status === 'ACTIVE' ? 'bg-emerald-400' : c.status === 'PAUSED' ? 'bg-amber-400' : 'bg-slate-500')} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-slate-100">{c.name}</p>
                <p className="truncate text-xs text-slate-500">
                  {c.status.toLowerCase()} · {c.objective?.replace('OUTCOME_', '').toLowerCase()} · budget {inr(c.daily_budget || c.ad_sets.find((s) => s.daily_budget)?.daily_budget || null)}/day
                  {c.last30 ? ` · 30d: ₹${Number(c.last30.spend).toLocaleString('en-IN')} spent, ${Number(c.last30.clicks).toLocaleString('en-IN')} clicks` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {c.status === 'ACTIVE' ? (
                  <Button variant="ghost" className="!px-2" title="Pause" disabled={!meta?.permissions.canManage} onClick={() => statusMut.mutate({ id: c.campaign_id, status: 'PAUSED' })}>
                    <Pause size={15} />
                  </Button>
                ) : c.status === 'PAUSED' ? (
                  <Button variant="ghost" className="!px-2" title="Activate" disabled={!meta?.permissions.canManage} onClick={() => activate(c)}>
                    <Play size={15} />
                  </Button>
                ) : null}
                <Button variant="ghost" className="!px-2" title="Change daily budget" disabled={!meta?.permissions.canManage} onClick={() => editBudget(c)}>
                  <Pencil size={15} />
                </Button>
                <Button variant="ghost" className="!px-2" title="Duplicate (paused copy)" disabled={!meta?.permissions.canManage || dupMut.isPending} onClick={() => dupMut.mutate(c.campaign_id)}>
                  <Copy size={15} />
                </Button>
                {c.status !== 'ARCHIVED' && (
                  <Button
                    variant="ghost"
                    className="!px-2 hover:!text-red-400"
                    title="Archive"
                    disabled={!meta?.permissions.canManage}
                    onClick={async () => {
                      if (await confirmAction({ title: 'Archive campaign', message: `Archive "${c.name}"? It stops delivering and can't be reactivated.`, danger: true })) {
                        statusMut.mutate({ id: c.campaign_id, status: 'ARCHIVED' });
                      }
                    }}
                  >
                    <Archive size={15} />
                  </Button>
                )}
              </div>
            </div>
            {expanded === c.campaign_id && <CampaignDetailPanel adAccountId={adAccountId} campaignId={c.campaign_id} canManage={!!meta?.permissions.canManage} />}
            </div>
          ))
        )}
      </Card>

      {adAccountId && <AudiencesPanel adAccountId={adAccountId} canManage={!!meta?.permissions.canManage} />}

      {wizard && adAccount && meta && (
        <CreateWizard
          adAccount={adAccount}
          meta={meta}
          initial={wizard}
          onClose={() => setWizard(null)}
          onCreated={() => {
            setWizard(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}
