import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Download, FileText, Receipt } from 'lucide-react';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface TimesheetRow {
  user_id: string;
  user_name: string;
  total_minutes: number;
  billable_minutes: number;
  entry_count: number;
}

interface BillableSummary {
  hasClient: boolean;
  hourlyRate: string | null;
  tasks: { task_id: string; task_title: string; minutes: number }[];
  totalMinutes: number;
}

function formatMinutes(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
}

interface TimesheetViewProps {
  projectId: string;
}

export function TimesheetView({ projectId }: TimesheetViewProps) {
  const queryClient = useQueryClient();
  const [hourlyRate, setHourlyRate] = useState('');
  const [dueDate, setDueDate] = useState('');

  const { data, isLoading } = useQuery<{ timesheet: TimesheetRow[] }>({
    queryKey: ['timesheet', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/timesheet`)).data,
  });

  const { data: billable } = useQuery<BillableSummary>({
    queryKey: ['billable', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/timesheet/billable`)).data,
  });

  const convertToInvoice = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/projects/${projectId}/timesheet/convert-to-invoice`, {
          hourlyRate: Number(hourlyRate || billable?.hourlyRate),
          dueDate: dueDate || undefined,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['billable', projectId] });
      queryClient.invalidateQueries({ queryKey: ['timesheet', projectId] });
      setDueDate('');
    },
  });

  const rows = data?.timesheet ?? [];
  const totalMinutes = rows.reduce((sum, r) => sum + r.total_minutes, 0);
  const billableMinutes = rows.reduce((sum, r) => sum + r.billable_minutes, 0);
  const effectiveRate = hourlyRate || billable?.hourlyRate || '';

  return (
    <div className="space-y-4">
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          onClick={() => downloadFile(`/projects/${projectId}/timesheet/export.csv`, 'timesheet.csv')}
          disabled={rows.length === 0}
        >
          <Download size={14} /> CSV
        </Button>
        <Button
          variant="outline"
          onClick={() => downloadFile(`/projects/${projectId}/timesheet/export.pdf`, 'timesheet.pdf')}
          disabled={rows.length === 0}
        >
          <FileText size={14} /> PDF
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card className="flex items-center gap-3">
          <div className="rounded-lg bg-accent/15 p-2 text-accent-hover">
            <Clock size={18} />
          </div>
          <div>
            <p className="text-xs text-slate-500">Total Tracked</p>
            <p className="text-lg font-semibold text-slate-100">{formatMinutes(totalMinutes)}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <div className="rounded-lg bg-emerald-500/15 p-2 text-emerald-400">
            <Clock size={18} />
          </div>
          <div>
            <p className="text-xs text-slate-500">Billable</p>
            <p className="text-lg font-semibold text-slate-100">{formatMinutes(billableMinutes)}</p>
          </div>
        </Card>
      </div>

      <Card className="p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-surface-border text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Team Member</th>
              <th className="px-4 py-3">Total Time</th>
              <th className="px-4 py-3">Billable</th>
              <th className="px-4 py-3">Entries</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={4}>
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td className="px-4 py-4 text-slate-500" colSpan={4}>
                  No time tracked yet. Start a timer or log time from any task.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.user_id} className="border-b border-surface-border last:border-0">
                <td className="px-4 py-3 text-slate-200">{r.user_name}</td>
                <td className="px-4 py-3 text-slate-300">{formatMinutes(r.total_minutes)}</td>
                <td className="px-4 py-3 text-slate-400">{formatMinutes(r.billable_minutes)}</td>
                <td className="px-4 py-3 text-slate-500">{r.entry_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {billable && billable.totalMinutes > 0 && (
        <Card>
          <p className="mb-2 flex items-center gap-1 text-sm font-medium text-slate-200">
            <Receipt size={14} /> Convert Billable Time to Invoice
          </p>
          {!billable.hasClient ? (
            <p className="text-xs text-amber-400">
              This project has no client linked — link one in the project details before invoicing tracked time.
            </p>
          ) : (
            <>
              <div className="mb-3 space-y-1">
                {billable.tasks.map((t) => (
                  <p key={t.task_id} className="text-xs text-slate-400">
                    {t.task_title} — {formatMinutes(t.minutes)}
                  </p>
                ))}
                <p className="text-xs font-medium text-slate-300">
                  Total uninvoiced billable: {formatMinutes(billable.totalMinutes)}
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Hourly Rate (₹)</label>
                  <Input
                    type="number"
                    placeholder="e.g. 1500"
                    value={effectiveRate}
                    onChange={(e) => setHourlyRate(e.target.value)}
                    className="w-32"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">Due Date (optional)</label>
                  <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </div>
                <Button
                  onClick={() => convertToInvoice.mutate()}
                  disabled={!effectiveRate || Number(effectiveRate) <= 0 || convertToInvoice.isPending}
                >
                  {convertToInvoice.isPending ? 'Converting…' : 'Convert to Invoice'}
                </Button>
              </div>
              {convertToInvoice.isError && (
                <p className="mt-2 text-xs text-red-400">
                  {(convertToInvoice.error as any)?.response?.data?.error || 'Failed to convert.'}
                </p>
              )}
              {convertToInvoice.isSuccess && (
                <p className="mt-2 text-xs text-emerald-400">
                  Invoice {convertToInvoice.data.invoice.invoice_number} created for ₹
                  {Number(convertToInvoice.data.invoice.total_amount).toLocaleString('en-IN')}. Open Documents to
                  review it.
                </p>
              )}
            </>
          )}
        </Card>
      )}
    </div>
  );
}
