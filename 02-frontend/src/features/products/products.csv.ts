/**
 * CSV columns of the products table.
 *
 * SEC-05/SEC-02: the purchase price (cost) is exported only for ADMIN and
 * MENEJER. The backend strips `purchase_price` for other roles as well.
 */
import type { CsvColumn } from '@/shared/lib/csv';
import type { Product } from '@/shared/types/domain';

export function buildProductCsv(includePurchasePrice: boolean): CsvColumn<Product>[] {
  return [
    { header: 'SKU', value: (p) => p.sku },
    { header: 'Mahsulot', value: (p) => p.name },
    { header: 'Kategoriya', value: (p) => p.category?.name },
    { header: 'Yetkazib beruvchi', value: (p) => p.supplier?.name },
    { header: "O'lchov birligi", value: (p) => p.unit?.short_name },
    ...(includePurchasePrice
      ? [{ header: 'Kelish narxi', value: (p: Product) => p.purchase_price } as CsvColumn<Product>]
      : []),
    { header: 'Sotuv narxi', value: (p) => p.sale_price },
    { header: 'Qoldiq', value: (p) => p.total_stock ?? 0 },
    { header: 'Minimal qoldiq', value: (p) => p.min_stock },
    { header: 'Holat', value: (p) => (p.is_active ? 'Faol' : 'Nofaol') },
  ];
}
