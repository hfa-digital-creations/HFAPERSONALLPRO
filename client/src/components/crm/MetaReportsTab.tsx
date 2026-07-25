import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

type ReportType =
  | 'leads-over-time'
  | 'campaign-performance'
  | 'employee-performance'
  | 'conversion-funnel'
  | 'revenue-by-campaign'
  | 'lead-source-analysis'
  | 'lead-submissions';

const REPORT_LABELS: Record<ReportType, string> = {
  'leads-over-time': 'Leads Over Time',
  'campaign-performance': 'Campaign Performance',
  'employee-performance': 'Employee Performance',
  'conversion-funnel': 'Conversion Funnel',
  'revenue-by-campaign': 'Revenue by Campaign',
  'lead-source-analysis': 'Lead Source Analysis',
  'lead-submissions': 'Lead Submissions',
};

interface MetaAdAccount {
  id: string;
  name: string;
}

interface ReportColumn {
  key: string;
  label: string;
  width?: number;
}

interface ReportResponse {
  range: { since: string; until: string };
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  summary?: Record<string, unknown>;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoIso(days: number) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

function formatCell(value: unknown) {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') return value % 1 === 0 ? value.toLocaleString() : value.toFixed(2);
  return String(value);
}

export function MetaReportsTab() {
  const [reportType, setReportType] = useState<ReportType>('leads-over-time');
  const [since, setSince] = useState(daysAgoIso(29));
  const [until, setUntil] = useState(todayIso());
  const [groupBy, setGroupBy] = useState<'day' | 'week' | 'month'>('day');
  const [sourceDimension, setSourceDimension] = useState<'campaign' | 'page' | 'form'>('campaign');
  const [adAccountId, setAdAccountId] = useState('');
  const [search, setSearch] = useState('');

  const { data: accountsData } = useQuery<{ adAccounts: MetaAdAccount[] }>({
    queryKey: ['meta-accounts'],
    queryFn: async () => (await api.get('/crm/meta/accounts')).data,
  });
  const adAccounts = accountsData?.adAccounts || [];

  const filters = {
    since,
    until,
    ...(reportType === 'leads-over-time' ? { groupBy } : {}),
    ...(reportType === 'lead-source-analysis' ? { sourceDimension } : {}),
    ...(reportType === 'campaign-performance' ? { adAccountId: adAccountId || undefined, search: search || undefined } : {}),
    ...(reportType === 'lead-submissions' ? { search: search || undefined } : {}),
  };

  const { data, isLoading } = useQuery<ReportResponse>({
    queryKey: ['meta-report', reportType, filters],
    queryFn: async () => (await api.get(`/crm/meta/reports/${reportType}`, { params: filters })).data,
    refetchInterval: 60000,
  });

  const columns = data?.columns || [];
  const rows = data?.rows || [];
  const summary = data?.summary;

  function exportUrl(kind: 'csv' | 'pdf') {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value));
    });
    return `/crm/meta/reports/${reportType}/export.${kind}?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-xs text-slate-500">Report</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportType)}
              className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {(Object.keys(REPORT_LABELS) as ReportType[]).map((t) => (
                <option key={t} value={t}>
                  {REPORT_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">Since</label>
            <Input type="date" value={since} onChange={(e) => setSince(e.target.value)} className="w-40" />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">Until</label>
            <Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="w-40" />
          </div>

          {reportType === 'leads-over-time' && (
            <div>
              <label className="mb-1 block text-xs text-slate-500">Group by</label>
              <select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value as 'day' | 'week' | 'month')}
                className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="day">Day</option>
                <option value="week">Week</option>
                <option value="month">Month</option>
              </select>
            </div>
          )}

          {reportType === 'lead-source-analysis' && (
            <div>
              <label className="mb-1 block text-xs text-slate-500">Source</label>
              <select
                value={sourceDimension}
                onChange={(e) => setSourceDimension(e.target.value as 'campaign' | 'page' | 'form')}
                className="rounded-lg border border-surface-border bg-surface-raised px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="campaign">Campaign</option>
                <option value="page">Page</option>
                <option value="form">Form</option>
              </select>
            </div>
          )}

          {reportType === 'campaign-performance' && (
            <>
              <div>
                <label className="mb-1 block text-xs text-slate-500">Ad account</label>
                <select
                  value={adAccountId}
                  onChange={(e) => setAdAccountId(e.target.value)}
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
              <div className="min-w-[160px] flex-1">
                <label className="mb-1 block text-xs text-slate-500">Search</label>
                <Input placeholder="Search campaign name…" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </>
          )}

          {reportType === 'lead-submissions' && (
            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block text-xs text-slate-500">Search</label>
              <Input placeholder="Search name, email, phone, campaign…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          )}

          <Button variant="outline" onClick={() => downloadFile(exportUrl('csv'), `${reportType}-${since}-to-${until}.csv`)}>
            <Download size={14} /> Export CSV
          </Button>
          <Button variant="outline" onClick={() => downloadFile(exportUrl('pdf'), `${reportType}-${since}-to-${until}.pdf`)}>
            <FileText size={14} /> Export PDF
          </Button>
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-slate-200">{REPORT_LABELS[reportType]}</h2>
        {isLoading ? (
          <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">No data in this range yet.</p>
        ) : (
          <div className="scrollbar-thin max-h-[480px] overflow-x-auto overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-surface-border text-xs uppercase text-slate-500">
                  {columns.map((c) => (
                    <th key={c.key} className="py-2 pr-3">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i} className="border-b border-surface-border/50">
                    {columns.map((c) => (
                      <td key={c.key} className="py-2 pr-3 text-slate-300">
                        {formatCell(row[c.key])}
                      </td>
                    ))}
                  </tr>
                ))}
                {summary && (
                  <tr className="border-t border-surface-border font-semibold text-slate-100">
                    {columns.map((c) => (
                      <td key={c.key} className="py-2 pr-3">
                        {formatCell(summary[c.key])}
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
