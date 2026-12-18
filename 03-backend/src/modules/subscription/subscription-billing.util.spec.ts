/** ADR-16 — pure period / reminder arithmetic. */
import { describe, expect, it } from 'vitest';
import {
  DAY_MS, daysLeft, effectiveRestriction, extendedPeriodEnd, isRefundAllowed, isReminderDue, isSubscriptionLive,
  refundBlockStart, reminderBucket,
} from './subscription-billing.util.js';

const NOW = new Date('2027-03-10T12:00:00Z');
const inDays = (d: number) => new Date(NOW.getTime() + d * DAY_MS);

describe('extendedPeriodEnd', () => {
  it('starts from now when expired or empty', () => {
    expect(extendedPeriodEnd(null, NOW, 30)).toEqual(inDays(30));
    expect(extendedPeriodEnd(inDays(-5), NOW, 30)).toEqual(inDays(30));
  });
  it('keeps the unused time when paying early', () => {
    expect(extendedPeriodEnd(inDays(10), NOW, 30)).toEqual(inDays(40));
  });
});

describe('daysLeft / reminderBucket / isReminderDue', () => {
  it('rounds up and never goes negative', () => {
    expect(daysLeft(new Date(NOW.getTime() + 1), NOW)).toBe(1);
    expect(daysLeft(inDays(-3), NOW)).toBe(0);
    expect(daysLeft(null, NOW)).toBeNull();
  });
  it.each([[30, null], [8, null], [7, 7], [5, 7], [3, 3], [2, 3], [1, 1], [0.2, 1]])(
    '%s day(s) left -> bucket %s',
    (days, bucket) => {
      expect(reminderBucket(inDays(days), NOW)).toBe(bucket);
    },
  );
  it('no bucket once the period ended', () => {
    expect(reminderBucket(inDays(-1), NOW)).toBeNull();
  });
  it('a reminder is due once per bucket, only for a smaller bucket', () => {
    expect(isReminderDue(7, null)).toBe(true);
    expect(isReminderDue(7, 7)).toBe(false);
    expect(isReminderDue(3, 7)).toBe(true);
    expect(isReminderDue(7, 3)).toBe(false);
    expect(isReminderDue(null, null)).toBe(false);
  });
});

describe('effectiveRestriction / isSubscriptionLive (M1)', () => {
  const now = new Date('2027-05-01T10:00:00Z');
  const open = { access_restricted: false, restricted_reason: null } as const;
  const sub = (status: string, endOffsetMs: number) => ({ status, period_end: new Date(now.getTime() + endOffsetMs) });

  it('keeps the stored flag and its reason', () => {
    expect(effectiveRestriction({ access_restricted: true, restricted_reason: 'MANUAL' }, sub('ACTIVE', 1e9), now))
      .toEqual({ restricted: true, reason: 'MANUAL' });
  });
  it('restricts a lapsed or non-live subscription without waiting for the job', () => {
    expect(effectiveRestriction(open, sub('ACTIVE', -1), now)).toEqual({ restricted: true, reason: 'SUBSCRIPTION_EXPIRED' });
    expect(effectiveRestriction(open, sub('TRIAL', -1), now).restricted).toBe(true);
    expect(effectiveRestriction(open, sub('PAST_DUE', 1e9), now).restricted).toBe(true);
    expect(effectiveRestriction(open, sub('EXPIRED', 1e9), now).restricted).toBe(true);
  });
  it('lets a live subscription (and a store with no subscription row) through', () => {
    expect(effectiveRestriction(open, sub('ACTIVE', 1e9), now).restricted).toBe(false);
    expect(effectiveRestriction(open, sub('TRIAL', 0), now).restricted).toBe(false);
    expect(effectiveRestriction(open, null, now).restricted).toBe(false);
    expect(isSubscriptionLive(sub('ACTIVE', 1e9), now)).toBe(true);
    expect(isSubscriptionLive(sub('PAST_DUE', 1e9), now)).toBe(false);
  });
});

describe('refund decision: refundBlockStart / isRefundAllowed', () => {
  const H = 3_600_000;
  const paid = new Date('2027-05-01T10:00:00Z');
  const inv = (prevEndOffsetMs: number | null) => ({
    paid_at: paid,
    prev_period_end: prevEndOffsetMs === null ? null : new Date(paid.getTime() + prevEndOffsetMs),
  });

  it('block_start = max(paid_at, prev_period_end ?? paid_at)', () => {
    expect(refundBlockStart(inv(null))).toBe(paid.getTime());
    expect(refundBlockStart(inv(-5 * DAY_MS))).toBe(paid.getTime()); // previous period already over
    expect(refundBlockStart(inv(5 * DAY_MS))).toBe(paid.getTime() + 5 * DAY_MS); // block starts later
  });
  it('grace boundary is inclusive', () => {
    const invoice = inv(null);
    expect(isRefundAllowed(invoice, new Date(paid.getTime() + 24 * H), 24 * H)).toBe(true);
    expect(isRefundAllowed(invoice, new Date(paid.getTime() + 24 * H + 1), 24 * H)).toBe(false);
  });
  it('a block that starts in the future is refundable until grace after that start', () => {
    const invoice = inv(5 * DAY_MS);
    expect(isRefundAllowed(invoice, new Date(paid.getTime() + 4 * DAY_MS), 24 * H)).toBe(true);
    expect(isRefundAllowed(invoice, new Date(paid.getTime() + 5 * DAY_MS + 24 * H), 24 * H)).toBe(true);
    expect(isRefundAllowed(invoice, new Date(paid.getTime() + 5 * DAY_MS + 24 * H + 1), 24 * H)).toBe(false);
  });
  it('grace 0 allows only the very instant (or a future block); a huge grace allows everything', () => {
    expect(isRefundAllowed(inv(null), paid, 0)).toBe(true);
    expect(isRefundAllowed(inv(null), new Date(paid.getTime() + 1), 0)).toBe(false);
    expect(isRefundAllowed(inv(DAY_MS), new Date(paid.getTime() + 1), 0)).toBe(true);
    expect(isRefundAllowed(inv(null), new Date(paid.getTime() + 3650 * DAY_MS), 1e6 * H)).toBe(true);
  });
  it('legacy invoice without a snapshot uses paid_at', () => {
    expect(refundBlockStart({ paid_at: paid, prev_period_end: null })).toBe(paid.getTime());
  });
});
