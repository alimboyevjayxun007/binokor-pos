import { cn } from '@/shared/lib/cn';

export interface TabItem<T extends string> {
  value: T;
  label: string;
  /** Yorliq yonidagi son — masalan `Yetkazilgan · 148` */
  count?: number;
}

export function Tabs<T extends string>({
  items, value, onChange, className,
}: {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('tabs', className)} role="tablist">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="tab"
          aria-selected={item.value === value}
          className={cn('tab', item.value === value && 'tab--active')}
          onClick={() => onChange(item.value)}
        >
          {item.label}
          {item.count !== undefined ? <span className="muted">{' '}· {item.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
