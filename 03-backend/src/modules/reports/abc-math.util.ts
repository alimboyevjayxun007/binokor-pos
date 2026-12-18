/**
 * ADR-17 — pure ABC (Pareto) classification, no database access.
 *
 * Items are ordered by value DESC (ties: name, then key). An item is `A` when
 * the cumulative share BEFORE it is below `aShare` (so the item that first
 * crosses the threshold is still `A`), `B` when it is below `bShare`, `C`
 * otherwise. Items with a value <= 0 are always `C` and do not count towards
 * the total, so shares of the positive items add up to 100.
 */
export type AbcClass = 'A' | 'B' | 'C';

export const ABC_DEFAULT_A_SHARE = 80;
export const ABC_DEFAULT_B_SHARE = 95;

export interface AbcInput {
  key: string;
  id: number;
  name: string;
  value: number;
}

export interface AbcItem extends AbcInput {
  share_pct: number;
  cumulative_pct: number;
  class: AbcClass;
}

export interface AbcSummaryRow {
  count: number;
  value: number;
  share_pct: number;
}

export type AbcSummary = Record<AbcClass, AbcSummaryRow>;

export interface AbcResult {
  total: number;
  items: AbcItem[];
  summary: AbcSummary;
}

const EPS = 1e-9;

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** True when `0 < aShare < bShare <= 100`. */
export function isValidAbcThresholds(aShare: number, bShare: number): boolean {
  return Number.isFinite(aShare) && Number.isFinite(bShare) && aShare > 0 && aShare < bShare && bShare <= 100;
}

export function classifyAbc(
  inputs: readonly AbcInput[],
  aShare: number = ABC_DEFAULT_A_SHARE,
  bShare: number = ABC_DEFAULT_B_SHARE,
): AbcResult {
  if (!isValidAbcThresholds(aShare, bShare)) {
    throw new RangeError('ABC thresholds must satisfy 0 < aShare < bShare <= 100');
  }
  const sorted = [...inputs].sort(
    (x, y) => y.value - x.value || x.name.localeCompare(y.name) || x.key.localeCompare(y.key),
  );
  const total = sorted.reduce((sum, i) => sum + (i.value > 0 ? i.value : 0), 0);

  const summary: AbcSummary = {
    A: { count: 0, value: 0, share_pct: 0 },
    B: { count: 0, value: 0, share_pct: 0 },
    C: { count: 0, value: 0, share_pct: 0 },
  };
  const items: AbcItem[] = [];
  let cumulative = 0;
  for (const input of sorted) {
    const positive = input.value > 0 && total > 0;
    const previousPct = positive ? (cumulative * 100) / total : 100;
    if (positive) cumulative += input.value;
    let cls: AbcClass = 'C';
    if (positive) {
      if (previousPct < aShare - EPS) cls = 'A';
      else if (previousPct < bShare - EPS) cls = 'B';
    }
    items.push({
      ...input,
      share_pct: positive ? round2((input.value * 100) / total) : 0,
      cumulative_pct: positive ? round2((cumulative * 100) / total) : round2(total > 0 ? 100 : 0),
      class: cls,
    });
    summary[cls].count += 1;
    summary[cls].value += input.value;
  }
  for (const cls of ['A', 'B', 'C'] as const) {
    summary[cls].share_pct = total > 0 ? round2((summary[cls].value * 100) / total) : 0;
    summary[cls].value = round2(summary[cls].value);
  }
  return { total: round2(total), items, summary };
}
