/**
 * Axis and tooltip labels of the dashboard "Sotuv dinamikasi" chart
 * (`GET /reports/sales-chart`). Periods are parsed as calendar dates, not via
 * `new Date(string)`, so the time zone never shifts a day.
 */
import { formatMonth } from '@/shared/lib/format';
import type { SalesChartRange } from '@/shared/types/domain';

const SHORT_MONTHS_UZ = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];

const pad = (n: number) => String(n).padStart(2, '0');

function parseDay(period: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(period);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

const dayMonth = (date: Date) => `${pad(date.getDate())}.${pad(date.getMonth() + 1)}`;
const fullDate = (date: Date) => `${dayMonth(date)}.${date.getFullYear()}`;

/** month: `10.12`; quarter (week start): `7 dek`; year: `Dekabr`. */
export function salesChartTick(range: SalesChartRange, period: string): string {
  if (range === 'year') return formatMonth(period);
  const date = parseDay(period);
  if (!date) return period;
  return range === 'month' ? dayMonth(date) : `${date.getDate()} ${SHORT_MONTHS_UZ[date.getMonth()]}`;
}

/** month: `10.12.2026`; quarter: `30.11.2026 – 06.12.2026`; year: `Dekabr 2026`. */
export function salesChartTooltipLabel(range: SalesChartRange, period: string): string {
  if (range === 'year') return `${formatMonth(period)} ${period.slice(0, 4)}`;
  const date = parseDay(period);
  if (!date) return period;
  if (range === 'month') return fullDate(date);
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 6);
  return `${fullDate(date)} – ${fullDate(end)}`;
}
