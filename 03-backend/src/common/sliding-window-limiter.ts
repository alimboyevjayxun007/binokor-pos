/**
 * Small in-memory fixed-window counter keyed by a string (IP, user id). Used where the global
 * `@nestjs/throttler` does not fit: failed Payme authentications per IP and card attempts per user.
 * Single process only (like the throttler's default storage); entries are pruned lazily.
 */
export class WindowLimiter {
  private readonly hits = new Map<string, { count: number; windowStart: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  private current(key: string, now: number): { count: number; windowStart: number } | undefined {
    const entry = this.hits.get(key);
    if (!entry) return undefined;
    if (now - entry.windowStart >= this.windowMs) {
      this.hits.delete(key);
      return undefined;
    }
    return entry;
  }

  /** `true` once `limit` events were recorded inside the current window. */
  isBlocked(key: string, now: number = Date.now()): boolean {
    return (this.current(key, now)?.count ?? 0) >= this.limit;
  }

  /** Records one event and returns the count inside the window. */
  record(key: string, now: number = Date.now()): number {
    if (this.hits.size >= this.maxKeys) this.prune(now);
    const entry = this.current(key, now);
    if (entry) {
      entry.count += 1;
      return entry.count;
    }
    this.hits.set(key, { count: 1, windowStart: now });
    return 1;
  }

  private prune(now: number): void {
    for (const [key, entry] of this.hits) {
      if (now - entry.windowStart >= this.windowMs) this.hits.delete(key);
    }
    // Still full of live entries (an attack): drop the oldest half rather than grow without bound.
    if (this.hits.size >= this.maxKeys) {
      let toDrop = Math.ceil(this.maxKeys / 2);
      for (const key of this.hits.keys()) {
        this.hits.delete(key);
        if (--toDrop <= 0) break;
      }
    }
  }
}
