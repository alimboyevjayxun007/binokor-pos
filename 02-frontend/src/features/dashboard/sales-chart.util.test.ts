import { describe, expect, it } from 'vitest';
import { salesChartTick, salesChartTooltipLabel } from './sales-chart.util';

describe('salesChartTick', () => {
  it('month: day and month of a daily point', () => {
    expect(salesChartTick('month', '2026-12-10')).toBe('10.12');
    expect(salesChartTick('month', '2026-01-05')).toBe('05.01');
  });

  it('quarter: short week start', () => {
    expect(salesChartTick('quarter', '2026-12-07')).toBe('7 dek');
    expect(salesChartTick('quarter', '2026-09-14')).toBe('14 sen');
  });

  it('year: Uzbek month name', () => {
    expect(salesChartTick('year', '2026-12')).toBe('Dekabr');
    expect(salesChartTick('year', '2026-03')).toBe('Mart');
  });

  it('returns an unparsable period unchanged', () => {
    expect(salesChartTick('month', 'abc')).toBe('abc');
    expect(salesChartTick('quarter', 'abc')).toBe('abc');
  });
});

describe('salesChartTooltipLabel', () => {
  it('month: full date', () => {
    expect(salesChartTooltipLabel('month', '2026-12-10')).toBe('10.12.2026');
  });

  it('quarter: the whole week, across a month boundary', () => {
    expect(salesChartTooltipLabel('quarter', '2026-11-30')).toBe('30.11.2026 – 06.12.2026');
  });

  it('year: month name and year', () => {
    expect(salesChartTooltipLabel('year', '2026-12')).toBe('Dekabr 2026');
  });
});
