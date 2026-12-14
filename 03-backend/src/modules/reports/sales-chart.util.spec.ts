/** Dashboard chart ranges (ADR-14): bucket periods in Asia/Tashkent. */
import { describe, expect, it } from 'vitest';
import { chartBuckets, fillChartPoints } from './sales-chart.util.js';

// 2026-12-10 (Thursday) 21:30 UTC = 2026-12-11 02:30 in Tashkent (UTC+5).
const LATE_EVENING_UTC = new Date('2026-12-10T21:30:00.000Z');
// 2026-12-10 10:00 UTC = 15:00 the same day in Tashkent.
const MIDDAY_UTC = new Date('2026-12-10T10:00:00.000Z');

describe('chartBuckets', () => {
  it('month: last 30 Tashkent days ending today', () => {
    const { periods, start } = chartBuckets('month', MIDDAY_UTC);
    expect(periods).toHaveLength(30);
    expect(periods.at(-1)).toBe('2026-12-10');
    expect(periods[0]).toBe('2026-11-11');
    // Tashkent midnight of the first day.
    expect(start.toISOString()).toBe('2026-11-10T19:00:00.000Z');
  });

  it('month: uses the Tashkent date, not the UTC one', () => {
    expect(chartBuckets('month', LATE_EVENING_UTC).periods.at(-1)).toBe('2026-12-11');
  });

  it('quarter: 13 ISO weeks, each labelled by its Monday', () => {
    const { periods, start } = chartBuckets('quarter', MIDDAY_UTC);
    expect(periods).toHaveLength(13);
    expect(periods.at(-1)).toBe('2026-12-07');
    expect(periods[0]).toBe('2026-09-14');
    expect(start.toISOString()).toBe('2026-09-13T19:00:00.000Z');
    for (const period of periods) expect(new Date(`${period}T00:00:00Z`).getUTCDay()).toBe(1);
  });

  it('quarter: a Sunday belongs to the week of the previous Monday', () => {
    const sunday = new Date('2026-12-13T12:00:00.000Z');
    expect(chartBuckets('quarter', sunday).periods.at(-1)).toBe('2026-12-07');
  });

  it('year: last 12 months ending this month, across the year boundary', () => {
    const { periods, start } = chartBuckets('year', MIDDAY_UTC);
    expect(periods).toHaveLength(12);
    expect(periods[0]).toBe('2026-01');
    expect(periods.at(-1)).toBe('2026-12');
    expect(start.toISOString()).toBe('2025-12-31T19:00:00.000Z');

    const march = chartBuckets('year', new Date('2027-03-05T10:00:00.000Z')).periods;
    expect(march[0]).toBe('2026-04');
    expect(march.at(-1)).toBe('2027-03');
  });
});

describe('fillChartPoints', () => {
  it('zero-fills missing periods, keeps order and drops rows outside the range', () => {
    const points = fillChartPoints(['2026-10', '2026-11', '2026-12'], [
      { period: '2026-12', amount: '1500.50' },
      { period: '2026-10', amount: '200' },
      { period: '2026-09', amount: '999' },
    ]);
    expect(points).toEqual([
      { period: '2026-10', amount: 200 },
      { period: '2026-11', amount: 0 },
      { period: '2026-12', amount: 1500.5 },
    ]);
  });
});
