import { describe, expect, it } from 'vitest';
import { stockCsvColumns } from './stock.csv';
import type { StockRow } from './warehouse.types';

const row = (perWarehouse: { warehouse_id: number; warehouse_name: string; quantity: number }[]): StockRow => ({
  product_id: 1, sku: 'S-1', name: 'Sement', unit: 'qop', min_stock: 5,
  per_warehouse: perWarehouse, total: 0, level: 'YETARLI', value: 1000,
});

describe('stockCsvColumns', () => {
  const rows = [
    row([{ warehouse_id: 41, warehouse_name: 'Sergeli ombori', quantity: 7 }]),
    row([{ warehouse_id: 9, warehouse_name: 'Markaz', quantity: 3 }, { warehouse_id: 41, warehouse_name: 'Sergeli ombori', quantity: 1 }]),
  ];

  it('builds one column per warehouse of the data, not for hard-coded ids 1..3', () => {
    const headers = stockCsvColumns(rows, true).map((c) => c.header);
    expect(headers).toEqual(['SKU', 'Mahsulot', "O'lchov birligi", 'Markaz', 'Sergeli ombori', 'Jami', 'Minimal qoldiq', 'Holat', 'Qiymat']);
  });

  it('reads the quantity of the right warehouse and 0 when absent', () => {
    const columns = stockCsvColumns(rows, true);
    const markaz = columns.find((c) => c.header === 'Markaz')!;
    expect(markaz.value(rows[0]!)).toBe(0);
    expect(markaz.value(rows[1]!)).toBe(3);
  });

  it('drops the value column when money is hidden', () => {
    expect(stockCsvColumns(rows, false).map((c) => c.header)).not.toContain('Qiymat');
  });
});
