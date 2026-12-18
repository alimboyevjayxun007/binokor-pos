import type { CsvColumn } from '@/shared/lib/csv';
import type { AbcItem, AbcMetric } from './abc.api';

export const METRIC_LABEL: Record<AbcMetric, string> = {
  revenue: 'Tushum',
  profit: 'Foyda',
  quantity: 'Miqdor',
};

export const DIMENSION_LABEL = {
  product: 'Mahsulot',
  category: 'Kategoriya',
  customer: 'Mijoz',
} as const;

/** Money is whole so'm; quantities keep up to 3 decimals. */
export function csvValue(metric: AbcMetric, value: number): number {
  return metric === 'quantity' ? Math.round(value * 1000) / 1000 : Math.round(value);
}

export function abcCsvColumns(dimension: keyof typeof DIMENSION_LABEL, metric: AbcMetric): CsvColumn<AbcItem & { rank: number }>[] {
  return [
    { header: '№', value: (r) => r.rank },
    { header: DIMENSION_LABEL[dimension], value: (r) => r.name },
    { header: METRIC_LABEL[metric], value: (r) => csvValue(metric, r.value) },
    { header: 'Ulush, %', value: (r) => r.share_pct },
    { header: "Kumulyativ ulush, %", value: (r) => r.cumulative_pct },
    { header: 'Sinf', value: (r) => r.class },
  ];
}

/** `0 < a < b <= 100`, as the backend validates it. */
export function validShares(a: number, b: number): boolean {
  return Number.isFinite(a) && Number.isFinite(b) && a > 0 && a < b && b <= 100;
}
