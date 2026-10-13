import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { useToastStore, type ToastItem, type ToastTone } from './toast.store';

/* ===== Yuklanish va bo'sh holatlar ===== */

export function Spinner({ size = 20, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cn('animate-spin', className)} aria-label="Yuklanmoqda" />;
}

export function LoadingBlock({ label = 'Yuklanmoqda...' }: { label?: string }) {
  return (
    <div className="col items-center justify-center gap-3 py-12" role="status">
      <Spinner size={24} className="muted" />
      <span className="t-small muted">{label}</span>
    </div>
  );
}

export function Skeleton({ height = 16, width = '100%', className }: { height?: number | string; width?: number | string; className?: string }) {
  return <span className={cn('skeleton', className)} style={{ height, width, display: 'block' }} />;
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="empty-state" role="alert">
      <span className="empty-state__icon" style={{ color: 'var(--danger-500)' }} aria-hidden>
        <XCircle size={24} />
      </span>
      <span className="empty-state__title">Xatolik yuz berdi</span>
      <span className="empty-state__desc">{message}</span>
      {onRetry ? (
        <button type="button" className="btn btn--secondary btn--md mt-4" onClick={onRetry}>
          <span>Qaytadan urinish</span>
        </button>
      ) : null}
    </div>
  );
}

/* ===== Toast bildirishnomalari ===== */
/* Holat `toast.store.ts` da — u komponent emas, shuning uchun alohida faylda. */

const TOAST_ICON: Record<ToastTone, ReactNode> = {
  success: <CheckCircle2 size={18} />,
  warning: <AlertTriangle size={18} />,
  danger: <XCircle size={18} />,
  info: <Info size={18} />,
};

function ToastView({ item }: { item: ToastItem }) {
  const dismiss = useToastStore((s) => s.dismiss);

  useEffect(() => {
    const timer = setTimeout(() => dismiss(item.id), 4500);
    return () => clearTimeout(timer);
  }, [item.id, dismiss]);

  return (
    <div className={cn('toast', `toast--${item.tone}`)} role="status">
      <span className="toast__icon" aria-hidden>{TOAST_ICON[item.tone]}</span>
      <span className="toast__text">
        <span className="toast__title">{item.title}</span>
        {item.description ? <span className="toast__desc">{item.description}</span> : null}
      </span>
      <button type="button" className="modal__close" onClick={() => dismiss(item.id)} aria-label="Yopish">
        <XCircle size={16} />
      </button>
    </div>
  );
}

/** Ilova ildiziga bir marta joylashtiriladi. */
export function Toaster() {
  const items = useToastStore((s) => s.items);
  if (items.length === 0) return null;
  return (
    <div className="fixed right-5 top-5 z-[60] flex flex-col gap-3" aria-live="polite">
      {items.map((item) => <ToastView key={item.id} item={item} />)}
    </div>
  );
}
