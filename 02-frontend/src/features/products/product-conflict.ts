/** Which part of the product form a 409 answer belongs to. */
export type ProductConflict = 'tariff' | 'barcode' | 'sku';

/** A 409 is not always an SKU clash: the tariff limit and a duplicate barcode arrive the same way. */
export function productConflict(code: string | undefined, message: string): ProductConflict {
  if (code === 'TARIFF_LIMIT_REACHED') return 'tariff';
  if (/shtrix-kod/i.test(message)) return 'barcode';
  return 'sku';
}
