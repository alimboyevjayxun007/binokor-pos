/**
 * ADR-16 — subscription expiry / reminder BACKGROUND JOB.
 *
 * Same pattern as `fiscal-retry.ts` / `audit-prune.ts`: a standalone script (no NestJS app,
 * no new queue library); run it from an external scheduler. Example cron (hourly):
 *
 *   # /etc/cron.d/binokor-subscription-expire
 *   5 * * * * cd /path/to/03-backend && node --env-file=.env dist/database/subscription-expiry.js >> /var/log/binokor-subscription-expire.log 2>&1
 *
 * Manual run:
 *   npm run build
 *   npm run subscription:expire
 *
 * Rules (idempotent — running it twice changes nothing the second time):
 *   1. TRIAL / ACTIVE subscription with `period_end < now` (and any PAST_DUE one) -> status EXPIRED, `expired_at = now`,
 *      the store gets `access_restricted = true` with reason SUBSCRIPTION_EXPIRED (an existing
 *      MANUAL restriction is left as it is), audit `SUBSCRIPTION_EXPIRED`.
 *   2. TRIAL / ACTIVE subscription with 7 / 3 / 1 day(s) left: the bucket is written to
 *      `last_reminder_days` and audited as `SUBSCRIPTION_REMINDER` — once per bucket
 *      (a payment or a new `period_end` resets the marker).
 *   3. A MANUAL restriction is never lifted here; a payment (PerformTransaction) lifts only the
 *      SUBSCRIPTION_EXPIRED kind.
 *
 * Each subscription is handled in its own transaction under `FOR UPDATE SKIP LOCKED`, so two
 * overlapping runs (or a run during a Payme payment) never double-process a row.
 */
import 'reflect-metadata';
import { fileURLToPath } from 'node:url';
import { DataSource } from 'typeorm';
import { ALL_ENTITIES, Store, StoreSubscription } from './entities/index.js';
import { withSuperadminContext } from './with-superadmin-context.js';
import {
  isReminderDue, reminderBucket, writeSystemAudit,
} from '../modules/subscription/subscription-billing.util.js';

export interface SubscriptionExpiryResult {
  expired: number;
  reminded: number;
}

/** M2: PAST_DUE is covered too — it is not a live status either. */
const CANDIDATE_STATUSES = ['TRIAL', 'ACTIVE', 'PAST_DUE'] as const;

/** Testable core: works on any `DataSource` and an injectable clock. */
export async function runSubscriptionExpiry(
  dataSource: DataSource,
  now: Date = new Date(),
  opts: { storeIds?: number[] } = {},
): Promise<SubscriptionExpiryResult> {
  return withSuperadminContext(dataSource, async () => {
    const result: SubscriptionExpiryResult = { expired: 0, reminded: 0 };

    const candidates = await dataSource.getRepository(StoreSubscription).createQueryBuilder('s')
      .select(['s.id', 's.store_id'])
      .where('s.status IN (:...statuses)', { statuses: CANDIDATE_STATUSES })
      .andWhere(opts.storeIds ? 's.store_id IN (:...storeIds)' : '1=1', opts.storeIds ? { storeIds: opts.storeIds } : {})
      .getMany();

    for (const candidate of candidates) {
      await dataSource.transaction(async (manager) => {
        const sub = await manager.getRepository(StoreSubscription).createQueryBuilder('s')
          .setLock('pessimistic_write')
          .setOnLocked('skip_locked')
          .where('s.id = :id', { id: candidate.id })
          .andWhere('s.status IN (:...statuses)', { statuses: CANDIDATE_STATUSES })
          .getOne();
        // Locked by someone else, or the status changed meanwhile (e.g. paid) — skip.
        if (!sub) return;

        if (sub.status === 'PAST_DUE' || sub.period_end.getTime() < now.getTime()) {
          const oldStatus = sub.status;
          sub.status = 'EXPIRED';
          sub.expired_at = now;
          await manager.getRepository(StoreSubscription).save(sub);
          // `access_restricted = false` guard: an existing (MANUAL) restriction keeps its reason.
          await manager.getRepository(Store).createQueryBuilder().update()
            .set({ access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED', restricted_at: now })
            .where('id = :storeId AND access_restricted = false', { storeId: sub.store_id })
            .execute();
          await writeSystemAudit(manager, {
            store_id: sub.store_id,
            action: 'SUBSCRIPTION_EXPIRED',
            entity: 'store_subscriptions',
            entity_id: String(sub.id),
            method: 'CRON',
            path: '/subscription:expire',
            summary: `subscription:expire fon-job: obuna muddati tugadi (${oldStatus} -> EXPIRED)`,
            old_value: { status: oldStatus },
            new_value: { status: 'EXPIRED' },
          });
          result.expired += 1;
          return;
        }

        const bucket = reminderBucket(sub.period_end, now);
        if (bucket !== null && isReminderDue(bucket, sub.last_reminder_days)) {
          const previous = sub.last_reminder_days;
          sub.last_reminder_days = bucket;
          await manager.getRepository(StoreSubscription).save(sub);
          await writeSystemAudit(manager, {
            store_id: sub.store_id,
            action: 'SUBSCRIPTION_REMINDER',
            entity: 'store_subscriptions',
            entity_id: String(sub.id),
            method: 'CRON',
            path: '/subscription:expire',
            summary: `subscription:expire fon-job: obuna tugashiga ${bucket} kun qoldi`,
            old_value: { last_reminder_days: previous },
            new_value: { last_reminder_days: bucket },
          });
          result.reminded += 1;
        }
      });
    }
    return result;
  });
}

async function main(): Promise<void> {
  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 5432),
    // Same credentials rule as `fiscal-retry.ts`; the RLS bypass is explicit (`withSuperadminContext`).
    username: process.env.DB_APP_USER ?? process.env.DB_USER ?? 'postgres',
    password: process.env.DB_APP_PASSWORD ?? process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'binokor_db',
    entities: ALL_ENTITIES,
    synchronize: false,
    logging: false,
  });
  console.log(`Ulanish: ${process.env.DB_HOST ?? '127.0.0.1'}:${process.env.DB_PORT ?? 5432}/${process.env.DB_NAME ?? 'binokor_db'}`);
  await dataSource.initialize();
  try {
    const result = await runSubscriptionExpiry(dataSource);
    console.log(
      `✓ subscription:expire: ${result.expired} ta obuna EXPIRED holatiga o'tdi (do'kon cheklandi), ` +
        `${result.reminded} ta eslatma yozildi.`,
    );
  } finally {
    await dataSource.destroy();
  }
}

// Runs only when started directly (`node dist/database/subscription-expiry.js`), not on import.
const isMainModule = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMainModule) {
  main().catch((err) => {
    console.error("\n✗ subscription:expire skripti xatolik bilan to'xtadi:", err);
    process.exitCode = 1;
  });
}
