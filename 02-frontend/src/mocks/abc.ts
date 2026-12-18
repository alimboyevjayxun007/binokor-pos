/**
 * Mock of the backend `abc-math.util.ts` (ADR-17): rank by value (ties by name),
 * class by the cumulative share BEFORE the item — below aShare is A, below bShare
 * is B, the rest (and zero values) is C.
 */
import type { AbcClass, AbcItem, AbcClassSummary } from '@/features/reports/abc.api';

export interface AbcInput {
  key: string;
  id: number | null;
  name: string;
  value: number;
}

export function classifyAbc(inputs: AbcInput[], aShare: number, bShare: number) {
  const sorted = [...inputs].sort((x, y) => y.value - x.value || x.name.localeCompare(y.name));
  const total = sorted.reduce((s, i) => s + i.value, 0);
  let before = 0;
  const items: AbcItem[] = sorted.map((i) => {
    const share = total > 0 ? (i.value / total) * 100 : 0;
    const cls: AbcClass = i.value <= 0 ? 'C' : before < aShare ? 'A' : before < bShare ? 'B' : 'C';
    before += share;
    return { ...i, share_pct: round2(share), cumulative_pct: round2(Math.min(before, 100)), class: cls };
  });
  const empty = (): AbcClassSummary => ({ count: 0, value: 0, share_pct: 0 });
  const summary: Record<AbcClass, AbcClassSummary> = { A: empty(), B: empty(), C: empty() };
  for (const item of items) {
    const s = summary[item.class];
    s.count += 1;
    s.value += item.value;
  }
  for (const cls of ['A', 'B', 'C'] as const) {
    summary[cls].share_pct = total > 0 ? round2((summary[cls].value / total) * 100) : 0;
  }
  return { total, items, summary };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
