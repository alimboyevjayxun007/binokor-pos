import { describe, expect, it } from 'vitest';
import { PriceType } from '../database/entities/enums.js';
import { resolveTierPrice } from './price-tier.util.js';

describe('resolveTierPrice — RET-02', () => {
  it("mijoz toifasiga mos narx bo'lsa shuni qaytaradi", () => {
    const price = resolveTierPrice(PriceType.ULGURJI, 50_000, { ULGURJI: 42_000, USTA: 46_000 });
    expect(price).toBe(42_000);
  });

  it("toifaga mos narx bo'lmasa sale_price fallback qiladi (xato bermaydi)", () => {
    const price = resolveTierPrice(PriceType.ULGURJI, 50_000, { CHAKANA: 50_000 });
    expect(price).toBe(50_000);
  });

  it('narxlar xaritasi butunlay bo\'sh bo\'lsa ham fallback ishlaydi', () => {
    expect(resolveTierPrice(PriceType.CHAKANA, 55_000, {})).toBe(55_000);
  });

  it('0 qiymatli narx fallbackka almashtirilmaydi (0 — haqiqiy narx, undefined emas)', () => {
    expect(resolveTierPrice(PriceType.USTA, 50_000, { USTA: 0 })).toBe(0);
  });
});
