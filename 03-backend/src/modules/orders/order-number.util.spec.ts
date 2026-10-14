import { describe, expect, it } from 'vitest';
import { generateOrderNumber } from './order-number.util.js';

describe('generateOrderNumber', () => {
  it('shu yilda hali sotuv bo\'lmasa birinchi raqamni qaytaradi', () => {
    expect(generateOrderNumber(2026, null)).toBe('SOT-2026-000001');
  });

  it('oldingi raqamdan keyingisini hisoblaydi', () => {
    expect(generateOrderNumber(2026, 'SOT-2026-000041')).toBe('SOT-2026-000042');
  });

  it('ketma-ket raqamni 6 xonaga nolar bilan to\'ldiradi', () => {
    expect(generateOrderNumber(2026, 'SOT-2026-000006')).toBe('SOT-2026-000007');
    expect(generateOrderNumber(2026, 'SOT-2026-099999')).toBe('SOT-2026-100000');
  });

  it('yil almashganda eng katta raqam eski yilga tegishli bo\'lsa ham 1 dan qaytadan boshlaydi', () => {
    expect(generateOrderNumber(2027, 'SOT-2026-000097')).toBe('SOT-2027-000001');
  });
});
