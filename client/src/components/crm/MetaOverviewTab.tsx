import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Facebook, Users, Building2, Wallet, FileText, RefreshCw, Unlink, X } from 'lucide-react';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { openMetaConnect, broadcastMetaConnect } from '@/lib/metaConnect';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { StatCard } from '@/components/dashboard/StatCard';

interface MetaAccount {
  id: string;
  meta_user_id: string;
  name: string;
  status: 'active' | 'revoked';
  connected_at: string;
}

interface MetaPage {
  id: string;
  meta_account_id: string;
  page_id: string;
  name: string;
  category: string | null;
  webhook_subscribed: boolean;
  business_name: string | null;
}

interface MetaAdAccount {
  id: string;
  meta_account_id: string;
  ad_account_id: string;
  name: string;
  currency: string | null;
  status: string | null;
}

interface MetaLeadForm {
  id: string;
  page_id: string;
  meta_page_id: string;
  name: string;
  status: string | null;
}

interface MetaLead {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  page_name: string | null;
  form_name: string | null;
  campaign_name: string | null;
  campaign_id: string | null;
  client_name: string | null;
  created_time: string | null;
  synced_at: string;
}

interface DashboardStats {
  connectedAccounts: number;
  connectedPages: number;
  connectedAdAccounts: number;
  activeLeadForms: number;
  totalLeads: number;
  todayLeads: number;
  thisWeekLeads: number;
  thisMonthLeads: number;
  latestLeads: MetaLead[];
}

function timeAgo(iso: string | null) {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function MetaOverviewTab() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    // This tab is the one Meta redirected back to (the login ran in a new
    // tab). Tell the original tab, show the result here, and close this
    // tab if the browser lets us (it does when we opened it).
    if (searchParams.get('connected') === '1') {
      broadcastMetaConnect({ type: 'connected' });
      setBanner({ type: 'success', message: 'Meta account connected successfully. You can close this tab — your other tab has updated.' });
      searchParams.delete('connected');
      setSearchParams(searchParams, { replace: true });
      setTimeout(() => window.close(), 2500);
    } else if (searchParams.get('error')) {
      const message = searchParams.get('error') || 'Unknown error';
      broadcastMetaConnect({ type: 'error', message });
      setBanner({ type: 'error', message: `Connection failed: ${message}` });
      searchParams.delete('error');
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data: dashboard } = useQuery<DashboardStats>({
    queryKey: ['meta-dashboard'],
    queryFn: async () => (await api.get('/crm/meta/dashboard')).data,
    refetchInterval: 30000,
  });

  const { data: accountsData } = useQuery<{ accounts: MetaAccount[]; pages: MetaPage[]; adAccounts: MetaAdAccount[]; leadForms: MetaLeadForm[] }>({
    queryKey: ['meta-accounts'],
    queryFn: async () => (await api.get('/crm/meta/accounts')).data,
  });

  const { data: leadsData } = useQuery<{ leads: MetaLead[] }>({
    queryKey: ['meta-leads'],
    queryFn: async () => (await api.get('/crm/meta/leads')).data,
  });

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const handler = () => {
      queryClient.invalidateQueries({ queryKey: ['meta-leads'] });
      queryClient.invalidateQueries({ queryKey: ['meta-dashboard'] });
    };
    socket.on('crm:meta-lead', handler);
    return () => {
      socket.off('crm:meta-lead', handler);
    };
  }, [queryClient]);

  const connect = useMutation({
    // Opens Meta's login in a new tab; this tab stays on the app.
    mutationFn: (win: Window | null) => openMetaConnect(win),
    onError: (err: unknown) => {
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Could not start the Meta connect flow — please try again.';
      setBanner({ type: 'error', message });
    },
  });

  const disconnect = useMutation({
    mutationFn: async (id: string) => api.post(`/crm/meta/accounts/${id}/disconnect`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['meta-accounts'] }),
  });

  const syncPage = useMutation({
    mutationFn: async (pageId: string) => (await api.post(`/crm/meta/pages/${pageId}/sync-leads`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meta-leads'] });
      queryClient.invalidateQueries({ queryKey: ['meta-dashboard'] });
    },
  });

  async function handleDisconnect(account: MetaAccount) {
    if (
      await confirmAction({
        title: 'Disconnect Meta account?',
        message: `"${account.name}" will stop syncing new leads. Existing leads and CRM contacts are kept.`,
        confirmLabel: 'Disconnect',
        danger: true,
      })
    ) {
      disconnect.mutate(account.id);
    }
  }

  const accounts = accountsData?.accounts || [];
  const pages = accountsData?.pages || [];
  const adAccounts = accountsData?.adAccounts || [];
  const leadForms = accountsData?.leadForms || [];
  const leads = leadsData?.leads || [];

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm ${
            banner.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-300'
              : 'border-red-500/30 bg-red-500/5 text-red-300'
          }`}
        >
          {banner.message}
          <button onClick={() => setBanner(null)} className="text-current opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      <Card>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Facebook size={18} className="text-accent-hover" />
            <h2 className="text-sm font-semibold text-slate-200">Connected Meta Accounts</h2>
          </div>
          <Button onClick={() => connect.mutate(window.open('', '_blank'))} disabled={connect.isPending}>
            {connect.isPending ? 'Opening Meta…' : '+ Connect Meta Account'}
          </Button>
        </div>

        {accounts.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No Meta accounts connected yet. Connect a Business account to start capturing Facebook &amp; Instagram Lead
            Ads automatically.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {accounts.map((account) => (
              <div key={account.id} className="rounded-lg border border-surface-border p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-200">
                      {account.name}{' '}
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-[10px] uppercase ${
                          account.status === 'active' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-700 text-slate-400'
                        }`}
                      >
                        {account.status}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">Connected {timeAgo(account.connected_at)}</p>
                  </div>
                  {account.status === 'active' && (
                    <button
                      onClick={() => handleDisconnect(account)}
                      className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-400"
                    >
                      <Unlink size={13} /> Disconnect
                    </button>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {pages
                    .filter((p) => p.meta_account_id === account.id)
                    .map((page) => (
                      <div key={page.id} className="flex items-center justify-between rounded-md bg-surface px-3 py-2 text-xs">
                        <span className="text-slate-300">
                          {page.name}
                          {!page.webhook_subscribed && <span className="ml-2 text-amber-400">(webhook not active)</span>}
                        </span>
                        <button
                          onClick={() => syncPage.mutate(page.id)}
                          disabled={syncPage.isPending}
                          title="Manually sync leads for this page"
                          className="flex items-center gap-1 text-slate-500 hover:text-accent-hover"
                        >
                          <RefreshCw size={12} className={syncPage.isPending ? 'animate-spin' : ''} /> Sync
                        </button>
                      </div>
                    ))}
                  {adAccounts
                    .filter((a) => a.meta_account_id === account.id)
                    .map((ad) => (
                      <div key={ad.id} className="flex items-center justify-between rounded-md bg-surface px-3 py-2 text-xs text-slate-300">
                        <span>{ad.name}</span>
                        <span className="text-slate-500">{ad.currency}</span>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Connected Pages" value={String(dashboard?.connectedPages ?? 0)} icon={Users} />
        <StatCard label="Connected Ad Accounts" value={String(dashboard?.connectedAdAccounts ?? 0)} icon={Building2} />
        <StatCard label="Active Lead Forms" value={String(dashboard?.activeLeadForms ?? 0)} icon={FileText} />
        <StatCard label="Total Leads" value={String(dashboard?.totalLeads ?? 0)} icon={Wallet} />
        <StatCard label="Today's Leads" value={String(dashboard?.todayLeads ?? 0)} icon={Wallet} />
        <StatCard label="This Week's Leads" value={String(dashboard?.thisWeekLeads ?? 0)} icon={Wallet} />
        <StatCard label="This Month's Leads" value={String(dashboard?.thisMonthLeads ?? 0)} icon={Wallet} />
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Live Lead Feed</h2>
        {leads.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            No Meta leads yet — they'll appear here automatically as soon as someone submits a Lead Ad form.
          </p>
        ) : (
          <div className="scrollbar-thin max-h-[480px] overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-surface-border text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Contact</th>
                  <th className="py-2 pr-3">Page</th>
                  <th className="py-2 pr-3">Campaign</th>
                  <th className="py-2 pr-3">CRM Contact</th>
                  <th className="py-2 pr-3">Received</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => (
                  <tr key={lead.id} className="border-b border-surface-border/50">
                    <td className="py-2 pr-3 text-slate-200">{lead.full_name || '—'}</td>
                    <td className="py-2 pr-3 text-slate-400">
                      {lead.email && <div>{lead.email}</div>}
                      {lead.phone && <div>{lead.phone}</div>}
                    </td>
                    <td className="py-2 pr-3 text-slate-400">{lead.page_name || '—'}</td>
                    <td className="py-2 pr-3 text-slate-400">{lead.campaign_name || lead.campaign_id || '—'}</td>
                    <td className="py-2 pr-3 text-slate-400">{lead.client_name || '—'}</td>
                    <td className="py-2 pr-3 text-slate-500">{timeAgo(lead.created_time || lead.synced_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {leadForms.length > 0 && (
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Lead Forms</h2>
          <div className="space-y-1.5 text-sm">
            {leadForms.map((form) => (
              <div key={form.id} className="flex items-center justify-between text-slate-300">
                <span>{form.name}</span>
                <span className="text-xs text-slate-500">{form.status || 'unknown'}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
