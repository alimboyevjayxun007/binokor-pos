import { useQuery } from '@tanstack/react-query';
import { getItem } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import type { SalesChartRange, SalesChartReport } from '@/shared/types/domain';

/**
 * `GET /reports/sales-chart?range=` — one cache entry per range. The previous
 * range stays on screen while the next one loads, so the chart does not flash.
 */
export function useSalesChart(range: SalesChartRange, enabled: boolean) {
  return useQuery({
    queryKey: qk.reports.salesChart(range),
    queryFn: () => getItem<SalesChartReport>('/reports/sales-chart', { range }),
    enabled,
    placeholderData: (previous) => previous,
  });
}
