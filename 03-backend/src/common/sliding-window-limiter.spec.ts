import { describe, expect, it } from 'vitest';
import { WindowLimiter } from './sliding-window-limiter.js';

describe('WindowLimiter', () => {
  it('blocks after `limit` events inside the window and frees the key afterwards', () => {
    const limiter = new WindowLimiter(3, 1000);
    for (let i = 0; i < 3; i += 1) {
      expect(limiter.isBlocked('ip', 100 + i)).toBe(false);
      limiter.record('ip', 100 + i);
    }
    expect(limiter.isBlocked('ip', 500)).toBe(true);
    expect(limiter.isBlocked('other', 500)).toBe(false);
    expect(limiter.isBlocked('ip', 1100)).toBe(false);
  });
  it('stays bounded under many keys', () => {
    const limiter = new WindowLimiter(1, 60_000, 100);
    for (let i = 0; i < 1000; i += 1) limiter.record(`k${i}`, 1);
    expect((limiter as unknown as { hits: Map<string, unknown> }).hits.size).toBeLessThanOrEqual(100);
  });
});
