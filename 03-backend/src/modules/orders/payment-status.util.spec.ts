import { describe, expect, it } from 'vitest';
import { PaymentStatus } from '../../database/entities/enums.js';
import { computePaymentStatus } from './payment-status.util.js';

describe('computePaymentStatus', () => {
  it('to\'lov umuman kiritilmagan bo\'lsa TOLANMAGAN qaytaradi', () => {
    expect(computePaymentStatus(100_000, 0)).toBe(PaymentStatus.TOLANMAGAN);
  });

  it('to\'lov qisman kiritilgan bo\'lsa QISMAN qaytaradi', () => {
    expect(computePaymentStatus(100_000, 40_000)).toBe(PaymentStatus.QISMAN);
  });

  it('to\'lov summaga teng bo\'lsa TOLANGAN qaytaradi', () => {
    expect(computePaymentStatus(100_000, 100_000)).toBe(PaymentStatus.TOLANGAN);
  });

  it('to\'lov summadan ortiq bo\'lsa ham TOLANGAN qaytaradi', () => {
    expect(computePaymentStatus(100_000, 120_000)).toBe(PaymentStatus.TOLANGAN);
  });

  it('jami summa 0 bo\'lsa va hali to\'lov kiritilmagan bo\'lsa TOLANMAGAN qaytaradi', () => {
    expect(computePaymentStatus(0, 0)).toBe(PaymentStatus.TOLANMAGAN);
  });

  it('kasrli summalarda to\'g\'ri hisoblaydi', () => {
    expect(computePaymentStatus(150_000.5, 75_000.25)).toBe(PaymentStatus.QISMAN);
    expect(computePaymentStatus(150_000.5, 150_000.5)).toBe(PaymentStatus.TOLANGAN);
  });
});
