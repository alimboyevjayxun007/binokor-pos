import { UserRole } from '../database/entities/enums.js';

/**
 * SEC-02 (ACCEPTANCE.md, B-bo'lim) — tannarx (`purchase_price`) va undan
 * hisoblangan `value`/qiymat maydonlarini kim ko'ra olishi haqidagi
 * YAGONA qoida.
 *
 * `products` (mapToListItem) va `stock` (StockRow/StockSummary) ikkisi ham
 * shu funksiyadan foydalanadi — ilgari qoida ikki joyda alohida yozilib,
 * biri tuzatilsa ikkinchisi unutilib qolishi mumkin edi.
 */
export function canSeePurchasePrice(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.MENEJER;
}
