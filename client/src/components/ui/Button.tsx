import { type ButtonHTMLAttributes, forwardRef } from 'react';
import clsx from 'clsx';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'ghost' | 'outline' | 'danger';
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', ...props }, ref) => (
    <button
      ref={ref}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
        variant === 'primary' && 'bg-accent text-white hover:bg-accent-hover',
        variant === 'outline' && 'border border-surface-border text-slate-200 hover:bg-surface-raised',
        variant === 'ghost' && 'text-slate-300 hover:bg-surface-raised',
        variant === 'danger' && 'bg-red-600 text-white hover:bg-red-500',
        className
      )}
      {...props}
    />
  )
);
Button.displayName = 'Button';
