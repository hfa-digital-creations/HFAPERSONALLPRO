import { AlertTriangle } from 'lucide-react';
import { useConfirmStore } from '@/store/confirm.store';
import { Button } from './Button';

export function ConfirmDialog() {
  const { isOpen, title, message, confirmLabel, danger, settle } = useConfirmStore();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" onClick={() => settle(false)}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl border border-surface-border bg-surface-raised p-5 shadow-2xl"
      >
        <div className="mb-3 flex items-center gap-2">
          <div className={`rounded-lg p-2 ${danger ? 'bg-red-500/15 text-red-400' : 'bg-accent/15 text-accent-hover'}`}>
            <AlertTriangle size={18} />
          </div>
          <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
        </div>
        <p className="mb-5 text-sm text-slate-400">{message}</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => settle(false)}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => settle(true)}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
