import { describe, expect, it } from 'vitest';
import { computeLineVat, resolvePriceIncludesVat } from './vat.util.js';

describe('computeLineVat — POS-04 (QQS hisobi)', () => {
  it('"ichidan" (price_includes_vat=true, standart): total_price o\'zgarmaydi, vat_amount narx ICHIDAN ajratiladi', () => {
    // 12% QQS bilan 112 000 = 100 000 (QQSsiz) + 12 000 (QQS)
    const result = computeLineVat(112_000, 12, true);
    expect(result.totalPrice).toBe(112_000);
    expect(result.vatAmount).toBe(12_000);
  });

  it('"ustidan" (price_includes_vat=false): QQS narxga QO\'SHILADI, total_price oshadi', () => {
    const result = computeLineVat(100_000, 12, false);
    expect(result.totalPrice).toBe(112_000);
    expect(result.vatAmount).toBe(12_000);
  });

  it('vatPercent=0 ("ozod" tovar) — ikkala rejimda ham vat_amount=0, total_price o\'zgarmaydi', () => {
    expect(computeLineVat(50_000, 0, true)).toEqual({ totalPrice: 50_000, vatAmount: 0 });
    expect(computeLineVat(50_000, 0, false)).toEqual({ totalPrice: 50_000, vatAmount: 0 });
  });

  it("yaxlitlash — 2 kasr xonaga, IEEE-754 suzuvchi nuqta xatosiz", () => {
    // 10/1.12 = 8.928571... -> QQSsiz qism 892.86 (yaxlitlangan), vat ~107.14 (yaxlitlangan)
    const result = computeLineVat(1000, 12, true);
    expect(result.totalPrice).toBe(1000);
    expect(Number.isInteger(result.vatAmount * 100)).toBe(true);
    expect(result.vatAmount).toBeCloseTo(107.14, 2);
  });

  it('soddalashtirilgan 6% rejim ham ishlaydi (stavka qattiq kodlanmagan — funksiya parametr orqali keladi)', () => {
    const result = computeLineVat(106_000, 6, true);
    expect(result.totalPrice).toBe(106_000);
    expect(result.vatAmount).toBe(6_000);
  });
});

describe('resolvePriceIncludesVat — DE-FIX band 2 (ULGURJI mijoz QQS rejimi)', () => {
  it('ULGURJI mijoz — har doim false ("ustidan"), mahsulot sozlamasi true bo\'lsa ham', () => {
    expect(resolvePriceIncludesVat('ULGURJI' as never, true)).toBe(false);
    expect(resolvePriceIncludesVat('ULGURJI' as never, false)).toBe(false);
  });

  it("CHAKANA/USTA — mahsulot sozlamasi O'ZGARISHSIZ qo'llaniladi (regress yo'q)", () => {
    expect(resolvePriceIncludesVat('CHAKANA' as never, true)).toBe(true);
    expect(resolvePriceIncludesVat('CHAKANA' as never, false)).toBe(false);
    expect(resolvePriceIncludesVat('USTA' as never, true)).toBe(true);
    expect(resolvePriceIncludesVat('USTA' as never, false)).toBe(false);
  });
});
