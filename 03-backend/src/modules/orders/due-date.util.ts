import { PaymentStatus } from '../../database/entities/enums.js';

/**
 * RET-03 (ACCEPTANCE.md, D-bo'lim) — nasiya to'lov muddatini hisoblaydigan
 * YAGONA qoida.
 *
 * `orders.due_date = created_at + customer.default_payment_days`, FAQAT
 * to'liq to'lanmagan sotuvda (`paymentStatus !== TOLANGAN`). To'liq
 * to'langan sotuvda qarz yo'q — muddat ma'nosiz, shuning uchun `null`.
 *
 * Sof funksiya — `OrdersService.create()` ham, testlar ham xuddi shu
 * natijani oladi (`computePaymentStatus` bilan bir xil naqsh).
 */
export function computeDueDate(
  createdAt: Date,
  defaultPaymentDays: number,
  paymentStatus: PaymentStatus,
): Date | null {
  if (paymentStatus === PaymentStatus.TOLANGAN) return null;
  const due = new Date(createdAt);
  due.setDate(due.getDate() + defaultPaymentDays);
  return due;
}
