import { describe, expect, it } from 'vitest';
import { initialPayment } from './order-payment';

describe('initialPayment', () => {
  it('sends no payment for a sale fully on credit (the backend rejects 0)', () => {
    expect(initialPayment(0, 100_000, 'NAQD')).toEqual({});
  });
  it('sends no payment when the total is discounted down to 0', () => {
    expect(initialPayment(50_000, 0, 'NAQD')).toEqual({});
  });
  it('caps the payment at the total', () => {
    expect(initialPayment(150_000, 100_000, 'PLASTIK')).toEqual({ payment: { amount: 100_000, method: 'PLASTIK' } });
  });
  it('sends a partial payment as is', () => {
    expect(initialPayment(40_000, 100_000, 'NAQD')).toEqual({ payment: { amount: 40_000, method: 'NAQD' } });
  });
});
