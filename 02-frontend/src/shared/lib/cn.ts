import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Shartli klass nomlarini birlashtiradi va to'qnashgan Tailwind utility'larini
 * oxirgisi foydasiga hal qiladi. `shell.css` klasslariga tegmaydi.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
