import type { EntityManager } from 'typeorm';
import {
  AuditLog, Store, StoreSubscription, SubscriptionInvoice, Tariff,
} from '../../database/entities/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';

export const DAY_MS = 86_400_000;
/** `trial` — the default tariff given to every new store (seeded by `33-subscriptions.sql`). */
export const DEFAULT_TARIFF_CODE = 'trial';
/**
 * Default refund grace (`SUBSCRIPTION_REFUND_GRACE_HOURS` overrides it): a refund (Payme
 * CancelTransaction of a performed payment) is allowed while at most this much time has passed
 * since the paid block started (see `isRefundAllowed`). Later: -31007.
 */
export const REFUND_GRACE_MS = 24 * 3_600_000;
/** Expiry reminders are sent when 7, 3 and 1 day(s) are left. */
export const REMINDER_DAYS = [7, 3, 1] as const;

export const LIVE_STATUSES = ['TRIAL', 'ACTIVE'] as const;

/**
 * The restriction a store effectively has RIGHT NOW (M1, "lazy" restriction): the stored flag, or —
 * even when the expiry job has not run yet — a subscription that is not TRIAL/ACTIVE or whose
 * `period_end` is in the past. A store without a subscription row is never restricted by this rule.
 */
export function effectiveRestriction(
  store: { access_restricted: boolean; restricted_reason: 'SUBSCRIPTION_EXPIRED' | 'MANUAL' | null },
  sub: { status: string; period_end: Date } | null,
  now: Date,
): { restricted: boolean; reason: 'SUBSCRIPTION_EXPIRED' | 'MANUAL' | null } {
  if (store.access_restricted) return { restricted: true, reason: store.restricted_reason };
  if (sub && (!(LIVE_STATUSES as readonly string[]).includes(sub.status) || sub.period_end.getTime() < now.getTime())) {
    return { restricted: true, reason: 'SUBSCRIPTION_EXPIRED' };
  }
  return { restricted: false, reason: null };
}

/** A subscription that currently grants access (TRIAL/ACTIVE with a future end). */
export function isSubscriptionLive(sub: { status: string; period_end: Date }, now: Date): boolean {
  return (LIVE_STATUSES as readonly string[]).includes(sub.status) && sub.period_end.getTime() >= now.getTime();
}

/** Marks the store as restricted for an expired subscription unless it is restricted already. */
export async function restrictForExpiry(manager: EntityManager, storeId: number, now: Date): Promise<void> {
  await manager
    .getRepository(Store)
    .createQueryBuilder()
    .update()
    .set({ access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED', restricted_at: now })
    .where('id = :storeId AND access_restricted = false', { storeId })
    .execute();
}

/** `max(now, currentEnd) + days`: paying early keeps the unused time. */
export function extendedPeriodEnd(currentEnd: Date | null, now: Date, days: number): Date {
  const base = currentEnd && currentEnd.getTime() > now.getTime() ? currentEnd : now;
  return new Date(base.getTime() + days * DAY_MS);
}

/** Whole days left (rounded up), never negative. */
export function daysLeft(periodEnd: Date | null, now: Date): number | null {
  if (!periodEnd) return null;
  return Math.max(0, Math.ceil((periodEnd.getTime() - now.getTime()) / DAY_MS));
}

/**
 * The reminder bucket (7, 3 or 1) a subscription is in, `null` when more than
 * 7 days remain or the period already ended.
 */
export function reminderBucket(periodEnd: Date, now: Date): 7 | 3 | 1 | null {
  const ms = periodEnd.getTime() - now.getTime();
  if (ms <= 0) return null;
  const days = Math.ceil(ms / DAY_MS);
  if (days <= 1) return 1;
  if (days <= 3) return 3;
  if (days <= 7) return 7;
  return null;
}

/** A reminder is due when the bucket is new (first one, or a smaller number than the last sent). */
export function isReminderDue(bucket: number | null, lastReminderDays: number | null): boolean {
  if (bucket === null) return false;
  return lastReminderDays === null || bucket < lastReminderDays;
}

export interface SystemAuditEntry {
  store_id: number | null;
  action: string;
  entity: string;
  entity_id: string | null;
  method: string;
  path: string;
  summary: string;
  old_value?: Record<string, unknown> | null;
  new_value?: Record<string, unknown> | null;
}

/** Audit row written by system code (Payme callbacks, the expiry job) inside the caller's transaction. */
export async function writeSystemAudit(manager: EntityManager, entry: SystemAuditEntry): Promise<void> {
  const repo = manager.getRepository(AuditLog);
  await repo.save(
    repo.create({
      user_id: null,
      user_role: null,
      store_id: entry.store_id,
      action: entry.action.slice(0, 30),
      entity: entry.entity,
      entity_id: entry.entity_id,
      method: entry.method,
      path: entry.path,
      status_code: 200,
      ip_address: null,
      user_agent: null,
      summary: entry.summary.slice(0, 1000),
      old_value: entry.old_value ?? null,
      new_value: entry.new_value ?? null,
    }),
  );
}

async function lockSubscription(manager: EntityManager, storeId: number): Promise<StoreSubscription | null> {
  return manager
    .getRepository(StoreSubscription)
    .createQueryBuilder('s')
    .setLock('pessimistic_write')
    .where('s.store_id = :storeId', { storeId })
    .getOne();
}

/** Lifts a `SUBSCRIPTION_EXPIRED` restriction only; a `MANUAL` one stays (SUPERADMIN decides). */
export async function liftExpiredRestriction(manager: EntityManager, storeId: number): Promise<boolean> {
  const result = await manager
    .getRepository(Store)
    .createQueryBuilder()
    .update()
    .set({ access_restricted: false, restricted_reason: null, restricted_at: null })
    .where('id = :storeId AND access_restricted = true AND restricted_reason = :reason', {
      storeId,
      reason: 'SUBSCRIPTION_EXPIRED',
    })
    .execute();
  return (result.affected ?? 0) > 0;
}

/**
 * Applies a PAID invoice to the store's subscription (call inside a transaction,
 * with the RLS bypass context): `period_end = max(now, period_end) + period_days`,
 * status ACTIVE, an expiry restriction is lifted, audit `SUBSCRIPTION_PAID`.
 */
export async function applyInvoicePayment(
  manager: EntityManager,
  invoice: SubscriptionInvoice,
  now: Date,
): Promise<StoreSubscription> {
  const repo = manager.getRepository(StoreSubscription);
  let sub = await lockSubscription(manager, invoice.store_id);
  const before = sub ? { status: sub.status, period_end: sub.period_end.toISOString() } : null;
  // Snapshot for an exact restore on refund (M5).
  const invoiceRepo = manager.getRepository(SubscriptionInvoice);
  await invoiceRepo.update(invoice.id, {
    prev_tariff_id: sub?.tariff_id ?? null,
    prev_status: sub?.status ?? null,
    prev_period_start: sub?.period_start ?? null,
    prev_period_end: sub?.period_end ?? null,
  });

  if (!sub) {
    sub = repo.create({
      store_id: invoice.store_id,
      tariff_id: invoice.tariff_id,
      status: 'ACTIVE',
      trial_ends_at: null,
      period_start: now,
      period_end: extendedPeriodEnd(null, now, invoice.period_days),
      last_reminder_days: null,
      expired_at: null,
    });
  } else {
    const stillRunning = sub.period_end.getTime() > now.getTime();
    sub.period_start = stillRunning ? sub.period_start : now;
    sub.period_end = extendedPeriodEnd(sub.period_end, now, invoice.period_days);
    sub.tariff_id = invoice.tariff_id;
    sub.status = 'ACTIVE';
    sub.expired_at = null;
    sub.last_reminder_days = null;
  }
  const saved = await repo.save(sub);

  await liftExpiredRestriction(manager, invoice.store_id);
  await writeSystemAudit(manager, {
    store_id: invoice.store_id,
    action: 'SUBSCRIPTION_PAID',
    entity: 'store_subscriptions',
    entity_id: String(saved.id),
    method: 'POST',
    path: '/payme',
    summary: `Obuna to'lovi: hisob-faktura ${invoice.id}, +${invoice.period_days} kun`,
    old_value: before,
    new_value: { status: saved.status, period_end: saved.period_end.toISOString() },
  });
  return saved;
}

/**
 * Pure refund decision (ADR-16). The paid block of an invoice starts when the payment was made or
 * when the previous subscription period ended, whichever is LATER (a payment made while time was
 * still left only starts being consumed after that time ran out):
 *
 *   block_start = max(paid_at, prev_period_end ?? paid_at)
 *
 * The refund is allowed iff `now - block_start <= graceMs`. A block that has not started yet
 * (`block_start > now`) is always refundable. Legacy invoices without a snapshot use `paid_at`.
 */
export function refundBlockStart(invoice: { paid_at: Date | null; prev_period_end: Date | null }): number {
  const paidAt = invoice.paid_at?.getTime() ?? 0;
  return Math.max(paidAt, invoice.prev_period_end?.getTime() ?? paidAt);
}

export function isRefundAllowed(
  invoice: { paid_at: Date | null; prev_period_end: Date | null },
  now: Date,
  graceMs: number,
): boolean {
  return now.getTime() - refundBlockStart(invoice) <= graceMs;
}

/**
 * Reverts a refunded payment (Payme CancelTransaction of a performed transaction).
 *
 * Policy:
 *   1. ANY paid invoice of the store may be refunded while ITS OWN paid block is unused
 *      (`isRefundAllowed`, grace = `SUBSCRIPTION_REFUND_GRACE_HOURS`, default 24); otherwise
 *      `'consumed'` (the caller answers -31007).
 *   2. The effect is RELATIVE: `period_end -= invoice.period_days`, so manual SUPERADMIN edits of
 *      the period are respected (never overwritten by an absolute snapshot value).
 *   3. The tariff and status are restored from the invoice's snapshot ONLY when this is the store's
 *      latest paid invoice AND the subscription still has the tariff this invoice set; otherwise
 *      the current tariff/status stay.
 *   4. If the result is not live (status other than TRIAL/ACTIVE, or `period_end < now`) the
 *      subscription becomes EXPIRED and the store is restricted (SUBSCRIPTION_EXPIRED).
 *      Reminders are reset.
 */
export async function revertInvoicePayment(
  manager: EntityManager,
  invoice: SubscriptionInvoice,
  now: Date,
  opts: { graceMs?: number; reason?: number | null } = {},
): Promise<'reverted' | 'consumed'> {
  if (!isRefundAllowed(invoice, now, opts.graceMs ?? REFUND_GRACE_MS)) return 'consumed';
  const sub = await lockSubscription(manager, invoice.store_id);
  if (!sub) return 'reverted';

  const laterPaid = await manager.getRepository(SubscriptionInvoice).createQueryBuilder('i')
    .where('i.store_id = :storeId AND i.status = :paid AND i.id <> :id', { storeId: invoice.store_id, paid: 'PAID', id: invoice.id })
    .andWhere('(i.paid_at > :paidAt OR (i.paid_at = :paidAt AND i.id > :id))', { paidAt: invoice.paid_at, id: invoice.id })
    .getCount();
  const isLatest = laterPaid === 0;

  const before = { status: sub.status, tariff_id: sub.tariff_id, period_end: sub.period_end.toISOString() };
  sub.period_end = new Date(sub.period_end.getTime() - invoice.period_days * DAY_MS);
  const restoreSnapshot = isLatest && sub.tariff_id === invoice.tariff_id
    && invoice.prev_tariff_id !== null && invoice.prev_status !== null;
  if (restoreSnapshot) {
    sub.tariff_id = invoice.prev_tariff_id!;
    sub.status = invoice.prev_status as StoreSubscription['status'];
  }
  sub.last_reminder_days = null;
  const live = isSubscriptionLive(sub, now);
  if (!live) {
    sub.status = 'EXPIRED';
    sub.expired_at = sub.expired_at ?? now;
  } else {
    sub.expired_at = null;
  }
  await manager.getRepository(StoreSubscription).save(sub);
  if (!live) await restrictForExpiry(manager, invoice.store_id, now);

  await writeSystemAudit(manager, {
    store_id: invoice.store_id,
    action: 'SUBSCRIPTION_REVERTED',
    entity: 'store_subscriptions',
    entity_id: String(sub.id),
    method: 'POST',
    path: '/payme',
    summary: `Obuna to'lovi qaytarildi: hisob-faktura ${invoice.id}, -${invoice.period_days} kun`,
    old_value: before,
    new_value: {
      status: sub.status,
      tariff_id: sub.tariff_id,
      period_end: sub.period_end.toISOString(),
      reason: opts.reason ?? null,
      snapshot_restored: restoreSnapshot,
    },
  });
  return 'reverted';
}

/**
 * Gives a NEW store the default `trial` tariff (TRIAL for `trial_days`, else `period_days`).
 * Returns `null` when no default tariff exists. Idempotent (one row per store).
 */
export async function ensureDefaultSubscription(
  manager: EntityManager,
  storeId: number,
  now: Date = new Date(),
): Promise<StoreSubscription | null> {
  return runWithTenantContext({ storeId: null, bypass: true }, async () => {
    const existing = await manager.getRepository(StoreSubscription).findOneBy({ store_id: storeId });
    if (existing) return existing;
    const tariff = await manager.getRepository(Tariff).findOneBy({ code: DEFAULT_TARIFF_CODE });
    if (!tariff) return null;
    const days = tariff.trial_days > 0 ? tariff.trial_days : tariff.period_days;
    const end = new Date(now.getTime() + days * DAY_MS);
    return manager.getRepository(StoreSubscription).save(
      manager.getRepository(StoreSubscription).create({
        store_id: storeId,
        tariff_id: tariff.id,
        status: 'TRIAL',
        trial_ends_at: end,
        period_start: now,
        period_end: end,
        last_reminder_days: null,
        expired_at: null,
      }),
    );
  });
}
