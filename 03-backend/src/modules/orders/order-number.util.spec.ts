import { describe, expect, it } from 'vitest';
import { formatOrderNumber } from './order-number.util.js';

describe('formatOrderNumber', () => {
  it('birinchi ketma-ket raqamni to\'g\'ri formatlaydi', () => {
    expect(formatOrderNumber(2026, 1)).toBe('SOT-2026-000001');
  });

  it('oldingi raqamdan keyingisini to\'g\'ri formatlaydi', () => {
    expect(formatOrderNumber(2026, 42)).toBe('SOT-2026-000042');
  });

  it('ketma-ket raqamni 6 xonaga nolar bilan to\'ldiradi', () => {
    expect(formatOrderNumber(2026, 7)).toBe('SOT-2026-000007');
    expect(formatOrderNumber(2026, 100000)).toBe('SOT-2026-100000');
  });

  /**
   * DAT-03 — yillik qayta boshlash endi JADVAL darajasida (`order_number_counters`,
   * har yil uchun alohida qator) ta'minlanadi: shu sababli bu funksiya endi
   * "oldingi yil"ni bilishi SHART emas — har bir yilning hisoblagichi
   * boshqasidan MUSTAQIL. 2026-yilda 97-sotuv bo'lgan bo'lsa ham, 2027-yilning
   * birinchi hisoblagich qiymati baribir 1dan boshlanadi.
   */
  it('yil almashganda hisoblagich boshqa yildan mustaqil ravishda 1dan boshlanadi', () => {
    expect(formatOrderNumber(2026, 97)).toBe('SOT-2026-000097');
    expect(formatOrderNumber(2027, 1)).toBe('SOT-2027-000001');
  });

  it('manfiy, nolinchi yoki butun bo\'lmagan ketma-ket raqamda xato tashlaydi', () => {
    expect(() => formatOrderNumber(2026, 0)).toThrow(RangeError);
    expect(() => formatOrderNumber(2026, -1)).toThrow(RangeError);
    expect(() => formatOrderNumber(2026, 1.5)).toThrow(RangeError);
  });
});
