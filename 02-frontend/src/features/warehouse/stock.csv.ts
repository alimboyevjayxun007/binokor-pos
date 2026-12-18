import type { CsvColumn } from '@/shared/lib/csv';
import type { StockRow } from './warehouse.types';

/** Ombor qoldiqlari jadvalining CSV ustunlari. */
const STOCK_CSV: CsvColumn<StockRow>[] = [
  { header: 'SKU', value: (r) => r.sku },
  { header: 'Mahsulot', value: (r) => r.name },
  { header: "O'lchov birligi", value: (r) => r.unit },
  { header: 'Jami', value: (r) => r.total },
  { header: 'Minimal qoldiq', value: (r) => r.min_stock },
  { header: 'Holat', value: (r) => r.level },
  { header: 'Qiymat', value: (r) => r.value },
];

/** One column per warehouse that appears in the rows (ids and names come from the store's data). */
export function stockCsvColumns(rows: StockRow[], withValue: boolean): CsvColumn<StockRow>[] {
  const warehouses = new Map<number, string>();
  for (const row of rows) for (const w of row.per_warehouse) warehouses.set(w.warehouse_id, w.warehouse_name);
  const perWarehouse: CsvColumn<StockRow>[] = [...warehouses.entries()]
    .sort(([a], [b]) => a - b)
    .map(([id, name]) => ({
      header: name,
      value: (r: StockRow) => r.per_warehouse.find((w) => w.warehouse_id === id)?.quantity ?? 0,
    }));
  const [sku, product, unit, ...rest] = STOCK_CSV;
  return [sku!, product!, unit!, ...perWarehouse, ...rest].filter((c) => withValue || c.header !== 'Qiymat');
}

