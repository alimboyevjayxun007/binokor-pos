import { describe, expect, it } from 'vitest';
import { productConflict } from './product-conflict';

describe('productConflict', () => {
  it('routes the tariff limit away from the SKU field', () => {
    expect(productConflict('TARIFF_LIMIT_REACHED', "Mahsulotlar limiti (50) to'ldi")).toBe('tariff');
  });
  it('routes a duplicate barcode to the barcode field', () => {
    expect(productConflict(undefined, 'Bu shtrix-kod allaqachon mavjud: 123')).toBe('barcode');
  });
  it('keeps an SKU clash on the SKU field', () => {
    expect(productConflict(undefined, 'Bu SKU allaqachon mavjud: A-1')).toBe('sku');
  });
});
