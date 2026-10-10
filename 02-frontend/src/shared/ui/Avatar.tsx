import { cn } from '@/shared/lib/cn';
import { initials } from '@/shared/lib/format';

export interface AvatarProps {
  name: string;
  size?: 'sm' | 'md';
  /** Yuridik shaxslar uchun boshqa rang — ro'yxatlarda turini ajratib turadi */
  tone?: 'brand' | 'accent';
  className?: string;
}

/** Ism bosh harflaridan doira avatar yasaydi. */
export function Avatar({ name, size = 'md', tone = 'brand', className }: AvatarProps) {
  return (
    <span
      className={cn('avatar', size === 'sm' && 'avatar--sm', className)}
      style={
        tone === 'accent'
          ? { background: 'var(--accent-100)', color: 'var(--accent-700)' }
          : undefined
      }
      title={name}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}
