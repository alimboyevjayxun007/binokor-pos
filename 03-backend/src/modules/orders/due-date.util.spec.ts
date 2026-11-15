import { describe, expect, it } from 'vitest';
import { PaymentStatus } from '../../database/entities/enums.js';
import { computeDueDate } from './due-date.util.js';

describe('computeDueDate — RET-03', () => {
  it("to'liq to'langan sotuvda null qaytaradi (qarz yo'q — muddat ma'nosiz)", () => {
    const createdAt = new Date('2026-01-10T10:00:00.000Z');
    expect(computeDueDate(createdAt, 15, PaymentStatus.TOLANGAN)).toBeNull();
  });

  it("to'lanmagan sotuvda created_at + default_payment_days qaytaradi", () => {
    const createdAt = new Date('2026-01-10T10:00:00.000Z');
    const due = computeDueDate(createdAt, 15, PaymentStatus.TOLANMAGAN);
    expect(due).not.toBeNull();
    expect(due?.toISOString().slice(0, 10)).toBe('2026-01-25');
  });

  it("qisman to'langan sotuvda ham muddat hisoblanadi", () => {
    const createdAt = new Date('2026-02-01T08:00:00.000Z');
    const due = computeDueDate(createdAt, 30, PaymentStatus.QISMAN);
    expect(due?.toISOString().slice(0, 10)).toBe('2026-03-03');
  });

  it('oy chegarasini to\'g\'ri kesib o\'tadi', () => {
    const createdAt = new Date('2026-01-25T00:00:00.000Z');
    const due = computeDueDate(createdAt, 10, PaymentStatus.TOLANMAGAN);
    expect(due?.toISOString().slice(0, 10)).toBe('2026-02-04');
  });
});
