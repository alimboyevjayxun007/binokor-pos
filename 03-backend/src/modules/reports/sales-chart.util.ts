/**
 * Dashboard chart ranges (`GET /reports/sales-chart`, ADR-14). Buckets are
 * calendar periods in Asia/Tashkent — a fixed UTC+5 offset (no daylight
 * saving), the same zone the SQL buckets use (`AT TIME ZONE 'Asia/Tashkent'`).
 */
export const SALES_CHART_RANGES = ['month', 'quarter', 'year'] as const;
export type SalesChartRange = (typeof SALES_CHART_RANGES)[number];

export const CHART_TIME_ZONE = 'Asia/Tashkent';
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (value: number): string => String(value).padStart(2, '0');
/** `date` holds a Tashkent wall-clock time in its UTC fields. */
const dayKey = (date: Date): string => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
const monthKey = (date: Date): string => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
/** Tashkent wall-clock midnight (held in UTC fields) -> the real instant. */
const toInstant = (wallClock: Date): Date => new Date(wallClock.getTime() - TASHKENT_OFFSET_MS);

/** SQL expression giving the bucket label of `o.created_at` (same keys as `chartBuckets`). */
export const CHART_BUCKET_SQL: Readonly<Record<SalesChartRange, string>> = {
  month: `to_char(o.created_at AT TIME ZONE '${CHART_TIME_ZONE}', 'YYYY-MM-DD')`,
  quarter: `to_char(date_trunc('week', o.created_at AT TIME ZONE '${CHART_TIME_ZONE}'), 'YYYY-MM-DD')`,
  year: `to_char(o.created_at AT TIME ZONE '${CHART_TIME_ZONE}', 'YYYY-MM')`,
};

/**
 * The period labels (oldest first) and the instant the first one starts.
 * month: last 30 days (`YYYY-MM-DD`); quarter: last 13 ISO weeks, labelled by
 * their Monday (`YYYY-MM-DD`); year: last 12 months (`YYYY-MM`). Each range
 * ends with the current period.
 */
export function chartBuckets(range: SalesChartRange, now: Date): { periods: string[]; start: Date } {
  const local = new Date(now.getTime() + TASHKENT_OFFSET_MS);
  const today = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));

  if (range === 'year') {
    const periods: string[] = [];
    for (let i = 11; i >= 0; i--) {
      periods.push(monthKey(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1))));
    }
    return { periods, start: toInstant(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1))) };
  }

  const step = range === 'quarter' ? 7 : 1;
  const count = range === 'quarter' ? 13 : 30;
  // ISO week: Monday = 0 ... Sunday = 6.
  const last = range === 'quarter'
    ? new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * DAY_MS)
    : today;
  const periods: string[] = [];
  for (let i = count - 1; i >= 0; i--) periods.push(dayKey(new Date(last.getTime() - i * step * DAY_MS)));
  return { periods, start: toInstant(new Date(last.getTime() - (count - 1) * step * DAY_MS)) };
}

/** Zero-filled points in period order; rows outside the periods are dropped. */
export function fillChartPoints(
  periods: readonly string[],
  rows: readonly { period: string; amount: string | number | null }[],
): { period: string; amount: number }[] {
  const byPeriod = new Map(rows.map((row) => [row.period, Number(row.amount ?? 0)]));
  return periods.map((period) => ({ period, amount: byPeriod.get(period) ?? 0 }));
}
