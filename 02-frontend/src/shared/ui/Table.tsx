import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { formatNumber } from '@/shared/lib/format';

export function TableToolbar({ children, filters }: { children?: ReactNode; filters?: ReactNode }) {
  return (
    <div className="table-toolbar">
      {children}
      {filters ? <div className="table-toolbar__filters">{filters}</div> : null}
    </div>
  );
}

export function TableWrap({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('table-wrap', className)}>{children}</div>;
}

/**
 * Jadval HAR DOIM gorizontal skroll konteyneri ichida render qilinadi.
 *
 * NUQSON: ilgari skroll faqat `@media (max-width: 768px)` da `.table-wrap`ga
 * berilardi, kengroq ekranlarda esa `.table-wrap { overflow: hidden }` ishlardi.
 * Natijada 1024px li noutbukda mahsulotlar jadvali (~1060px) konteynerdan
 * chiqib, "Amallar" ustuni (Tahrirlash/O'chirish) KESILIB qolardi va skroll
 * bo'lmagani uchun unga umuman yetib bo'lmasdi.
 *
 * Skroll `.table-wrap`ga emas, aynan jadvalni o'rab turgan konteynerga
 * beriladi — shunda filtr paneli va sahifalash tugmalari o'z joyida qoladi,
 * faqat jadval aylanadi.
 */
export function Table({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className="table-scroll">
      <table className={cn('table', className)}>{children}</table>
    </div>
  );
}

/** Raqamli katak — `tabular-nums` bilan o'ngga tekislanadi. */
export function Num({
  value, fractionDigits = 0, suffix, tone, children,
}: {
  value?: number;
  fractionDigits?: number;
  suffix?: string;
  tone?: 'danger' | 'warning' | 'success';
  children?: ReactNode;
}) {
  const color =
    tone === 'danger' ? 'var(--danger-500)'
    : tone === 'warning' ? 'var(--warning-600)'
    : tone === 'success' ? 'var(--success-500)'
    : undefined;
  return (
    <span style={{ fontVariantNumeric: 'tabular-nums', color, fontWeight: tone ? 600 : undefined }}>
      {children ?? (value === undefined ? '—' : formatNumber(value, fractionDigits))}
      {suffix ? <span className="muted">{' '}{suffix}</span> : null}
    </span>
  );
}

/** Jadvalning asosiy ustuni: qalin sarlavha + ostida kulrang izoh. */
export function CellMain({ title, subtitle, media }: { title: ReactNode; subtitle?: ReactNode; media?: ReactNode }) {
  return (
    <div className="table__cell-main">
      {media}
      <div className="col" style={{ minWidth: 0 }}>
        <span className="t-body-strong truncate">{title}</span>
        {subtitle ? <span className="t-caption muted truncate">{subtitle}</span> : null}
      </div>
    </div>
  );
}

export function RowActions({ children }: { children: ReactNode }) {
  return <div className="table__actions">{children}</div>;
}

export interface PaginationProps {
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  onChange: (page: number) => void;
  /** Ro'yxatdagi element nomi — `184 tadan 1–10 ko'rsatilmoqda` */
  itemLabel?: string;
}

export function Pagination({ page, totalPages, total, limit, onChange, itemLabel = 'ta' }: PaginationProps) {
  if (total === 0) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);

  return (
    <nav className="pagination" aria-label="Sahifalar">
      <span className="pagination__info">
        {formatNumber(total)} {itemLabel}dan {formatNumber(from)}–{formatNumber(to)} ko'rsatilmoqda
      </span>
      <div className="pagination__pages">
        <button
          type="button" className="page-btn" disabled={page <= 1}
          onClick={() => onChange(page - 1)} aria-label="Oldingi sahifa"
        >
          <ChevronLeft size={16} />
        </button>
        {pageNumbers(page, totalPages).map((p, i) =>
          p === '…' ? (
            <span key={`gap-${i}`} className="page-btn" aria-hidden>…</span>
          ) : (
            <button
              key={p} type="button"
              className={cn('page-btn', p === page && 'page-btn--active')}
              onClick={() => onChange(p)}
              aria-current={p === page ? 'page' : undefined}
            >
              {p}
            </button>
          ),
        )}
        <button
          type="button" className="page-btn" disabled={page >= totalPages}
          onClick={() => onChange(page + 1)} aria-label="Keyingi sahifa"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </nav>
  );
}

/** `1 2 3 4 … 19` ko'rinishidagi sahifa raqamlari ro'yxatini hisoblaydi. */
function pageNumbers(current: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, '…', total];
  if (current >= total - 3) return [1, '…', total - 4, total - 3, total - 2, total - 1, total];
  return [1, '…', current - 1, current, current + 1, '…', total];
}

export function EmptyState({
  title = "Ma'lumot topilmadi",
  description = "Filtr shartlarini o'zgartirib ko'ring yoki yangi yozuv qo'shing.",
  icon,
  action,
}: {
  title?: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon" aria-hidden>{icon ?? <Inbox size={24} />}</span>
      <span className="empty-state__title">{title}</span>
      <span className="empty-state__desc">{description}</span>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** Jadval yuklanayotganda ko'rsatiladigan skelet qatorlar. */
export function TableSkeleton({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <tbody>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r}>
          {Array.from({ length: cols }, (_, c) => (
            <td key={c}>
              <span className="skeleton" style={{ height: 14, width: c === 0 ? '70%' : '45%', display: 'block' }} />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}
