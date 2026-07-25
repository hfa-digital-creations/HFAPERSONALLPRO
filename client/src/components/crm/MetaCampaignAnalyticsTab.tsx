import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { RefreshCw, IndianRupee, Eye, Users, MousePointerClick, Percent, Target, TrendingUp } from 'lucide-react';
import { api } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { StatCard } from '@/components/dashboard/StatCard';

interface MetaAdAccount {
  id: string;
  meta_account_id: string;
  ad_account_id: string;
  name: string;
  currency: string | null;
  status: string | null;
}

interface MetaAccount {
  id: string;
  name: string;
  status: string;
  last_campaign_sync_at: string | null;
  last_campaign_sync_status: string | null;
}

function timeAgo(iso: string | null) {
  if (!iso) return null;
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

interface CampaignRow {
  id: string;
  campaignId: string;
  name: string;
  status: string | null;
  objective: string | null;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  leads: number;
  conversions: number;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  cpl: number | null;
  conversionRate: number | null;
}

interface TimeseriesPoint {
  date: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  leads: number;
}

type Totals = Omit<CampaignRow, 'id' | 'campaignId' | 'name' | 'status' | 'objective'>;

interface AnalyticsResponse {
  range: { since: string; until: string };
  totals: Totals;
  timeseries: TimeseriesPoint[];
  campaigns: CampaignRow[];
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoIso(days: number) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

function fmtMoney(n: number | null) {
  if (n == null) return '—';
  return `₹${n.toFixed(2)}`;
}
function fmtNumber(n: number | null) {
  if (n == null) return '—';
  return n.toLocaleString();
}
function fmtPercent(n: number | null) {
  if (n == null) return '—';
  return `${n.toFixed(2)}%`;
}

export function MetaCampaignAnalyticsTab() {
  const queryClient = useQueryClient();
  const [since, setSince] = useState(daysAgoIso(29));
  const [until, setUntil] = useState(todayIso());
  const [adAccountId, setAdAccountId] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [search, setSearch] = useState('');

  const { data: accountsData } = useQuery<{ adAccounts: MetaAdAccount[]; accounts: MetaAccount[] }>({
    queryKey: ['meta-accounts'],
    queryFn: async () => (await api.get('/crm/meta/accounts')).data,
    refetchInterval: 60000,
  });
  const adAccounts = accountsData?.adAccounts || [];
  const metaAccounts = accountsData?.accounts || [];

  const filters = { since, until, adAccountId: adAccountId || undefined, campaignId: campaignId || undefined, search: search || undefined };

  // A background job now auto-syncs every 3h (metaCampaignSync.job.js) —
  // refetching here means an already-open tab picks that up on its own
  // instead of only ever showing what was loaded on mount, matching the
  // Overview tab's existing live-feed pattern.
  const { data, isLoading } = useQuery<AnalyticsResponse>({
    queryKey: ['meta-campaign-analytics', filters],
    queryFn: async () => (await api.get('/crm/meta/campaigns/analytics', { params: filters })).data,
    refetchInterval: 60000,
  });

  const syncCampaigns = useMutation({
    mutationFn: async () => (await api.post(`/crm/meta/ad-accounts/${adAccountId}/sync-campaigns`, { since, until })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meta-campaign-analytics'] });
    },
  });

  const totals = data?.totals;
  const timeseries = data?.timeseries || [];
  const campaigns = data?.campaigns || [];

  // The campaign filter's own options come from the analytics response's
  // campaigns array (already filtered by ad account/search) rather than a
  // separate list endpoint.
  const campaignOptions = useMemo(() => campaigns.map((c) => ({ id: c.id, name: c.name })), [campaigns]);

  const revokedAccounts = metaAccounts.filter((a) => a.status === 'revoked');
  const syncTimestamps = metaAccounts
    .map((a) => a.last_campaign_sync_at)
    .filter((v): v is string => !!v)
    .sort();
  const mostRecentSync = syncTimestamps[syncTimestamps.length - 1];
  const anySyncFailed = metaAccounts.some((a) => a.last_campaign_sync_status === 'failed');

  return (
    <div className="space-y-6">
      {revokedAccounts.length > 0 && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
          {revokedAccounts.map((a) => a.name).join(', ')} — Meta connection needs to be reconnected. Data has stopped syncing for this account.
        </div>
      )}
      {revokedAccounts.length === 0 && anySyncFailed && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-300">
          The last automatic sync failed for one or more accounts — data below may be stale. Try "Sync Campaigns" manually.
        </div>
      )}
      {mostRecentSync && (
        <p className="text-xs text-slate-500">Last synced {timeAgo(mostRecentSync)} — auto-syncs every 3 hours.</p>
      )}
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-xs text-slate-500">Since</label>
            <Input type="date" value={since} onChange={(e) => setSince(e.target.value)} className="w-40" />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">Until</label>
            <Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="w-40" />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">Ad account</label>
            <select
              value={adAccountId}
              onChange={(e) => {
                setAdAccountId(e.target.value);
                setCampaignId('');
              }}
              className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="">All ad accounts</option>
              {adAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">Campaign</label>
            <select
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
              className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="">All campaigns</option>
              {campaignOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[160px] flex-1">
            <label className="mb-1 block text-xs text-slate-500">Search</label>
            <Input placeholder="Search campaign name…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Button
            onClick={() => syncCampaigns.mutate()}
            disabled={!adAccountId || syncCampaigns.isPending}
            title={adAccountId ? 'Sync campaigns/ad sets/ads/insights for this ad account' : 'Select an ad account to sync'}
          >
            <RefreshCw size={14} className={syncCampaigns.isPending ? 'animate-spin' : ''} />
            {syncCampaigns.isPending ? 'Syncing…' : 'Sync Campaigns'}
          </Button>
        </div>
        {syncCampaigns.isSuccess && (
          <p className="mt-2 text-xs text-emerald-400">
            Synced {syncCampaigns.data.campaigns} campaign(s), {syncCampaigns.data.adSets} ad set(s), {syncCampaigns.data.ads} ad(s).
          </p>
        )}
        {syncCampaigns.isError && <p className="mt-2 text-xs text-red-400">Sync failed — check the account's connection and try again.</p>}
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Spend" value={fmtMoney(totals?.spend ?? null)} icon={IndianRupee} />
        <StatCard label="Impressions" value={fmtNumber(totals?.impressions ?? null)} icon={Eye} />
        <StatCard label="Reach" value={fmtNumber(totals?.reach ?? null)} icon={Users} hint="Sum of daily reach, not deduplicated across days" />
        <StatCard label="Clicks" value={fmtNumber(totals?.clicks ?? null)} icon={MousePointerClick} />
        <StatCard label="CTR" value={fmtPercent(totals?.ctr ?? null)} icon={Percent} />
        <StatCard label="CPC" value={fmtMoney(totals?.cpc ?? null)} icon={IndianRupee} />
        <StatCard label="CPM" value={fmtMoney(totals?.cpm ?? null)} icon={IndianRupee} />
        <StatCard label="Cost Per Lead" value={fmtMoney(totals?.cpl ?? null)} icon={Target} />
        <StatCard label="Conversion Rate" value={fmtPercent(totals?.conversionRate ?? null)} icon={TrendingUp} hint="Leads whose CRM contact moved off 'lead'" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Spend over time</h2>
          {timeseries.length === 0 || timeseries.every((t) => t.spend === 0) ? (
            <p className="py-10 text-center text-sm text-slate-500">No spend data yet — sync an ad account to see real numbers.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={timeseries}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-chart-grid)" />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={12} />
                <Tooltip contentStyle={{ background: 'var(--color-chart-tooltip-bg)', border: '1px solid var(--color-chart-tooltip-border)', borderRadius: 8 }} />
                <Line type="monotone" dataKey="spend" name="Spend (₹)" stroke="#f97316" strokeWidth={2} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Leads over time</h2>
          {timeseries.length === 0 || timeseries.every((t) => t.leads === 0) ? (
            <p className="py-10 text-center text-sm text-slate-500">No leads in this range yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={timeseries}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-chart-grid)" />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ background: 'var(--color-chart-tooltip-bg)', border: '1px solid var(--color-chart-tooltip-border)', borderRadius: 8 }} />
                <Line type="monotone" dataKey="leads" name="Leads" stroke="#38bdf8" strokeWidth={2} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">Campaign breakdown</h2>
        {isLoading ? (
          <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
        ) : campaigns.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            No synced campaigns yet — connect an ad account and click "Sync Campaigns" to pull real data from Meta.
          </p>
        ) : (
          <div className="scrollbar-thin max-h-[480px] overflow-x-auto overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-surface-border text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3">Campaign</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Spend</th>
                  <th className="py-2 pr-3">Impressions</th>
                  <th className="py-2 pr-3">Reach</th>
                  <th className="py-2 pr-3">Clicks</th>
                  <th className="py-2 pr-3">CTR</th>
                  <th className="py-2 pr-3">CPC</th>
                  <th className="py-2 pr-3">CPM</th>
                  <th className="py-2 pr-3">Leads</th>
                  <th className="py-2 pr-3">CPL</th>
                  <th className="py-2 pr-3">Conv. Rate</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((c) => (
                  <tr key={c.id} className="border-b border-surface-border/50">
                    <td className="py-2 pr-3 text-slate-200">{c.name}</td>
                    <td className="py-2 pr-3 text-slate-400">{c.status || '—'}</td>
                    <td className="py-2 pr-3 text-slate-300">{fmtMoney(c.spend)}</td>
                    <td className="py-2 pr-3 text-slate-400">{fmtNumber(c.impressions)}</td>
                    <td className="py-2 pr-3 text-slate-400">{fmtNumber(c.reach)}</td>
                    <td className="py-2 pr-3 text-slate-400">{fmtNumber(c.clicks)}</td>
                    <td className="py-2 pr-3 text-slate-400">{fmtPercent(c.ctr)}</td>
                    <td className="py-2 pr-3 text-slate-400">{fmtMoney(c.cpc)}</td>
                    <td className="py-2 pr-3 text-slate-400">{fmtMoney(c.cpm)}</td>
                    <td className="py-2 pr-3 text-slate-300">{fmtNumber(c.leads)}</td>
                    <td className="py-2 pr-3 text-slate-300">{fmtMoney(c.cpl)}</td>
                    <td className="py-2 pr-3 text-slate-300">{fmtPercent(c.conversionRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
