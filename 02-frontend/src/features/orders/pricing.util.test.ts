import { describe, expect, it } from 'vitest';
import type { Product } from '@/shared/types/domain';
import { defaultUnitId, getProductUnits, resolveBasePrice, resolveUnitPrice } from './pricing.util';

function buildProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 1,
    sku: 'SKU-1',
    name: 'Sement',
    category_id: 1,
    unit_id: 6,
    supplier_id: null,
    purchase_price: 400_000,
    sale_price: 500_000,
    min_stock: 0,
    description: null,
    image_url: null,
    is_active: true,
    created_at: '',
    updated_at: '',
    ...overrides,
  };
}

describe('getProductUnits — RET-01', () => {
  it("backend units bermasa bitta birlik qaytaradi (regress yo'q)", () => {
    const product = buildProduct({ unit: { id: 6, name: 'tonna', short_name: 't' } });
    const units = getProductUnits(product);
    expect(units).toEqual([{ id: 6, name: 'tonna', short_name: 't', factor_to_base: 1 }]);
  });

  it("backend units bersa (bazaviy + qop) shuni qaytaradi", () => {
    const product = buildProduct({
      base_unit_id: 6,
      units: [
        { id: 6, name: 'tonna', short_name: 't', factor_to_base: 1 },
        { id: 5, name: 'qop', short_name: 'qop', factor_to_base: 0.05 },
      ],
    });
    expect(getProductUnits(product)).toHaveLength(2);
    expect(defaultUnitId(product)).toBe(6);
  });
});

describe('resolveBasePrice — RET-02', () => {
  it("mijoz toifasiga mos narx bo'lsa shuni qaytaradi", () => {
    const product = buildProduct({ prices: { ULGURJI: 440_000, USTA: 470_000 } });
    expect(resolveBasePrice(product, 'ULGURJI')).toBe(440_000);
  });

  it("toifaga mos narx yo'q bo'lsa sale_price fallback qiladi", () => {
    const product = buildProduct({ prices: { CHAKANA: 500_000 } });
    expect(resolveBasePrice(product, 'ULGURJI')).toBe(500_000);
  });

  it('priceType berilmasa (mijoz tanlanmagan) sale_price qaytaradi', () => {
    const product = buildProduct();
    expect(resolveBasePrice(product, undefined)).toBe(500_000);
  });
});

describe('resolveUnitPrice — RET-01 + RET-02 birgalikda', () => {
  it("qop narxi = tonna narxi (toifaga mos) × factor_to_base", () => {
    const product = buildProduct({
      base_unit_id: 6,
      prices: { ULGURJI: 440_000 },
      units: [
        { id: 6, name: 'tonna', short_name: 't', factor_to_base: 1 },
        { id: 5, name: 'qop', short_name: 'qop', factor_to_base: 0.05 },
      ],
    });
    expect(resolveUnitPrice(product, 'ULGURJI', 6)).toBe(440_000);
    expect(resolveUnitPrice(product, 'ULGURJI', 5)).toBe(22_000);
  });

  it("konvertatsiyasi yo'q mahsulotda bazaviy narx o'zgarmaydi", () => {
    const product = buildProduct({ unit_id: 1, sale_price: 1_200 });
    expect(resolveUnitPrice(product, undefined, 1)).toBe(1_200);
  });
});
