import { describe, expect, it } from 'vitest';
import { classifyAbc } from './abc';

describe('classifyAbc (mock of backend abc-math)', () => {
  it('classes by the cumulative share before the item; the crossing item stays in its class', () => {
    const r = classifyAbc(
      [
        { key: 'a', id: 1, name: 'A', value: 70 },
        { key: 'b', id: 2, name: 'B', value: 20 },
        { key: 'c', id: 3, name: 'C', value: 6 },
        { key: 'd', id: 4, name: 'D', value: 4 },
        { key: 'z', id: 5, name: 'Z', value: 0 },
      ],
      80,
      95,
    );
    expect(r.items.map((i) => i.class)).toEqual(['A', 'A', 'B', 'C', 'C']);
    expect(r.summary.A.count).toBe(2);
    expect(r.summary.A.share_pct).toBe(90);
    expect(r.total).toBe(100);
  });

  it('breaks ties by name and survives an all-zero input', () => {
    const r = classifyAbc([{ key: 'y', id: 1, name: 'Y', value: 0 }, { key: 'x', id: 2, name: 'X', value: 0 }], 80, 95);
    expect(r.items.map((i) => i.name)).toEqual(['X', 'Y']);
    expect(r.items.every((i) => i.class === 'C')).toBe(true);
  });
});
