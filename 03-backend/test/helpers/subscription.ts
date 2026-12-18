/**
 * ADR-15/16 test fixtures: tariff / store / subscription / invoice rows created straight through the
 * DataSource (explicit RLS bypass), and their cleanup. Runs on `binokor_test` only.
 */
import type { DataSource } from 'typeorm';
import {
  AuditLog, PaymeTransaction, Store, StoreSubscription, SubscriptionInvoice, Tariff,
} from '../../src/database/entities/index.js';
import { runWithTenantContext } from '../../src/common/tenancy/tenant-context.js';

const bypass = <T>(fn: () => Promise<T>) => runWithTenantContext({ storeId: null, bypass: true }, fn);

export async function createTariff(
  dataSource: DataSource,
  suffix: string,
  extra: Partial<Tariff> = {},
): Promise<Tariff> {
  const repo = dataSource.getRepository(Tariff);
  return repo.save(repo.create({
    code: `t-${suffix}`.slice(0, 50), name: `Test tarif ${suffix}`, price: 100000, period_days: 30,
    trial_days: 0, max_users: null, max_warehouses: null, max_products: null, features: {},
    is_active: true, sort_order: 100, ...extra,
  }));
}

export async function createStoreWithSubscription(
  dataSource: DataSource,
  suffix: string,
  tariff: Tariff,
  sub: { status?: StoreSubscription['status']; periodEnd: Date; lastReminderDays?: number | null },
): Promise<{ storeId: number; subscriptionId: number }> {
  const store = await dataSource.getRepository(Store).save(dataSource.getRepository(Store).create({ name: `SUB ${suffix}` }));
  const saved = await bypass(() => {
    const repo = dataSource.getRepository(StoreSubscription);
    return repo.save(repo.create({
      store_id: store.id, tariff_id: tariff.id, status: sub.status ?? 'ACTIVE', trial_ends_at: null,
      period_start: new Date(sub.periodEnd.getTime() - 30 * 86_400_000), period_end: sub.periodEnd,
      last_reminder_days: sub.lastReminderDays ?? null, expired_at: null,
    }));
  });
  return { storeId: store.id, subscriptionId: saved.id };
}

export async function createInvoice(
  dataSource: DataSource,
  storeId: number,
  tariff: Tariff,
  amount = tariff.price,
): Promise<SubscriptionInvoice> {
  return bypass(() => {
    const repo = dataSource.getRepository(SubscriptionInvoice);
    return repo.save(repo.create({
      store_id: storeId, tariff_id: tariff.id, amount, period_days: tariff.period_days, status: 'PENDING', paid_at: null,
    }));
  });
}

/** Removes everything the fixtures created, children first. */
export async function cleanupSubscriptionData(dataSource: DataSource, storeIds: number[], tariffIds: number[]): Promise<void> {
  await bypass(async () => {
    if (storeIds.length > 0) {
      await dataSource.query('DELETE FROM payme_transactions WHERE store_id = ANY($1::int[])', [storeIds]);
      await dataSource.query('DELETE FROM subscription_invoices WHERE store_id = ANY($1::int[])', [storeIds]);
      await dataSource.query('DELETE FROM store_subscriptions WHERE store_id = ANY($1::int[])', [storeIds]);
      await dataSource.getRepository(AuditLog).createQueryBuilder().delete().where('store_id = ANY(:ids)', { ids: storeIds }).execute();
      await dataSource.query('DELETE FROM stores WHERE id = ANY($1::int[])', [storeIds]);
    }
    if (tariffIds.length > 0) {
      await dataSource.query('DELETE FROM tariffs WHERE id = ANY($1::int[])', [tariffIds]);
    }
  });
}

export { PaymeTransaction };
