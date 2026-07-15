import { useQuery } from '@tanstack/react-query';
import { Clock, Download, FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface TimesheetRow {
  user_id: string;
  user_name: string;
  total_minutes: number;
  billable_minutes: number;
  entry_count: number;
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
  const { data, isLoading } = useQuery<{ timesheet: TimesheetRow[] }>({
    queryKey: ['timesheet', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/timesheet`)).data,
  });

  const rows = data?.timesheet ?? [];
  const totalMinutes = rows.reduce((sum, r) => sum + r.total_minutes, 0);
  const billableMinutes = rows.reduce((sum, r) => sum + r.billable_minutes, 0);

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
    </div>
  );
}
