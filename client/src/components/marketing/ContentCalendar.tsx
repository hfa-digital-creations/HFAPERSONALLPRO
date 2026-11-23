import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { toast } from '@/store/toast.store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface Item {
  id: string;
  platform: string;
  topic: string;
  hook: string | null;
  caption: string | null;
  format: string | null;
  status: string | null;
  scheduled_for: string | null;
}

const PLATFORM_COLOR: Record<string, string> = {
  instagram: 'bg-pink-500/20 text-pink-200',
  facebook: 'bg-blue-500/20 text-blue-200',
  whatsapp: 'bg-emerald-500/20 text-emerald-200',
  youtube: 'bg-red-500/20 text-red-200',
  linkedin: 'bg-sky-500/20 text-sky-200',
  google: 'bg-amber-500/20 text-amber-200',
  general: 'bg-slate-500/20 text-slate-200',
};
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function ContentCalendar() {
  const qc = useQueryClient();
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [open, setOpen] = useState<Item | null>(null);
  const { data } = useQuery<{ content: Item[] }>({ queryKey: ['marketing-content'], queryFn: async () => (await api.get('/marketing/content')).data });
  const items = data?.content ?? [];
  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const it of items) if (it.scheduled_for) m.set(it.scheduled_for, [...(m.get(it.scheduled_for) || []), it]);
    return m;
  }, [items]);
  const unscheduled = items.filter((i) => !i.scheduled_for).length;

  const move = useMutation({
    mutationFn: async ({ id, date }: { id: string; date: string | null }) => api.patch(`/marketing/content/${id}`, { scheduledFor: date }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['marketing-content'] }),
    onError: () => toast.error('Could not move that post'),
  });
  const markPosted = useMutation({
    mutationFn: async (id: string) => api.patch(`/marketing/content/${id}`, { status: 'posted' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['marketing-content'] });
      setOpen(null);
    },
  });

  const first = new Date(month);
  const offset = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + daysInMonth) / 7) * 7 }, (_, i) => {
    const day = i - offset + 1;
    return day >= 1 && day <= daysInMonth ? new Date(month.getFullYear(), month.getMonth(), day) : null;
  });
  const today = ymd(new Date());

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button variant="ghost" className="!px-2" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Previous month">
            <ChevronLeft size={16} />
          </Button>
          <p className="w-40 text-center text-sm font-semibold text-slate-100">{month.toLocaleString('en-IN', { month: 'long', year: 'numeric' })}</p>
          <Button variant="ghost" className="!px-2" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Next month">
            <ChevronRight size={16} />
          </Button>
        </div>
        <p className="text-xs text-slate-500">Drag a post to another day to reschedule{unscheduled ? ` · ${unscheduled} unscheduled in Content` : ''}</p>
      </div>

      <Card className="overflow-x-auto !p-0">
        <div className="grid min-w-[720px] grid-cols-7">
          {WEEK.map((d) => (
            <div key={d} className="border-b border-surface-border px-2 py-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500">
              {d}
            </div>
          ))}
          {cells.map((date, i) => {
            const key = date ? ymd(date) : `x${i}`;
            const dayItems = date ? byDay.get(key) || [] : [];
            return (
              <div
                key={key}
                onDragOver={(e) => date && e.preventDefault()}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData('text/plain');
                  if (date && id) move.mutate({ id, date: key });
                }}
                className={clsx('min-h-[96px] border-b border-r border-surface-border p-1.5', !date && 'bg-surface-raised/30')}
              >
                {date && <p className={clsx('mb-1 text-[11px]', key === today ? 'font-semibold text-accent-hover' : 'text-slate-500')}>{date.getDate()}</p>}
                <div className="space-y-1">
                  {dayItems.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('text/plain', it.id)}
                      onClick={() => setOpen(it)}
                      className={clsx('block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px]', PLATFORM_COLOR[it.platform] || PLATFORM_COLOR.general, it.status === 'posted' && 'line-through opacity-60')}
                      title={it.topic}
                    >
                      {it.format ? `${it.format} · ` : ''}
                      {it.topic}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setOpen(null)}>
          <Card className="w-full max-w-lg space-y-3 p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs uppercase tracking-wider text-slate-500">
                  {open.platform}
                  {open.format ? ` · ${open.format}` : ''} · {open.scheduled_for}
                </p>
                <p className="text-sm font-semibold text-slate-100">{open.topic}</p>
              </div>
              <button type="button" onClick={() => setOpen(null)} className="text-slate-400" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            {open.hook && <p className="text-sm text-slate-200">“{open.hook}”</p>}
            {open.caption && <p className="whitespace-pre-wrap text-sm text-slate-400">{open.caption}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => move.mutate({ id: open.id, date: null }, { onSuccess: () => setOpen(null) })}>
                Unschedule
              </Button>
              {open.status !== 'posted' && <Button onClick={() => markPosted.mutate(open.id)}>Mark as posted</Button>}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
