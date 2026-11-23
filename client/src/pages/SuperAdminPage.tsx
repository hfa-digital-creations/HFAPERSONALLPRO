import { type FormEvent, type ReactNode, useState } from 'react';
import { useUrlTab } from '@/lib/useUrlTab';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Building2,
  Plus,
  UserPlus,
  Ban,
  Check,
  Lock,
  ChevronDown,
  ChevronRight,
  LogIn,
  CreditCard,
  Gift,
  Ticket,
  Bot,
  Palette,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { toast } from '@/store/toast.store';
import { useAuthStore } from '@/store/auth.store';
import { useViewAsOrgStore } from '@/store/viewAsOrg.store';
import { isSuperAdmin, isAdmin } from '@/lib/rbac';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PlansVouchersTabs } from '@/components/superadmin/PlansVouchersTabs';
import { RevenueTab } from '@/components/superadmin/RevenueTab';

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

const RESOURCE_LABELS: Record<string, string> = {
  organizations: 'Organizations',
  users: 'Users',
  clients: 'Clients',
  projects: 'Projects',
  tasks: 'Tasks',
  invoices: 'Invoices',
  proposals: 'Proposals',
  deals: 'Deals',
};

interface Organization {
  id: string;
  name: string;
  status: 'active' | 'inactive';
  admin_count: number;
  employee_count: number;
  plan_id?: string | null;
  plan_name?: string | null;
  subscription_status?: 'none' | 'trialing' | 'active' | 'past_due' | 'cancelled';
  trial_ends_at?: string | null;
  subscription_checkout_url?: string | null;
  chatbot_credits_unlimited: boolean;
  chatbot_credits_remaining: number;
  brand_color: string | null;
  logo_object_key: string | null;
}

interface PlanLite {
  id: string;
  name: string;
  price: string;
  billing_interval: string;
}

const SUBSCRIPTION_STATUS_STYLES: Record<string, string> = {
  none: 'bg-slate-500/15 text-slate-400',
  trialing: 'bg-amber-500/15 text-amber-400',
  active: 'bg-emerald-500/15 text-emerald-400',
  past_due: 'bg-orange-500/15 text-orange-400',
  cancelled: 'bg-red-500/15 text-red-400',
};

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'super_admin' | 'owner' | 'admin' | 'employee';
  organization_id: string | null;
  organization_name: string | null;
  is_active: boolean;
  disabledFeatures: string[];
}

interface Invite {
  id: string;
  email: string;
  name: string;
  role: string;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
  organization_id: string | null;
  project_name: string | null;
  token: string;
}

interface Designation {
  id: string;
  title: string;
}

type PermissionGrid = Record<string, Record<string, boolean>>;

// The tree-connector primitive every node type (org/admin/employee/invite)
// is rendered inside — a vertical stem into each row's branch point, a
// continuation down to the next sibling (skipped on the last one), and a
// horizontal stub out to the card. Pure CSS, no layout measurement.
function TreeList<T>({ items, keyFn, children }: { items: T[]; keyFn: (item: T) => string; children: (item: T) => ReactNode }) {
  return (
    <div className="pl-7">
      {items.map((item, i) => {
        const isLast = i === items.length - 1;
        return (
          <div key={keyFn(item)} className="relative">
            <span className="absolute -left-6 top-0 h-[18px] w-px bg-surface-border" />
            {!isLast && <span className="absolute -left-6 top-[18px] bottom-0 w-px bg-surface-border" />}
            <span className="absolute -left-6 top-[18px] h-px w-6 bg-surface-border" />
            <div className="pb-3">{children(item)}</div>
          </div>
        );
      })}
    </div>
  );
}

function PermissionsPanel({ userId }: { userId: string }) {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<{ permissions: PermissionGrid; resources: string[]; actions: string[] }>({
    queryKey: ['super-admin-user-permissions', userId],
    queryFn: async () => (await api.get(`/super-admin/users/${userId}/permissions`)).data,
  });

  const setPermission = useMutation({
    mutationFn: async ({ resource, action, granted }: { resource: string; action: string; granted: boolean }) =>
      (await api.put(`/super-admin/users/${userId}/permissions`, { resource, action, granted })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['super-admin-user-permissions', userId] }),
  });

  if (isLoading || !data) return <p className="p-3 text-xs text-slate-500">Loading permissions…</p>;

  return (
    <div className="overflow-x-auto p-3">
      {setPermission.isError && (
        <p className="mb-2 text-xs text-red-400">
          {(setPermission.error as any)?.response?.data?.error ?? 'Failed to update permission'}
        </p>
      )}
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="text-slate-500">
            <th className="pb-1.5 pr-3 font-normal">Resource</th>
            {data.actions.map((action) => (
              <th key={action} className="pb-1.5 px-2 font-normal capitalize">{action}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.resources.map((resource) => (
            <tr key={resource} className="border-t border-surface-border">
              <td className="py-1.5 pr-3 text-slate-300">{RESOURCE_LABELS[resource] || resource}</td>
              {data.actions.map((action) => (
                <td key={action} className="px-2 py-1.5 text-center">
                  <input
                    type="checkbox"
                    checked={data.permissions[resource]?.[action] === true}
                    onChange={(e) => setPermission.mutate({ resource, action, granted: e.target.checked })}
                    className="cursor-pointer accent-accent"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UserCard({ user, featureKeys, viewerIsSuperAdmin }: { user: AdminUser; featureKeys: string[]; viewerIsSuperAdmin: boolean }) {
  const queryClient = useQueryClient();
  const [section, setSection] = useState<'none' | 'features' | 'permissions'>('none');

  const updateUser = useMutation({
    mutationFn: async (patch: Partial<{ role: string; isActive: boolean }>) => (await api.patch(`/super-admin/users/${user.id}`, patch)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['super-admin-users'] }),
  });

  const toggleFeature = useMutation({
    mutationFn: async ({ featureKey, enabled }: { featureKey: string; enabled: boolean }) =>
      (await api.put(`/super-admin/users/${user.id}/features`, { featureKey, enabled })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['super-admin-users'] }),
  });

  return (
    <div className="rounded-lg border border-surface-border">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <div className="min-w-[180px] flex-1">
          <p className="text-sm text-slate-200">{user.name}</p>
          <p className="text-xs text-slate-500">{user.email}</p>
        </div>
        {viewerIsSuperAdmin ? (
          <select
            value={user.role}
            onChange={(e) => updateUser.mutate({ role: e.target.value })}
            className="rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-xs text-slate-100"
          >
            <option value="super_admin">Super Admin</option>
            <option value="admin">Admin</option>
            <option value="employee">Employee</option>
          </select>
        ) : (
          <span className="rounded-full bg-surface-raised px-2 py-1 text-xs capitalize text-slate-400">{user.role}</span>
        )}
        <button
          onClick={() => updateUser.mutate({ isActive: !user.is_active })}
          className={`flex items-center gap-1 rounded-full px-2 py-1 text-xs ${
            user.is_active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
          }`}
        >
          {user.is_active ? <Check size={12} /> : <Ban size={12} />}
          {user.is_active ? 'Active' : 'Deactivated'}
        </button>
        <button
          onClick={() => setSection((s) => (s === 'features' ? 'none' : 'features'))}
          className="text-xs text-accent-hover hover:underline"
        >
          {user.disabledFeatures.length > 0 ? `${user.disabledFeatures.length} disabled` : 'Features'}
        </button>
        <button
          onClick={() => setSection((s) => (s === 'permissions' ? 'none' : 'permissions'))}
          className="flex items-center gap-1 text-xs text-accent-hover hover:underline"
        >
          <Lock size={11} /> Permissions
        </button>
      </div>

      {section === 'features' && (
        <div className="flex flex-wrap gap-2 border-t border-surface-border px-3 py-2">
          {featureKeys.map((key) => {
            const isDisabled = user.disabledFeatures.includes(key);
            return (
              <label key={key} className="flex items-center gap-1.5 text-xs text-slate-400">
                <input
                  type="checkbox"
                  checked={!isDisabled}
                  onChange={(e) => toggleFeature.mutate({ featureKey: key, enabled: e.target.checked })}
                  className="cursor-pointer accent-accent"
                />
                {FEATURE_LABELS[key] || key}
              </label>
            );
          })}
        </div>
      )}

      {section === 'permissions' && (
        <div className="border-t border-surface-border">
          <PermissionsPanel userId={user.id} />
        </div>
      )}
    </div>
  );
}

function InviteCard({ invite }: { invite: Invite }) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);

  const revokeInvite = useMutation({
    mutationFn: async () => (await api.post(`/super-admin/invites/${invite.id}/revoke`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['super-admin-invites'] }),
  });

  async function handleRevoke() {
    if (await confirmAction({ title: 'Revoke this invite?', message: `${invite.email} will no longer be able to accept it.` })) {
      revokeInvite.mutate();
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-surface-border bg-surface/40 px-3 py-2 opacity-80">
      <div className="min-w-[180px] flex-1">
        <p className="text-sm text-slate-300">{invite.name} <span className="text-xs text-slate-500">(pending)</span></p>
        <p className="text-xs text-slate-500">{invite.email}{invite.project_name ? ` → ${invite.project_name}` : ''}</p>
      </div>
      <span className="rounded-full bg-surface-raised px-2 py-0.5 text-xs capitalize text-slate-400">{invite.role}</span>
      <button
        onClick={() => {
          navigator.clipboard.writeText(`${window.location.origin}/accept-invite?token=${invite.token}`);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
        className="text-xs text-accent-hover hover:underline"
      >
        {copied ? 'Copied!' : 'Copy link'}
      </button>
      <button onClick={handleRevoke} className="text-xs text-red-400 hover:underline">
        Revoke
      </button>
    </div>
  );
}

function AddMemberForm({ organizationId, onDone }: { organizationId: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const viewerIsSuperAdmin = isSuperAdmin(currentUser);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('employee');
  const [designationId, setDesignationId] = useState('');
  const [resultUrl, setResultUrl] = useState<string | null>(null);

  const { data: designationsData } = useQuery<{ designations: Designation[] }>({
    queryKey: ['designations'],
    queryFn: async () => (await api.get('/hr/designations')).data,
  });

  const createInvite = useMutation({
    mutationFn: async () =>
      (
        await api.post('/super-admin/invites', {
          email,
          name,
          role: viewerIsSuperAdmin ? role : 'employee',
          organizationId,
          designationId: designationId || undefined,
        })
      ).data,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-invites'] });
      if (data.emailSent) {
        onDone();
      } else {
        setResultUrl(data.acceptUrl);
      }
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !name.trim()) return;
    createInvite.mutate();
  }

  if (resultUrl) {
    return (
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
        SMTP isn't configured — share this link manually:{' '}
        <a href={resultUrl} className="break-all underline" target="_blank" rel="noreferrer">{resultUrl}</a>
        <button onClick={onDone} className="ml-2 text-slate-400 hover:underline">Done</button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-2 rounded-lg border border-surface-border p-3 sm:grid-cols-2">
      <Input placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} required />
      <Input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      {viewerIsSuperAdmin && (
        <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100">
          <option value="employee">Employee</option>
          <option value="admin">Admin</option>
        </select>
      )}
      <select value={designationId} onChange={(e) => setDesignationId(e.target.value)} className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100">
        <option value="">Designation (optional)</option>
        {(designationsData?.designations ?? []).map((d) => (
          <option key={d.id} value={d.id}>{d.title}</option>
        ))}
      </select>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={createInvite.isPending}>
          {createInvite.isPending ? 'Sending…' : 'Send Invite'}
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
      </div>
      {createInvite.isError && (
        <p className="text-sm text-red-400 sm:col-span-2">{(createInvite.error as any)?.response?.data?.error ?? 'Failed to send invite'}</p>
      )}
    </form>
  );
}

function OrgSubscriptionPanel({ org }: { org: Organization }) {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const viewerIsSuperAdmin = isSuperAdmin(currentUser);
  // An org's own admin can self-service subscribe/redeem/trial/brand
  // their own org (server-enforced too — organizations.controller.js's
  // assertCanManageOwnSubscription mirrors this exactly) — only a real
  // payment or comped override, never platform-level billing controls
  // like chatbot credit metering or manually granting a free plan,
  // which stay super_admin-only below.
  const canSelfManage = viewerIsSuperAdmin || (isAdmin(currentUser) && currentUser?.organization_id === org.id);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [trialDays, setTrialDays] = useState('14');
  const [voucherCode, setVoucherCode] = useState('');
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(org.subscription_checkout_url ?? null);
  const [voucherResult, setVoucherResult] = useState<string | null>(null);
  const [subscribePhone, setSubscribePhone] = useState('');
  const [whatsappStatus, setWhatsappStatus] = useState<string | null>(null);

  const { data: plansData } = useQuery<{ plans: PlanLite[] }>({
    queryKey: ['plans-lite'],
    queryFn: async () => (await api.get('/plans')).data,
  });

  const invalidateOrg = () => {
    queryClient.invalidateQueries({ queryKey: ['organizations'] });
    queryClient.invalidateQueries({ queryKey: ['organization', org.id] });
  };

  const uploadLogo = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('logo', file);
      return (await api.post(`/organizations/${org.id}/logo`, formData, { headers: { 'Content-Type': 'multipart/form-data' } })).data;
    },
    onSuccess: () => {
      invalidateOrg();
      toast.success('Logo uploaded.');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error ?? 'Failed to upload logo'),
  });

  const [creditsToAdd, setCreditsToAdd] = useState('100');
  const toggleUnlimited = useMutation({
    mutationFn: async (unlimited: boolean) => (await api.patch(`/organizations/${org.id}/chatbot-credits`, { unlimited })).data,
    onSuccess: () => {
      invalidateOrg();
      toast.success('Chatbot credit mode updated.');
    },
  });
  const addCredits = useMutation({
    mutationFn: async () => (await api.post(`/organizations/${org.id}/chatbot-credits/add`, { amount: Number(creditsToAdd) })).data,
    onSuccess: () => {
      invalidateOrg();
      toast.success(`${creditsToAdd} chatbot credits added.`);
    },
  });

  const assignPlan = useMutation({
    mutationFn: async () => (await api.post(`/organizations/${org.id}/assign-plan`, { planId: selectedPlanId })).data,
    onSuccess: invalidateOrg,
  });

  const startTrial = useMutation({
    mutationFn: async () =>
      (await api.post(`/organizations/${org.id}/trial`, { days: Number(trialDays) || undefined, planId: selectedPlanId || undefined })).data,
    onSuccess: invalidateOrg,
  });

  const subscribe = useMutation({
    mutationFn: async () =>
      (await api.post(`/organizations/${org.id}/subscribe`, { planId: selectedPlanId, phone: subscribePhone.trim() || undefined })).data,
    onSuccess: (data) => {
      invalidateOrg();
      setCheckoutUrl(data.organization?.subscription_checkout_url ?? null);
      setWhatsappStatus(
        !subscribePhone.trim()
          ? null
          : data.whatsapp?.sent
          ? 'Checkout link sent over WhatsApp.'
          : `WhatsApp send failed: ${data.whatsapp?.error ?? 'unknown error'}`
      );
    },
  });

  const redeemVoucher = useMutation({
    mutationFn: async () => (await api.post('/vouchers/redeem', { code: voucherCode, organizationId: org.id })).data,
    onSuccess: (data) => {
      invalidateOrg();
      setVoucherResult(
        data.trialExtendedTo
          ? `Trial extended to ${new Date(data.trialExtendedTo).toLocaleDateString()}`
          : data.appliedDiscount
          ? `Discount recorded: ${data.appliedDiscount.type === 'percentage' ? `${data.appliedDiscount.value}% off` : `₹${data.appliedDiscount.value} off`} — factor this into the plan price when billing.`
          : 'Voucher applied.'
      );
      setVoucherCode('');
    },
  });

  const plans = plansData?.plans ?? [];
  const trialDaysLeft = org.trial_ends_at ? Math.ceil((new Date(org.trial_ends_at).getTime() - Date.now()) / 86400000) : null;

  const actionError = (assignPlan.isError || subscribe.isError) && ((assignPlan.error || subscribe.error) as any)?.response?.data?.error;

  return (
    <div className="mt-3 space-y-4 rounded-lg border border-surface-border bg-surface/40 p-4">
      {/* --- Subscription --- */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <CreditCard size={12} /> Subscription
          </h3>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-300">{org.plan_name || 'No plan'}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs ${SUBSCRIPTION_STATUS_STYLES[org.subscription_status || 'none']}`}>
              {org.subscription_status || 'none'}
            </span>
            {org.subscription_status === 'trialing' && trialDaysLeft !== null && (
              <span className="text-xs text-amber-400">{trialDaysLeft > 0 ? `${trialDaysLeft}d left` : 'expiring today'}</span>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-surface-border/60 bg-surface-raised/40 p-2.5 space-y-2">
          <select
            value={selectedPlanId}
            onChange={(e) => setSelectedPlanId(e.target.value)}
            className="w-full rounded-lg border border-surface-border bg-surface-raised px-2 py-1.5 text-xs text-slate-100"
          >
            <option value="">Select a plan…</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>{p.name} — ₹{Number(p.price).toLocaleString('en-IN')}/{p.billing_interval}</option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-2">
            {viewerIsSuperAdmin && (
              <>
                <Button variant="outline" disabled={!selectedPlanId || assignPlan.isPending} onClick={() => assignPlan.mutate()} title="Assign this plan directly — no payment, free/comped access">
                  {assignPlan.isPending ? 'Assigning…' : 'Assign Manually'}
                </Button>
                <span className="text-xs text-slate-600">or</span>
                <Input
                  type="tel"
                  placeholder="WhatsApp number (optional)"
                  value={subscribePhone}
                  onChange={(e) => setSubscribePhone(e.target.value)}
                  className="w-44"
                />
              </>
            )}
            {canSelfManage && (
              <Button
                disabled={!selectedPlanId || subscribe.isPending}
                onClick={() => subscribe.mutate()}
                title={
                  viewerIsSuperAdmin
                    ? 'Create a real Razorpay subscription — the org pays for real. If a WhatsApp number is entered, the checkout link is also sent there automatically.'
                    : 'Subscribe this organization to the selected plan — you will be taken to Razorpay to complete payment.'
                }
              >
                {subscribe.isPending ? 'Creating…' : viewerIsSuperAdmin ? 'Generate Subscription Link' : 'Subscribe Now'}
              </Button>
            )}
          </div>

          {actionError && <p className="text-xs text-red-400">{actionError}</p>}
          {whatsappStatus && (
            <p className={`text-xs ${whatsappStatus.startsWith('WhatsApp send failed') ? 'text-red-400' : 'text-emerald-400'}`}>
              {whatsappStatus}
            </p>
          )}
          {checkoutUrl && (
            <p className="break-all rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
              Real Razorpay checkout link:{' '}
              <a href={checkoutUrl} target="_blank" rel="noreferrer" className="underline">{checkoutUrl}</a>
            </p>
          )}
        </div>
      </section>

      {/* --- Trial & Voucher --- */}
      <section className="grid grid-cols-1 gap-3 border-t border-surface-border pt-3 sm:grid-cols-2">
        <div className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Gift size={12} /> Free Trial
          </h3>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Input type="number" value={trialDays} onChange={(e) => setTrialDays(e.target.value)} min={1} className="w-16" />
              <span className="text-xs text-slate-500">days</span>
            </div>
            <Button variant="outline" disabled={startTrial.isPending} onClick={() => startTrial.mutate()}>
              {startTrial.isPending ? 'Starting…' : 'Start Trial'}
            </Button>
          </div>
          {startTrial.isError && (
            <p className="text-xs text-red-400">{(startTrial.error as any)?.response?.data?.error ?? 'Failed to start trial'}</p>
          )}
        </div>

        <div className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Ticket size={12} /> Voucher
          </h3>
          <div className="flex items-center gap-2">
            <Input placeholder="HFA-XXXXXXXX" value={voucherCode} onChange={(e) => setVoucherCode(e.target.value)} className="w-40" />
            <Button variant="outline" disabled={!voucherCode.trim() || redeemVoucher.isPending} onClick={() => redeemVoucher.mutate()}>
              {redeemVoucher.isPending ? 'Applying…' : 'Redeem'}
            </Button>
          </div>
          {redeemVoucher.isError && (
            <p className="text-xs text-red-400">{(redeemVoucher.error as any)?.response?.data?.error ?? 'Failed to redeem voucher'}</p>
          )}
          {voucherResult && <p className="text-xs text-emerald-400">{voucherResult}</p>}
        </div>
      </section>

      {/* --- Chatbot --- */}
      <section className="space-y-2 border-t border-surface-border pt-3">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <Bot size={12} /> Chatbot Usage
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {org.chatbot_credits_unlimited ? (
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-400">Unlimited</span>
          ) : (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300">
              {org.chatbot_credits_remaining} credit(s) left
            </span>
          )}
          {viewerIsSuperAdmin && (
          <Button
            variant="outline"
            disabled={toggleUnlimited.isPending}
            onClick={() => toggleUnlimited.mutate(!org.chatbot_credits_unlimited)}
            title={org.chatbot_credits_unlimited ? 'Switch this org to metered chatbot credits' : 'Give this org unlimited chatbot usage'}
          >
            {org.chatbot_credits_unlimited ? 'Meter Usage' : 'Make Unlimited'}
          </Button>
          )}
          {viewerIsSuperAdmin && !org.chatbot_credits_unlimited && (
            <>
              <Input type="number" value={creditsToAdd} onChange={(e) => setCreditsToAdd(e.target.value)} min={1} className="w-24" />
              <Button variant="outline" disabled={addCredits.isPending || !creditsToAdd} onClick={() => addCredits.mutate()}>
                {addCredits.isPending ? 'Adding…' : 'Add Credits'}
              </Button>
            </>
          )}
        </div>
      </section>

      {/* --- Branding --- */}
      {/* Logo only — the org-level color swatch that used to live here was
          removed per explicit request: it only ever tinted one small
          square in the Sidebar, not a real theme. App-wide theming now
          lives in Settings > Theme Color instead (theme.store.ts). */}
      <section className="space-y-2 border-t border-surface-border pt-3">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <Palette size={12} /> Logo
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {org.logo_object_key && (
            <img
              src={`${api.defaults.baseURL}/organizations/${org.id}/logo?t=${org.logo_object_key}`}
              alt={`${org.name} logo`}
              className="h-8 w-8 rounded object-cover"
            />
          )}
          <label className="cursor-pointer rounded-lg border border-surface-border px-3 py-1.5 text-xs text-slate-300 hover:bg-surface-raised">
            {uploadLogo.isPending ? 'Uploading…' : org.logo_object_key ? 'Change Logo' : 'Upload Logo'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadLogo.mutate(file);
              }}
            />
          </label>
        </div>
      </section>
    </div>
  );
}

// Compact grid tile — a summary only, click opens OrgDetailModal for
// everything else (subscription, members, branding). Replaces the old
// always-fully-expanded stacked list, where every organization's entire
// detail panel rendered inline whether you wanted to look at it or not.
function OrgCard({ org, onOpen }: { org: Organization; viewerIsSuperAdmin: boolean; onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      className="flex flex-col gap-3 rounded-xl border border-surface-border bg-surface p-4 text-left transition-colors hover:border-accent/40 hover:bg-surface-raised"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {org.logo_object_key ? (
            <img
              src={`${api.defaults.baseURL}/organizations/${org.id}/logo?t=${org.logo_object_key}`}
              alt={`${org.name} logo`}
              className="h-9 w-9 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-500/15 text-orange-400">
              <Building2 size={16} />
            </div>
          )}
          <p className="truncate text-sm font-semibold text-slate-200">{org.name}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${org.status === 'active' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-400'}`}>
          {org.status}
        </span>
      </div>

      <p className="text-xs text-slate-500">{org.admin_count} admin{org.admin_count === 1 ? '' : 's'} · {org.employee_count} employee{org.employee_count === 1 ? '' : 's'}</p>

      {org.plan_name ? (
        <span className={`w-fit rounded-full px-2 py-0.5 text-xs ${SUBSCRIPTION_STATUS_STYLES[org.subscription_status || 'none']}`}>
          {org.plan_name} · {org.subscription_status}
        </span>
      ) : (
        <span className="w-fit rounded-full bg-slate-500/15 px-2 py-0.5 text-xs text-slate-500">No plan</span>
      )}
    </button>
  );
}

// The popup (spec: "popup like ui organization cards") — everything
// OrgCard doesn't show: subscription/trial/voucher/chatbot/branding
// management and the member list, opened on click instead of always
// rendered inline for every organization at once.
function OrgDetailModal({
  org,
  users,
  invites,
  featureKeys,
  viewerIsSuperAdmin,
  onClose,
}: {
  org: Organization;
  users: AdminUser[];
  invites: Invite[];
  featureKeys: string[];
  viewerIsSuperAdmin: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const setViewAsOrg = useViewAsOrgStore((s) => s.setViewAsOrg);
  const [showAddForm, setShowAddForm] = useState(false);

  const toggleStatus = useMutation({
    mutationFn: async () => (await api.patch(`/organizations/${org.id}`, { status: org.status === 'active' ? 'inactive' : 'active' })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['organizations'] }),
  });

  const members = users.filter((u) => u.organization_id === org.id);
  const pendingInvites = invites.filter((i) => i.organization_id === org.id && i.status === 'pending');

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-surface-border bg-surface-raised shadow-2xl"
      >
        <div className="sticky top-0 z-10 space-y-3 border-b border-surface-border bg-surface-raised px-5 py-4">
          <div className="flex items-center gap-2">
            <Building2 size={16} className="shrink-0 text-orange-400" />
            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-200">{org.name}</p>
            {viewerIsSuperAdmin ? (
              <button
                onClick={() => toggleStatus.mutate()}
                className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${org.status === 'active' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-400'}`}
              >
                {org.status}
              </button>
            ) : (
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${org.status === 'active' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-400'}`}>
                {org.status}
              </span>
            )}
            <button onClick={onClose} className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-surface hover:text-slate-200">
              <X size={16} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">{org.admin_count} admin{org.admin_count === 1 ? '' : 's'} · {org.employee_count} employee{org.employee_count === 1 ? '' : 's'}</span>
            <div className="flex-1" />
            {viewerIsSuperAdmin && (
              <Button
                variant="outline"
                onClick={() => {
                  setViewAsOrg(org.id, org.name);
                  navigate('/');
                }}
                title="Browse this organization's CRM, Projects, Finance, etc. as if you were its admin"
              >
                <LogIn size={14} /> View Organization
              </Button>
            )}
            <Button variant="outline" onClick={() => setShowAddForm((v) => !v)}>
              <UserPlus size={14} /> Add Member
            </Button>
          </div>
        </div>

        <div className="p-5">
          {/* Reachable only by a super admin or this org's own admin —
              the page itself already gates out every other role before
              this modal can ever open. OrgSubscriptionPanel does its own
              finer-grained gating inside (e.g. chatbot credits stay
              super_admin-only even here). */}
          <OrgSubscriptionPanel org={org} />

          <div className="mt-4">
            {showAddForm && (
              <div className="mb-3">
                <AddMemberForm organizationId={org.id} onDone={() => setShowAddForm(false)} />
              </div>
            )}

            {members.length === 0 && pendingInvites.length === 0 ? (
              <p className="text-sm text-slate-500">No members yet.</p>
            ) : (
              <TreeList
                items={[
                  ...members.map((m) => ({ kind: 'user' as const, data: m })),
                  ...pendingInvites.map((i) => ({ kind: 'invite' as const, data: i })),
                ]}
                keyFn={(item) => `${item.kind}-${item.data.id}`}
              >
                {(item) =>
                  item.kind === 'user' ? (
                    <UserCard user={item.data} featureKeys={featureKeys} viewerIsSuperAdmin={viewerIsSuperAdmin} />
                  ) : (
                    <InviteCard invite={item.data} />
                  )
                }
              </TreeList>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function NewOrgForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');

  const createOrg = useMutation({
    mutationFn: async () => (await api.post('/organizations', { name })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organizations'] });
      onDone();
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    createOrg.mutate();
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="flex gap-2">
        <Input placeholder="Organization name" value={name} onChange={(e) => setName(e.target.value)} required className="flex-1" />
        <Button type="submit" disabled={createOrg.isPending}>{createOrg.isPending ? 'Creating…' : 'Create'}</Button>
        <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
      </form>
    </Card>
  );
}

export function SuperAdminPage() {
  const currentUser = useAuthStore((s) => s.user);
  const viewerIsSuperAdmin = isSuperAdmin(currentUser);
  const [showNewOrgForm, setShowNewOrgForm] = useState(false);
  const [topTab, setTopTab] = useUrlTab<'organizations' | 'billing' | 'revenue'>(['organizations', 'billing', 'revenue'], 'organizations');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);

  if (!viewerIsSuperAdmin && !isAdmin(currentUser)) {
    return (
      <Card>
        <p className="text-sm text-slate-400">Only super admins and admins can access this page.</p>
      </Card>
    );
  }

  const { data: orgsData, isLoading: orgsLoading } = useQuery<{ organizations: Organization[] }>({
    queryKey: ['organizations'],
    queryFn: async () => (await api.get('/organizations')).data,
    enabled: viewerIsSuperAdmin,
  });

  const { data: usersData, isLoading: usersLoading } = useQuery<{ users: AdminUser[]; featureKeys: string[] }>({
    queryKey: ['super-admin-users'],
    queryFn: async () => (await api.get('/super-admin/users')).data,
  });

  const { data: invitesData } = useQuery<{ invites: Invite[] }>({
    queryKey: ['super-admin-invites'],
    queryFn: async () => (await api.get('/super-admin/invites')).data,
  });

  const users = usersData?.users ?? [];
  const invites = invitesData?.invites ?? [];
  const featureKeys = usersData?.featureKeys ?? [];

  // An admin only ever has their own organization to show — build a
  // synthetic single-item list from their own user record's org rather
  // than fetching /organizations (super_admin only).
  const organizations: Organization[] = viewerIsSuperAdmin
    ? orgsData?.organizations ?? []
    : currentUser?.organization_id
    ? [{
        id: currentUser.organization_id,
        name: users.find((u) => u.id === currentUser.id)?.organization_name || 'Your organization',
        status: 'active',
        admin_count: users.filter((u) => u.organization_id === currentUser.organization_id && u.role === 'admin').length,
        employee_count: users.filter((u) => u.organization_id === currentUser.organization_id && u.role === 'employee').length,
        // Not viewer-editable — OrgSubscriptionPanel (where these matter)
        // is super-admin-only and never rendered for this synthetic
        // single-org view; these values are placeholders to satisfy the
        // shared Organization type.
        chatbot_credits_unlimited: true,
        chatbot_credits_remaining: 0,
        brand_color: null,
        logo_object_key: null,
      }]
    : [];

  const isLoading = (viewerIsSuperAdmin && orgsLoading) || usersLoading;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-100">
          <ShieldCheck size={20} className="text-orange-400" /> {viewerIsSuperAdmin ? 'Super Admin' : 'Team Management'}
        </h1>
        <p className="text-sm text-slate-500">
          {viewerIsSuperAdmin
            ? 'Every organization, its admins and employees, and pending invites — all in one place.'
            : "Your organization's admins, employees, and pending invites."}
        </p>
      </div>

      {viewerIsSuperAdmin && (
        <div className="flex gap-2 border-b border-surface-border">
          {(['organizations', 'billing', 'revenue'] as const).map((key) => (
            <button
              key={key}
              onClick={() => setTopTab(key)}
              className={`px-4 py-2 text-sm capitalize ${topTab === key ? 'border-b-2 border-accent text-slate-100' : 'text-slate-500 hover:text-slate-300'}`}
            >
              {key === 'billing' ? 'Plans & Vouchers' : key}
            </button>
          ))}
        </div>
      )}

      {(!viewerIsSuperAdmin || topTab === 'organizations') && (
        <>
          {viewerIsSuperAdmin && (
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setShowNewOrgForm((v) => !v)}>
                <Plus size={14} /> New Organization
              </Button>
            </div>
          )}
          {showNewOrgForm && <NewOrgForm onDone={() => setShowNewOrgForm(false)} />}

          {isLoading && <p className="text-sm text-slate-500">Loading…</p>}

          <div className="scrollbar-thin max-h-[70vh] overflow-y-auto pr-1">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {organizations.map((org) => (
                <OrgCard key={org.id} org={org} viewerIsSuperAdmin={viewerIsSuperAdmin} onOpen={() => setSelectedOrgId(org.id)} />
              ))}
            </div>
            {organizations.length === 0 && !isLoading && (
              <Card>
                <p className="text-sm text-slate-500">No organizations yet.</p>
              </Card>
            )}
          </div>

          {selectedOrgId && (() => {
            const selectedOrg = organizations.find((o) => o.id === selectedOrgId);
            return selectedOrg ? (
              <OrgDetailModal
                org={selectedOrg}
                users={users}
                invites={invites}
                featureKeys={featureKeys}
                viewerIsSuperAdmin={viewerIsSuperAdmin}
                onClose={() => setSelectedOrgId(null)}
              />
            ) : null;
          })()}
        </>
      )}

      {viewerIsSuperAdmin && topTab === 'billing' && <PlansVouchersTabs />}
      {viewerIsSuperAdmin && topTab === 'revenue' && <RevenueTab />}
    </div>
  );
}
