import axios from 'axios';
import { apiErrorMessage } from '@/shared/lib/api';
import type { StoreSubscription } from '@/shared/types/subscription';

/** The banner starts this many days before the period ends. */
export const BANNER_DAYS = 7;

export type BannerKind = 'restricted' | 'ending' | null;

/** What the global banner should say, from the subscription alone. */
export function bannerKind(sub: Pick<StoreSubscription, 'access_restricted' | 'days_left'> | undefined): BannerKind {
  if (!sub) return null;
  if (sub.access_restricted) return 'restricted';
  if (sub.days_left !== null && sub.days_left <= BANNER_DAYS) return 'ending';
  return null;
}

export function daysLeftText(days: number | null): string {
  if (days === null) return '—';
  if (days === 0) return 'Bugun tugaydi';
  return `${days} kun`;
}

/** `null` means unlimited. */
export function limitText(limit: number | null): string {
  return limit === null ? 'Cheksiz' : String(limit);
}

/** Digits only, at most 16. */
export function cleanCardNumber(value: string): string {
  return value.replace(/\D/g, '').slice(0, 16);
}

/** `12/29` or `1229` -> `1229`; the backend wants MMYY. */
export function cleanExpire(value: string): string {
  return value.replace(/\D/g, '').slice(0, 4);
}

export function isValidExpire(mmyy: string): boolean {
  if (!/^\d{4}$/.test(mmyy)) return false;
  const month = Number(mmyy.slice(0, 2));
  return month >= 1 && month <= 12;
}

/** Turns a payment failure into text the cashier can act on. */
export function paymentErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 503) return "To'lov tizimi hozircha sozlanmagan. Administratorga murojaat qiling.";
    if (status === 502) return "To'lov tizimi javob bermadi. Birozdan keyin qayta urinib ko'ring.";
  }
  return apiErrorMessage(error);
}
