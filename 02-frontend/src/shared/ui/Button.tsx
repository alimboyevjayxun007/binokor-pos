import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/shared/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Chap tomondagi ikonka (Lucide komponenti) */
  icon?: ReactNode;
  /** Yuklanish holati — tugma bloklanadi va aylanuvchi ikonka chiqadi */
  loading?: boolean;
  /** Konteyner kengligini to'liq egallaydi */
  block?: boolean;
}

/**
 * Tugma. Ko'rinish `shell.css` dagi `.btn` klasslaridan keladi — ya'ni
 * 1-bosqichdagi maket bilan aynan bir xil.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, loading, block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn('btn', `btn--${variant}`, `btn--${size}`, !children && 'btn--icon', block && 'w-full', className)}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="animate-spin" aria-hidden /> : icon}
      {children ? <span>{children}</span> : null}
    </button>
  );
});
