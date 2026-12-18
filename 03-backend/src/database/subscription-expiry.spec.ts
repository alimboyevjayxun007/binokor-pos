/** ADR-16 — the expiry / reminder job against `binokor_test` (explicit clock, idempotent). */
import 'reflect-metadata';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDataSource } from '../../test/helpers/test-datasource.js';
import { cleanupSubscriptionData, createStoreWithSubscription, createTariff } from '../../test/helpers/subscription.js';
import { AuditLog, Store, StoreSubscription, type Tariff } from './entities/index.js';
import { runWithTenantContext } from '../common/tenancy/tenant-context.js';
import { DAY_MS } from '../modules/subscription/subscription-billing.util.js';
import { runSubscriptionExpiry } from './subscription-expiry.js';

const SUFFIX = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const NOW = new Date('2027-06-01T12:00:00Z');
const bypass = <T>(fn: () => Promise<T>) => runWithTenantContext({ storeId: null, bypass: true }, fn);

describe('runSubscriptionExpiry', () => {
  let ds: DataSource;
  let tariff: Tariff;
  const storeIds: number[] = [];
  let seq = 0;

  beforeAll(async () => {
    ds = await createTestDataSource();
    tariff = await createTariff(ds, `exp${SUFFIX}`);
  }, 60_000);
  afterAll(async () => {
    await cleanupSubscriptionData(ds, storeIds, [tariff.id]);
    await ds.destroy();
  });

  async function make(days: number, status: StoreSubscription['status'] = 'ACTIVE', lastReminderDays: number | null = null) {
    seq += 1;
    const created = await createStoreWithSubscription(ds, `${SUFFIX}-${seq}`, tariff, {
      status, periodEnd: new Date(NOW.getTime() + days * DAY_MS), lastReminderDays,
    });
    storeIds.push(created.storeId);
    return created.storeId;
  }
  const run = (ids: number[]) => runSubscriptionExpiry(ds, NOW, { storeIds: ids });
  const sub = (storeId: number) => bypass(() => ds.getRepository(StoreSubscription).findOneByOrFail({ store_id: storeId }));
  const store = (storeId: number) => bypass(() => ds.getRepository(Store).findOneByOrFail({ id: storeId }));
  const audits = (storeId: number, action: string) =>
    bypass(() => ds.getRepository(AuditLog).countBy({ store_id: storeId, action }));

  it('expires an ended ACTIVE/TRIAL subscription, restricts the store, audits once, and is idempotent', async () => {
    const active = await make(-1);
    const trial = await make(-0.5, 'TRIAL');
    expect(await run([active, trial])).toEqual({ expired: 2, reminded: 0 });
    for (const id of [active, trial]) {
      expect((await sub(id)).status).toBe('EXPIRED');
      expect(await store(id)).toMatchObject({ access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED' });
      expect(await audits(id, 'SUBSCRIPTION_EXPIRED')).toBe(1);
    }
    expect(await run([active, trial])).toEqual({ expired: 0, reminded: 0 });
    expect(await audits(active, 'SUBSCRIPTION_EXPIRED')).toBe(1);
  });

  it('leaves running, already EXPIRED and far-away subscriptions alone', async () => {
    const running = await make(20);
    const gone = await make(-10, 'EXPIRED');
    expect(await run([running, gone])).toEqual({ expired: 0, reminded: 0 });
    expect((await store(running)).access_restricted).toBe(false);
    expect((await store(gone)).access_restricted).toBe(false);
  });

  it('does not override a MANUAL restriction when the subscription expires', async () => {
    const id = await make(-1);
    await bypass(() => ds.getRepository(Store).update(id, { access_restricted: true, restricted_reason: 'MANUAL', restricted_at: NOW }));
    await run([id]);
    expect((await sub(id)).status).toBe('EXPIRED');
    expect((await store(id)).restricted_reason).toBe('MANUAL');
  });

  it('writes a 7/3/1-day reminder once per bucket and never rewrites it', async () => {
    const id = await make(6);
    expect(await run([id])).toEqual({ expired: 0, reminded: 1 });
    expect((await sub(id)).last_reminder_days).toBe(7);
    expect(await run([id])).toEqual({ expired: 0, reminded: 0 });
    expect(await audits(id, 'SUBSCRIPTION_REMINDER')).toBe(1);

    // two days later the 3-day bucket is new; the 1-day bucket after that
    await bypass(() => ds.getRepository(StoreSubscription).update({ store_id: id }, { period_end: new Date(NOW.getTime() + 2 * DAY_MS) }));
    expect(await run([id])).toEqual({ expired: 0, reminded: 1 });
    expect((await sub(id)).last_reminder_days).toBe(3);
    await bypass(() => ds.getRepository(StoreSubscription).update({ store_id: id }, { period_end: new Date(NOW.getTime() + 0.5 * DAY_MS) }));
    expect(await run([id])).toEqual({ expired: 0, reminded: 1 });
    expect((await sub(id)).last_reminder_days).toBe(1);
    expect(await audits(id, 'SUBSCRIPTION_REMINDER')).toBe(3);
  });

  it('no reminder when more than 7 days remain', async () => {
    const id = await make(8);
    expect(await run([id])).toEqual({ expired: 0, reminded: 0 });
    expect((await sub(id)).last_reminder_days).toBeNull();
  });

  it('two overlapping runs process a row once', async () => {
    const id = await make(-2);
    const [a, b] = await Promise.all([run([id]), run([id])]);
    expect(a.expired + b.expired).toBe(1);
    expect(await audits(id, 'SUBSCRIPTION_EXPIRED')).toBe(1);
  });
});
