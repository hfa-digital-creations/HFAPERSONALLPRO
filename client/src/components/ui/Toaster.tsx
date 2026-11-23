import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, XCircle, Info, X } from 'lucide-react';
import { useToastStore } from '@/store/toast.store';

const VARIANT_STYLES = {
  success: { icon: CheckCircle2, iconColor: 'text-emerald-400', border: 'border-emerald-500/30' },
  error: { icon: XCircle, iconColor: 'text-red-400', border: 'border-red-500/30' },
  info: { icon: Info, iconColor: 'text-accent-hover', border: 'border-accent/30' },
} as const;

export function Toaster() {
  const { toasts, dismiss } = useToastStore();

  return (
    <div className="fixed bottom-4 right-4 z-[110] flex w-full max-w-sm flex-col gap-2">
      <AnimatePresence>
        {toasts.map((t) => {
          const { icon: Icon, iconColor, border } = VARIANT_STYLES[t.variant];
          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              className={`flex items-start gap-2 rounded-xl border ${border} bg-surface-raised p-3 shadow-2xl`}
            >
              <Icon size={18} className={`mt-0.5 shrink-0 ${iconColor}`} />
              <p className="flex-1 text-sm text-slate-200">{t.message}</p>
              <button onClick={() => dismiss(t.id)} className="shrink-0 text-slate-500 hover:text-slate-300">
                <X size={14} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
