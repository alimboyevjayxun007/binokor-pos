import { useQuery } from '@tanstack/react-query';
import { getItem } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';

export type AbcDimension = 'product' | 'category' | 'customer';
export type AbcMetric = 'revenue' | 'profit' | 'quantity';
export type AbcClass = 'A' | 'B' | 'C';

export interface AbcParams {
  dimension: AbcDimension;
  metric: AbcMetric;
  from: string;
  to: string;
  aShare: number;
  bShare: number;
  warehouseId?: string;
}

export interface AbcItem {
  key: string;
  id: number | null;
  name: string;
  value: number;
  share_pct: number;
  cumulative_pct: number;
  class: AbcClass;
}

export interface AbcClassSummary {
  count: number;
  value: number;
  share_pct: number;
}

/** `GET /reports/abc` response (ADR-17). */
export interface AbcReport {
  dimension: AbcDimension;
  metric: AbcMetric;
  from: string;
  to: string;
  a_share: number;
  b_share: number;
  total: number;
  items: AbcItem[];
  summary: Record<AbcClass, AbcClassSummary>;
}

function toQuery(p: AbcParams): Record<string, unknown> {
  const q: Record<string, unknown> = {
    dimension: p.dimension, metric: p.metric, from: p.from, to: p.to, aShare: p.aShare, bShare: p.bShare,
  };
  if (p.warehouseId) q.warehouseId = p.warehouseId;
  return q;
}

/** One cache entry per filter set; the previous report stays visible while the next loads. */
export function useAbcReport(params: AbcParams, enabled = true) {
  const query = toQuery(params);
  return useQuery({
    queryKey: qk.reports.abc(query),
    queryFn: () => getItem<AbcReport>('/reports/abc', query),
    enabled,
    placeholderData: (previous) => previous,
  });
}
