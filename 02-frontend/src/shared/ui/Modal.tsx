import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Pastki qatordagi tugmalar */
  footer?: ReactNode;
  size?: 'md' | 'lg';
  children: ReactNode;
}

/**
 * Modal oyna. Escape bilan yopiladi, ochilganda fokus ichkariga ko'chadi va
 * orqa fon aylanishi to'xtatiladi.
 */
export function Modal({ open, onClose, title, footer, size = 'md', children }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);

  // SA-frontend TUZATISHI (2026-11-25) — ILGARI bitta effekt `[open, onClose]`ga
  // bog'liq edi: `onClose` chaqiruvchi komponentda odatda inline funksiya
  // (`onClose={() => setModalOpen(false)}` yoki shunga o'xshash), demak HAR
  // bir ota-komponent qayta render bo'lganda (masalan forma maydoniga
  // yozilganda, `setForm` orqali) YANGI referensga ega bo'ladi — bu effektni
  // modal OCHIQ turgan paytda ham QAYTA ishga tushirardi va fokusni
  // birinchi maydonga qaytarib yuborardi. Natija: ko'p maydonli formada
  // (masalan "F.I.Sh." dan keyin "Email"ga) ikkinchi harf terilgan ZAHOTI
  // fokus birinchi maydonga sirpanib ketardi, qolgan matn NOTO'G'RI
  // maydonga yozilib qolardi (`SuperadminUsersPage`/`SuperadminStoresPage`
  // yaratish formalarini yozishda ANIQLANDI). Endi FOKUS/overflow effekti
  // FAQAT `open` o'zgarganda (modal ochilganda/yopilganda) ishlaydi, Escape
  // tinglovchisi esa ALOHIDA effektda — uning qayta ro'yxatdan o'tishi
  // ko'rinadigan hech qanday ta'sir qilmaydi (fokusga tegmaydi).
  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Ochilgandan keyin birinchi fokuslanadigan elementga o'tamiz
    const focusable = ref.current?.querySelector<HTMLElement>(
      'input, select, textarea, button:not(.modal__close)',
    );
    focusable?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={ref}
        className={cn('modal', size === 'lg' && 'modal--lg')}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
      >
        <header className="modal__header">
          <h2 className="modal__title">{title}</h2>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Yopish">
            <X size={18} />
          </button>
        </header>
        <div className="modal__body">{children}</div>
        {footer ? <footer className="modal__footer">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}

/** O'chirishni tasdiqlash uchun tayyor modal. */
export function ConfirmModal({
  open, onClose, onConfirm, title, description, confirmLabel = "O'chirish", loading,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <button type="button" className="btn btn--secondary btn--md" onClick={onClose}>
            <span>Bekor qilish</span>
          </button>
          <button type="button" className="btn btn--danger btn--md" onClick={onConfirm} disabled={loading}>
            <span>{confirmLabel}</span>
          </button>
        </>
      }
    >
      <p className="t-body">{description}</p>
    </Modal>
  );
}
