import { create } from 'zustand';

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface ConfirmState extends ConfirmOptions {
  isOpen: boolean;
  resolve: ((value: boolean) => void) | null;
  request: (options: ConfirmOptions) => Promise<boolean>;
  settle: (value: boolean) => void;
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  isOpen: false,
  title: '',
  message: '',
  confirmLabel: 'Delete',
  danger: true,
  resolve: null,
  request: (options) =>
    new Promise<boolean>((resolve) => {
      set({
        isOpen: true,
        title: options.title,
        message: options.message,
        confirmLabel: options.confirmLabel ?? 'Delete',
        danger: options.danger ?? true,
        resolve,
      });
    }),
  settle: (value) => {
    get().resolve?.(value);
    set({ isOpen: false, resolve: null });
  },
}));

/**
 * Awaitable confirmation, mounted once globally (ConfirmDialog in
 * AppShell) instead of every delete button needing its own dialog state —
 * `if (!(await confirmAction({...}))) return;` before a delete mutation.
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return useConfirmStore.getState().request(options);
}
