import { create } from 'zustand';

type ToastVariant = 'success' | 'error' | 'info';

interface Toast {
  id: string;
  message: string;
  variant: ToastVariant;
}

interface ToastState {
  toasts: Toast[];
  push: (message: string, variant: ToastVariant) => void;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (message, variant) => {
    const id = crypto.randomUUID();
    set((state) => ({ toasts: [...state.toasts, { id, message, variant }] }));
    // Auto-dismiss — errors linger a bit longer since they're more
    // likely to need re-reading than a quick success confirmation.
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, variant === 'error' ? 6000 : 3500);
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

/**
 * App-wide toast notifications, mounted once globally (Toaster in
 * AppShell) — same "one global store + one mounted component" pattern
 * as confirm.store.ts/ConfirmDialog. Use this instead of window.alert or
 * a bare inline `{error && <p>...}` for one-off success/error feedback.
 */
export const toast = {
  success: (message: string) => useToastStore.getState().push(message, 'success'),
  error: (message: string) => useToastStore.getState().push(message, 'error'),
  info: (message: string) => useToastStore.getState().push(message, 'info'),
};
