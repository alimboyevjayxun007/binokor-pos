import { PaymentStatus } from '../../database/entities/enums.js';

/**
 * To'lov holatini hisoblaydi (brief 5-bo'lim, 5-qoida):
 *   `paid_amount = 0` → `TOLANMAGAN`
 *   `0 < paid_amount < total_amount` → `QISMAN`
 *   `paid_amount >= total_amount` → `TOLANGAN`
 *
 * Sof funksiya — baza yoki boshqa yon ta'sirlarga bog'liq emas, shuning
 * uchun `orders.service.ts` ham, testlar ham xuddi shu natijani oladi.
 */
export function computePaymentStatus(totalAmount: number, paidAmount: number): PaymentStatus {
  if (paidAmount <= 0) return PaymentStatus.TOLANMAGAN;
  if (paidAmount >= totalAmount) return PaymentStatus.TOLANGAN;
  return PaymentStatus.QISMAN;
}
