import { type FormEvent, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { confirmAction } from '@/store/confirm.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useHolidays } from '@/hooks/useHrLookups';

interface LeaveRow {
  id: string;
  employee_name: string;
  start_date: string;
  end_date: string;
  status: 'pending' | 'approved' | 'rejected';
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function LeaveCalendarTab() {
  const queryClient = useQueryClient();
  const [cursor, setCursor] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [name, setName] = useState('');
  const [holidayDate, setHolidayDate] = useState('');
  const [region, setRegion] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data: leavesData } = useQuery<{ leaves: LeaveRow[] }>({
    queryKey: ['leaves'],
    queryFn: async () => (await api.get('/hr/leaves')).data,
  });
  const { data: holidaysData } = useHolidays();

  const createHoliday = useMutation({
    mutationFn: async () => (await api.post('/hr/holidays', { name, holidayDate, region: region || undefined })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-holidays'] });
      setName('');
      setHolidayDate('');
      setRegion('');
    },
  });

  const deleteHoliday = useMutation({
    mutationFn: async (id: string) => api.delete(`/hr/holidays/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['hr-holidays'] }),
  });

  async function handleDeleteHoliday(id: string, holidayName: string) {
    if (await confirmAction({ title: 'Delete holiday?', message: `"${holidayName}" will move to Trash and can be restored within 30 days, after which it's permanently deleted.` })) {
      deleteHoliday.mutate(id);
    }
  }

  const bulkDeleteHolidays = useMutation({
    mutationFn: async (ids: string[]) => Promise.all(ids.map((id) => api.delete(`/hr/holidays/${id}`))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hr-holidays'] });
      setSelectedIds(new Set());
    },
  });

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (
      await confirmAction({
        title: `Delete ${ids.length} holiday${ids.length === 1 ? '' : 's'}?`,
        message: `They'll move to Trash and can be restored within 30 days, after which they're permanently deleted.`,
      })
    ) {
      bulkDeleteHolidays.mutate(ids);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !holidayDate) return;
    createHoliday.mutate();
  }

  const approvedLeaves = useMemo(
    () => (leavesData?.leaves || []).filter((l) => l.status === 'approved'),
    [leavesData]
  );
  const holidaysByDate = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of holidaysData?.holidays || []) map.set(h.holiday_date.slice(0, 10), h.name);
    return map;
  }, [holidaysData]);

  const monthLabel = cursor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const firstOfMonth = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const startOffset = firstOfMonth.getDay();
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const todayKey = toDateKey(new Date());

  const cells: (Date | null)[] = [
    ...Array.from({ length: startOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(cursor.getFullYear(), cursor.getMonth(), i + 1)),
  ];

  function leavesOnDay(key: string) {
    return approvedLeaves.filter((l) => key >= l.start_date.slice(0, 10) && key <= l.end_date.slice(0, 10));
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-slate-200">{monthLabel}</p>
          <div className="flex gap-1">
            <Button variant="outline" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}>
              <ChevronLeft size={14} />
            </Button>
            <Button variant="outline" onClick={() => setCursor(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
              Today
            </Button>
            <Button variant="outline" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}>
              <ChevronRight size={14} />
            </Button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-2">
          {WEEKDAYS.map((d) => (
            <p key={d} className="text-center text-xs font-semibold uppercase text-slate-500">
              {d}
            </p>
          ))}
          {cells.map((date, i) => {
            if (!date) return <div key={`empty-${i}`} />;
            const key = toDateKey(date);
            const dayLeaves = leavesOnDay(key);
            const holidayName = holidaysByDate.get(key);
            const isToday = key === todayKey;
            return (
              <div
                key={key}
                className={`min-h-[90px] rounded-lg border p-2 ${
                  holidayName ? 'border-amber-500/40 bg-amber-500/5' : 'border-surface-border'
                } ${isToday ? 'ring-1 ring-accent/50' : ''}`}
              >
                <p className={`mb-1 text-xs ${isToday ? 'font-semibold text-accent-hover' : 'text-slate-500'}`}>
                  {date.getDate()}
                </p>
                {holidayName && <p className="mb-1 truncate text-[11px] text-amber-400">{holidayName}</p>}
                <div className="space-y-1">
                  {dayLeaves.slice(0, 3).map((l) => (
                    <div
                      key={l.id}
                      className="truncate rounded bg-surface px-1.5 py-0.5 text-[11px] text-slate-300"
                      title={l.employee_name}
                    >
                      {l.employee_name}
                    </div>
                  ))}
                  {dayLeaves.length > 3 && <p className="text-[10px] text-slate-600">+{dayLeaves.length - 3} more</p>}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card>
        <p className="mb-3 text-sm font-medium text-slate-200">Holidays</p>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <Input placeholder="Holiday name" value={name} onChange={(e) => setName(e.target.value)} required />
          <Input type="date" value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)} required />
          <Input placeholder="Region (optional)" value={region} onChange={(e) => setRegion(e.target.value)} />
          <Button type="submit" disabled={createHoliday.isPending}>
            {createHoliday.isPending ? 'Adding…' : 'Add Holiday'}
          </Button>
        </form>

        {selectedIds.size > 0 && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5">
            <p className="text-sm text-slate-200">
              {selectedIds.size} holiday{selectedIds.size === 1 ? '' : 's'} selected
            </p>
            <div className="flex items-center gap-2">
              <button onClick={() => setSelectedIds(new Set())} className="text-xs text-slate-400 hover:text-slate-200">
                Clear
              </button>
              <Button variant="danger" onClick={handleBulkDelete} disabled={bulkDeleteHolidays.isPending}>
                <Trash2 size={14} /> {bulkDeleteHolidays.isPending ? 'Deleting…' : 'Delete Selected'}
              </Button>
            </div>
          </div>
        )}

        <div className="mt-4 space-y-1">
          {holidaysData?.holidays.length === 0 && <p className="text-xs text-slate-500">No holidays added yet.</p>}
          {holidaysData?.holidays.map((h) => (
            <div key={h.id} className="flex items-center justify-between text-sm">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selectedIds.has(h.id)}
                  onChange={() => toggleSelected(h.id)}
                  className="cursor-pointer accent-accent"
                  aria-label={`Select ${h.name}`}
                />
                <span className="text-slate-300">
                  {new Date(h.holiday_date).toLocaleDateString('en-IN')} — {h.name}
                  {h.region && <span className="text-slate-500"> ({h.region})</span>}
                </span>
              </div>
              <button onClick={() => handleDeleteHoliday(h.id, h.name)} className="text-slate-500 hover:text-red-400">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
