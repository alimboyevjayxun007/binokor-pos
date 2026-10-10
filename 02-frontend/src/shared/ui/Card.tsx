import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { formatMoney, formatNumber } from '@/shared/lib/format';

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn('card', className)}>{children}</section>;
}

export function CardHeader({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <header className="card__header">
      <h2 className="card__title">{title}</h2>
      {action}
    </header>
  );
}

export function CardBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('card__body', className)}>{children}</div>;
}

export function CardFooter({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('card__footer', className)}>{children}</div>;
}

export type KpiTone = 'brand' | 'success' | 'warning' | 'danger' | 'info';

export interface KpiCardProps {
  icon: ReactNode;
  tone?: KpiTone;
  label: string;
  /** Pul bo'lsa `formatMoney`, son bo'lsa `formatNumber` qo'llanadi */
  value: number;
  kind?: 'money' | 'number';
  /** Qiymatdan keyingi kichik birlik so'zi — masalan `mahsulot` */
  unit?: string;
  /** Foizdagi o'zgarish; musbat — yashil, manfiy — qizil */
  delta?: number;
  /** Foiz emas, mutlaq son sifatida ko'rsatish (masalan `-2`) */
  deltaAsCount?: boolean;
}

/**
 * Boshqaruv panelidagi ko'rsatkich kartasi.
 * Birlik so'zi alohida kichik span'da — aks holda uzun summalar ikki qatorga
 * tushib ketadi (1-bosqichda aniqlangan nuqson).
 */
export function KpiCard({
  icon, tone = 'brand', label, value, kind = 'number', unit, delta, deltaAsCount,
}: KpiCardProps) {
  const text = kind === 'money' ? formatMoney(value) : formatNumber(value);
  const [main, currency] = kind === 'money' ? [text.slice(0, text.lastIndexOf(' ')), "so'm"] : [text, unit];

  return (
    <article className="kpi">
      <span className={cn('kpi__icon', `kpi__icon--${tone}`)} aria-hidden>{icon}</span>
      <span className="kpi__label">{label}</span>
      <span className="kpi__value" style={{ fontSize: '28px' }}>
        {main}
        {currency ? (
          <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-secondary)', marginLeft: 4 }}>
            {currency}
          </span>
        ) : null}
      </span>
      {delta !== undefined ? (
        <span className={cn('kpi__delta', delta >= 0 ? 'kpi__delta--up' : 'kpi__delta--down')}>
          {delta >= 0 ? '↗' : '↘'} {deltaAsCount ? formatNumber(delta) : `${delta > 0 ? '+' : ''}${delta}%`}
        </span>
      ) : null}
    </article>
  );
}

export interface StatBoxProps {
  label: string;
  value: number;
  kind?: 'money' | 'number';
  unit?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
  hint?: string;
}

/** KPI dan soddaroq xulosa qutisi — sahifalar yuqorisidagi qatorlar uchun. */
export function StatBox({ label, value, kind = 'number', unit, tone = 'default', hint }: StatBoxProps) {
  const text = kind === 'money' ? formatMoney(value) : formatNumber(value);
  const [main, suffix] = kind === 'money' ? [text.slice(0, text.lastIndexOf(' ')), "so'm"] : [text, unit];
  const color =
    tone === 'success' ? 'var(--success-500)'
    : tone === 'warning' ? 'var(--warning-500)'
    : tone === 'danger' ? 'var(--danger-500)'
    : 'var(--text-primary)';

  return (
    <div className="card" style={{ padding: 'var(--sp-4) var(--sp-5)' }}>
      <span className="kpi__label">{label}</span>
      <span className="t-h2 mt-1 block" style={{ color, fontVariantNumeric: 'tabular-nums' }}>
        {main}
        {suffix ? (
          <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-secondary)', marginLeft: 4 }}>
            {suffix}
          </span>
        ) : null}
      </span>
      {hint ? <span className="t-caption muted mt-1 block">{hint}</span> : null}
    </div>
  );
}
