import { describe, expect, it } from 'vitest';
import { classifyAbc, isValidAbcThresholds, type AbcInput } from './abc-math.util.js';

const mk = (name: string, value: number, id = 1): AbcInput => ({ key: String(id), id, name, value });
const classes = (inputs: AbcInput[], a?: number, b?: number) => classifyAbc(inputs, a, b).items.map((i) => i.class);

describe('classifyAbc', () => {
  it('empty input -> zero total and empty summary', () => {
    const r = classifyAbc([]);
    expect(r.total).toBe(0);
    expect(r.items).toEqual([]);
    expect(r.summary.A).toEqual({ count: 0, value: 0, share_pct: 0 });
  });

  it('a single item is A with 100% share', () => {
    const r = classifyAbc([mk('x', 50)]);
    expect(r.items[0]).toMatchObject({ class: 'A', share_pct: 100, cumulative_pct: 100 });
  });

  it('the item that first crosses the threshold is still A', () => {
    // 50 / 40 / 10: previous cumulative 0, 50, 90 -> A, A, B
    expect(classes([mk('a', 50, 1), mk('b', 40, 2), mk('c', 10, 3)])).toEqual(['A', 'A', 'B']);
  });

  it('exact threshold: previous cumulative == aShare is B, == bShare is C', () => {
    const r = classifyAbc([mk('a', 80, 1), mk('b', 15, 2), mk('c', 5, 3)]);
    expect(r.items.map((i) => i.class)).toEqual(['A', 'B', 'C']);
  });

  it('sorts by value desc, ties by name', () => {
    const r = classifyAbc([mk('b', 10, 1), mk('a', 10, 2), mk('z', 30, 3)]);
    expect(r.items.map((i) => i.name)).toEqual(['z', 'a', 'b']);
  });

  it('zero and negative values are C and excluded from the total', () => {
    const r = classifyAbc([mk('a', 100, 1), mk('z', 0, 2), mk('n', -5, 3)]);
    expect(r.total).toBe(100);
    expect(r.items.map((i) => i.class)).toEqual(['A', 'C', 'C']);
    expect(r.items[1]!.share_pct).toBe(0);
  });

  it('all zeros -> everything C, no division by zero', () => {
    const r = classifyAbc([mk('a', 0, 1), mk('b', 0, 2)]);
    expect(r.total).toBe(0);
    expect(r.items.every((i) => i.class === 'C' && i.share_pct === 0 && i.cumulative_pct === 0)).toBe(true);
    expect(r.summary.C.count).toBe(2);
  });

  it('custom thresholds and summary add up', () => {
    const r = classifyAbc([mk('a', 60, 1), mk('b', 30, 2), mk('c', 10, 3)], 50, 90);
    expect(r.items.map((i) => i.class)).toEqual(['A', 'B', 'C']);
    expect(r.summary.A).toEqual({ count: 1, value: 60, share_pct: 60 });
    expect(r.summary.A.count + r.summary.B.count + r.summary.C.count).toBe(3);
    expect(r.summary.A.share_pct + r.summary.B.share_pct + r.summary.C.share_pct).toBe(100);
  });

  it('bShare = 100 leaves no C among positive items', () => {
    expect(classes([mk('a', 70, 1), mk('b', 20, 2), mk('c', 10, 3)], 50, 100)).toEqual(['A', 'B', 'B']);
  });

  it('rejects invalid thresholds', () => {
    expect(() => classifyAbc([mk('a', 1)], 95, 80)).toThrow(RangeError);
    expect(isValidAbcThresholds(0, 50)).toBe(false);
    expect(isValidAbcThresholds(80, 100)).toBe(true);
    expect(isValidAbcThresholds(80, 101)).toBe(false);
    expect(isValidAbcThresholds(80, 80)).toBe(false);
  });
});

describe('isRealIsoDate (H2)', () => {
  it('accepts only real YYYY-MM-DD days', async () => {
    const { isRealIsoDate } = await import('./dto/abc-query.dto.js');
    expect(isRealIsoDate('2026-02-28')).toBe(true);
    expect(isRealIsoDate('2028-02-29')).toBe(true);
    for (const bad of ['2026-02-29', '2026-02-30', '2026-13-01', '2026-1-1', '2026-01-01T00:00:00Z', '', undefined, 20260101]) {
      expect(isRealIsoDate(bad), String(bad)).toBe(false);
    }
  });
});
