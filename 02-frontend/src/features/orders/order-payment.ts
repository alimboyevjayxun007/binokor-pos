import type { PaymentMethod } from '@/shared/types/domain';

/**
 * The initial payment of a new sale. The backend rejects a zero payment, so a sale that goes
 * fully on credit (or is discounted to nothing) must not send one at all.
 */
export function initialPayment(
  paidAmount: number,
  total: number,
  method: PaymentMethod,
): { payment: { amount: number; method: PaymentMethod } } | Record<string, never> {
  const amount = Math.min(paidAmount, total);
  return amount > 0 ? { payment: { amount, method } } : {};
}
