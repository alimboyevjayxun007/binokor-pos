/**
 * ADR-16 — PaymeService against the real `binokor_test` database: error codes, auth, idempotency,
 * the 12-hour timeout, cancel/refund and the subscription side effects.
 */
import 'reflect-metadata';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDataSource } from '../../../test/helpers/test-datasource.js';
import {
  cleanupSubscriptionData, createInvoice, createStoreWithSubscription, createTariff,
} from '../../../test/helpers/subscription.js';
import {
  AuditLog, PaymeTransaction, Store, StoreSubscription, SubscriptionInvoice, type Tariff,
} from '../../database/entities/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import { paymeConfigFromEnv } from '../../config/configuration.js';
import { DAY_MS } from '../subscription/subscription-billing.util.js';
import { PaymeSettingsService } from './payme-settings.service.js';
import { PAYME_TIMEOUT_MS, PaymeService, type JsonRpcResponse } from './payme.service.js';

const SUFFIX = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const KEY = 'unit-test-key';
const AUTH = `Basic ${Buffer.from(`Paycom:${KEY}`).toString('base64')}`;
const T0 = Date.parse('2027-05-01T10:00:00Z');

const bypass = <T>(fn: () => Promise<T>) => runWithTenantContext({ storeId: null, bypass: true }, fn);

describe('PaymeService (Merchant API)', () => {
  let ds: DataSource;
  let service: PaymeService;
  let tariff: Tariff;
  const storeIds: number[] = [];
  let seq = 0;

  beforeAll(async () => {
    ds = await createTestDataSource();
    const cfg = paymeConfigFromEnv({ PAYME_TEST_KEY: KEY, PAYME_IKPU_CODE: '10305001001000000', PAYME_PACKAGE_CODE: '123456', PAYME_VAT_PERCENT: '12' });
    service = new PaymeService(ds, new PaymeSettingsService({ get: () => cfg } as unknown as ConfigService));
    tariff = await createTariff(ds, `psvc${SUFFIX}`, { price: 299000, period_days: 30 });
  }, 60_000);

  afterAll(async () => {
    await cleanupSubscriptionData(ds, storeIds, [tariff.id]);
    await ds.destroy();
  });

  async function fresh(periodEndFromT0Days = 5, status: StoreSubscription['status'] = 'ACTIVE') {
    seq += 1;
    const { storeId } = await createStoreWithSubscription(ds, `${SUFFIX}-${seq}`, tariff, {
      status, periodEnd: new Date(T0 + periodEndFromT0Days * DAY_MS),
    });
    storeIds.push(storeId);
    const invoice = await createInvoice(ds, storeId, tariff);
    return { storeId, invoice, tiyin: 29_900_000, account: { invoice_id: String(invoice.id) } };
  }

  const rpc = (method: string, params: Record<string, unknown>, now = T0, auth: string | undefined = AUTH) =>
    service.handle({ jsonrpc: '2.0', id: 7, method, params }, auth, now);
  const result = (r: JsonRpcResponse) => {
    if ('error' in r) throw new Error(`unexpected error ${r.error.code}`);
    return r.result as Record<string, any>;
  };
  const errCode = (r: JsonRpcResponse) => ('error' in r ? r.error.code : null);

  async function sub(storeId: number) {
    return bypass(() => ds.getRepository(StoreSubscription).findOneByOrFail({ store_id: storeId }));
  }
  async function store(storeId: number) {
    return bypass(() => ds.getRepository(Store).findOneByOrFail({ id: storeId }));
  }
  async function invoice(id: number) {
    return bypass(() => ds.getRepository(SubscriptionInvoice).findOneByOrFail({ id }));
  }

  describe('auth and protocol errors', () => {
    it('wrong or missing credentials -> -32504 (and echoes the request id)', async () => {
      const bad = await rpc('CheckTransaction', { id: 'x' }, T0, `Basic ${Buffer.from('Paycom:wrong').toString('base64')}`);
      expect(errCode(bad)).toBe(-32504);
      expect(bad.id).toBe(7);
      expect(errCode(await service.handle({ id: 1, method: 'CheckTransaction', params: { id: 'x' } }, undefined, T0))).toBe(-32504);
    });
    it('no configured key rejects even a "valid-looking" request', async () => {
      const unconfigured = new PaymeService(ds, new PaymeSettingsService({ get: () => paymeConfigFromEnv({}) } as unknown as ConfigService));
      expect(errCode(await unconfigured.handle({ id: 1, method: 'GetStatement', params: { from: 0, to: 1 } }, AUTH))).toBe(-32504);
    });
    it('invalid request shape -> -32600, unknown method -> -32601 with the method as data', async () => {
      expect(errCode(await service.handle('nope', AUTH))).toBe(-32600);
      expect(errCode(await service.handle({ id: 1, params: {} }, AUTH))).toBe(-32600);
      const unknown = await rpc('ChangePassword', {});
      expect(errCode(unknown)).toBe(-32601);
      expect('error' in unknown && unknown.error.data).toBe('ChangePassword');
    });
  });

  describe('CheckPerformTransaction', () => {
    it('allows a pending invoice and returns the fiscal detail', async () => {
      const f = await fresh();
      const r = result(await rpc('CheckPerformTransaction', { amount: f.tiyin, account: f.account }));
      expect(r.allow).toBe(true);
      expect(r.detail.receipt_type).toBe(0);
      expect(r.detail.items[0]).toMatchObject({
        price: 29_900_000, count: 1, code: '10305001001000000', package_code: '123456', vat_percent: 12,
      });
    });
    it('unknown invoice -> -31050 data invoice_id; wrong amount -> -31001', async () => {
      const f = await fresh();
      const missing = await rpc('CheckPerformTransaction', { amount: f.tiyin, account: { invoice_id: '999999999' } });
      expect(errCode(missing)).toBe(-31050);
      expect('error' in missing && missing.error.data).toBe('invoice_id');
      expect(errCode(await rpc('CheckPerformTransaction', { amount: f.tiyin, account: {} }))).toBe(-31050);
      expect(errCode(await rpc('CheckPerformTransaction', { amount: f.tiyin + 1, account: f.account }))).toBe(-31001);
    });
  });

  describe('CreateTransaction', () => {
    it('creates state 1 and is idempotent for the same Payme id', async () => {
      const f = await fresh();
      const params = { id: `c1${SUFFIX}`.slice(0, 24), time: T0, amount: f.tiyin, account: f.account };
      const first = result(await rpc('CreateTransaction', params, T0));
      expect(first).toMatchObject({ create_time: T0, state: 1 });
      const again = result(await rpc('CreateTransaction', params, T0 + 5000));
      expect(again).toEqual(first);
      const rows = await bypass(() => ds.getRepository(PaymeTransaction).countBy({ invoice_id: f.invoice.id }));
      expect(rows).toBe(1);
    });
    it('wrong amount -> -31001, missing/foreign invoice -> -31050', async () => {
      const f = await fresh();
      expect(errCode(await rpc('CreateTransaction', { id: `c2${SUFFIX}`.slice(0, 24), time: T0, amount: 1, account: f.account }))).toBe(-31001);
      expect(errCode(await rpc('CreateTransaction', { id: `c3${SUFFIX}`.slice(0, 24), time: T0, amount: f.tiyin, account: { invoice_id: '999999999' } }))).toBe(-31050);
    });
    it('another live transaction on the same invoice -> -31008', async () => {
      const f = await fresh();
      result(await rpc('CreateTransaction', { id: `c4${SUFFIX}`.slice(0, 24), time: T0, amount: f.tiyin, account: f.account }));
      expect(errCode(await rpc('CreateTransaction', { id: `c5${SUFFIX}`.slice(0, 24), time: T0, amount: f.tiyin, account: f.account }, T0 + 1000))).toBe(-31008);
    });
    it('a stale (>12h) transaction is cancelled with reason 4 and the invoice can be paid again', async () => {
      const f = await fresh();
      const oldId = `c6${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id: oldId, time: T0, amount: f.tiyin, account: f.account }, T0));
      const later = T0 + PAYME_TIMEOUT_MS + 1;
      // re-sending the same Create after 12h: cancelled (-1, reason 4) and -31008
      expect(errCode(await rpc('CreateTransaction', { id: oldId, time: T0, amount: f.tiyin, account: f.account }, later))).toBe(-31008);
      const checked = result(await rpc('CheckTransaction', { id: oldId }, later));
      expect(checked).toMatchObject({ state: -1, reason: 4, cancel_time: later });
      // the invoice is still PENDING, a new transaction works
      const next = result(await rpc('CreateTransaction', { id: `c7${SUFFIX}`.slice(0, 24), time: later, amount: f.tiyin, account: f.account }, later));
      expect(next.state).toBe(1);
    });
    it('a new Create after a stale one on the same invoice cancels the stale one first', async () => {
      const f = await fresh();
      const oldId = `c8${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id: oldId, time: T0, amount: f.tiyin, account: f.account }, T0));
      const later = T0 + PAYME_TIMEOUT_MS + 10;
      result(await rpc('CreateTransaction', { id: `c9${SUFFIX}`.slice(0, 24), time: later, amount: f.tiyin, account: f.account }, later));
      expect(result(await rpc('CheckTransaction', { id: oldId }, later))).toMatchObject({ state: -1, reason: 4 });
    });
    it('exactly 12h is still alive (strictly older is cancelled)', async () => {
      const f = await fresh();
      const id = `c10${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      expect(result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0 + PAYME_TIMEOUT_MS)).state).toBe(1);
    });
  });

  describe('PerformTransaction', () => {
    it('pays the invoice, extends the subscription from period_end, is idempotent', async () => {
      const f = await fresh(5);
      const id = `p1${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      const performed = result(await rpc('PerformTransaction', { id }, T0 + 1000));
      expect(performed).toMatchObject({ perform_time: T0 + 1000, state: 2 });
      const again = result(await rpc('PerformTransaction', { id }, T0 + 99_000));
      expect(again.perform_time).toBe(T0 + 1000);

      expect((await invoice(f.invoice.id)).status).toBe('PAID');
      const s = await sub(f.storeId);
      expect(s.status).toBe('ACTIVE');
      expect(s.period_end.getTime()).toBe(T0 + 5 * DAY_MS + 30 * DAY_MS);
      // idempotent perform did not extend twice
      expect((await sub(f.storeId)).period_end.getTime()).toBe(T0 + 35 * DAY_MS);
    });
    it('unknown transaction -> -31003; cancelled transaction -> -31008', async () => {
      const f = await fresh();
      expect(errCode(await rpc('PerformTransaction', { id: 'nope' }))).toBe(-31003);
      const id = `p2${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      result(await rpc('CancelTransaction', { id, reason: 3 }, T0 + 10));
      expect(errCode(await rpc('PerformTransaction', { id }, T0 + 20))).toBe(-31008);
    });
    it('a transaction older than 12h is cancelled instead of performed (-31008)', async () => {
      const f = await fresh();
      const id = `p3${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      expect(errCode(await rpc('PerformTransaction', { id }, T0 + PAYME_TIMEOUT_MS + 1))).toBe(-31008);
      expect(result(await rpc('CheckTransaction', { id }))).toMatchObject({ state: -1, reason: 4 });
      expect((await invoice(f.invoice.id)).status).toBe('PENDING');
    });
    it('an expired and restricted store is unlocked by the payment; a MANUAL restriction is not', async () => {
      const expired = await fresh(-3, 'EXPIRED');
      await bypass(() => ds.getRepository(Store).update(expired.storeId, { access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED', restricted_at: new Date(T0) }));
      const manual = await fresh(-3, 'EXPIRED');
      await bypass(() => ds.getRepository(Store).update(manual.storeId, { access_restricted: true, restricted_reason: 'MANUAL', restricted_at: new Date(T0) }));

      for (const [f, tag] of [[expired, 'u1'], [manual, 'u2']] as const) {
        const id = `${tag}${SUFFIX}`.slice(0, 24);
        result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
        result(await rpc('PerformTransaction', { id }, T0 + 1));
      }
      expect((await store(expired.storeId)).access_restricted).toBe(false);
      const manualSub = await sub(manual.storeId);
      expect(manualSub.status).toBe('ACTIVE');
      expect(manualSub.period_end.getTime()).toBe(T0 + 1 + 30 * DAY_MS);
      expect((await store(manual.storeId)).access_restricted).toBe(true);
    });
    it('writes PAYME_* and SUBSCRIPTION_PAID audit rows without card data', async () => {
      const f = await fresh();
      const id = `a1${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      result(await rpc('PerformTransaction', { id }, T0 + 1));
      const actions = (await bypass(() => ds.getRepository(AuditLog).find({ where: { store_id: f.storeId } }))).map((a) => a.action).sort();
      expect(actions).toEqual(['PAYME_CREATE', 'PAYME_PERFORM', 'SUBSCRIPTION_PAID']);
    });
  });

  describe('CancelTransaction', () => {
    it('state 1 -> -1 with the reason, idempotent', async () => {
      const f = await fresh();
      const id = `x1${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      const cancelled = result(await rpc('CancelTransaction', { id, reason: 1 }, T0 + 50));
      expect(cancelled).toMatchObject({ state: -1, cancel_time: T0 + 50 });
      expect(result(await rpc('CancelTransaction', { id, reason: 1 }, T0 + 9000)).cancel_time).toBe(T0 + 50);
      expect((await invoice(f.invoice.id)).status).toBe('PENDING');
    });
    it('state 2 (refund) -> -2, reverts the subscription and cancels the invoice', async () => {
      const f = await fresh(5);
      const id = `x2${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      result(await rpc('PerformTransaction', { id }, T0 + 1));
      const refunded = result(await rpc('CancelTransaction', { id, reason: 5 }, T0 + 1000));
      expect(refunded).toMatchObject({ state: -2, cancel_time: T0 + 1000 });
      expect((await sub(f.storeId)).period_end.getTime()).toBe(T0 + 5 * DAY_MS);
      expect((await invoice(f.invoice.id)).status).toBe('CANCELLED');
      expect(result(await rpc('CancelTransaction', { id }, T0 + 5000)).state).toBe(-2);
      expect(result(await rpc('CheckTransaction', { id }))).toMatchObject({ state: -2, reason: 5 });
    });
    it('a refund that reverts into the past re-expires and restricts the store', async () => {
      const f = await fresh(-1, 'EXPIRED');
      const id = `x3${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      result(await rpc('PerformTransaction', { id }, T0 + 1));
      result(await rpc('CancelTransaction', { id, reason: 5 }, T0 + 2000));
      expect((await sub(f.storeId)).status).toBe('EXPIRED');
      const s = await store(f.storeId);
      expect(s).toMatchObject({ access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED' });
    });
    it('a refund after the paid period was consumed is refused (-31007) and changes nothing', async () => {
      const f = await fresh(-1, 'EXPIRED');
      const id = `x4${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      result(await rpc('PerformTransaction', { id }, T0 + 1));
      const late = T0 + 3 * DAY_MS;
      expect(errCode(await rpc('CancelTransaction', { id, reason: 5 }, late))).toBe(-31007);
      expect(result(await rpc('CheckTransaction', { id })).state).toBe(2);
      expect((await invoice(f.invoice.id)).status).toBe('PAID');
    });
    it('unknown transaction -> -31003', async () => {
      expect(errCode(await rpc('CancelTransaction', { id: 'missing', reason: 1 }))).toBe(-31003);
    });
    it('refund policy: stacked A then B — A refundable while unused (shrinks by A days, tariff kept); B restores the snapshot', async () => {
      const f = await fresh(5);
      const tariff2 = await createTariff(ds, `psvc2${SUFFIX}${seq}`, { price: 500000, period_days: 30 });
      try {
        const second = await createInvoice(ds, f.storeId, tariff2);
        const idA = `m5a${SUFFIX}`.slice(0, 24);
        const idB = `m5b${SUFFIX}`.slice(0, 24);
        result(await rpc('CreateTransaction', { id: idA, time: T0, amount: f.tiyin, account: f.account }, T0));
        result(await rpc('PerformTransaction', { id: idA }, T0 + 1));
        result(await rpc('CreateTransaction', { id: idB, time: T0, amount: 50_000_000, account: { invoice_id: String(second.id) } }, T0 + 2));
        result(await rpc('PerformTransaction', { id: idB }, T0 + 3));
        expect((await sub(f.storeId)).tariff_id).toBe(tariff2.id);
        expect((await sub(f.storeId)).period_end.getTime()).toBe(T0 + 65 * DAY_MS);

        // A is not the latest: only the period shrinks by its days, the current (B's) tariff stays.
        expect(result(await rpc('CancelTransaction', { id: idA, reason: 5 }, T0 + 10)).state).toBe(-2);
        const afterA = await sub(f.storeId);
        expect(afterA.tariff_id).toBe(tariff2.id);
        expect(afterA.period_end.getTime()).toBe(T0 + 35 * DAY_MS);
        expect((await invoice(f.invoice.id)).status).toBe('CANCELLED');

        // B is the latest paid one and still has its own tariff: the snapshot restores tariff + status.
        expect(result(await rpc('CancelTransaction', { id: idB, reason: 5 }, T0 + 20)).state).toBe(-2);
        const afterB = await sub(f.storeId);
        expect(afterB.tariff_id).toBe(tariff.id);
        expect(afterB.status).toBe('ACTIVE');
        expect(afterB.period_end.getTime()).toBe(T0 + 5 * DAY_MS);
      } finally {
        await bypass(async () => {
          await ds.query('DELETE FROM payme_transactions WHERE store_id = $1', [f.storeId]);
          await ds.query('DELETE FROM subscription_invoices WHERE store_id = $1', [f.storeId]);
          await ds.query('UPDATE store_subscriptions SET tariff_id = $1 WHERE store_id = $2', [tariff.id, f.storeId]);
          await ds.query('DELETE FROM tariffs WHERE id = $1', [tariff2.id]);
        });
      }
    });
    it('refund policy: an older invoice whose own block is consumed is refused (-31007) even if a later one exists', async () => {
      const f = await fresh(5);
      const second = await createInvoice(ds, f.storeId, tariff);
      const idA = `m5c${SUFFIX}`.slice(0, 24);
      const idB = `m5d${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id: idA, time: T0, amount: f.tiyin, account: f.account }, T0));
      result(await rpc('PerformTransaction', { id: idA }, T0 + 1));
      result(await rpc('CreateTransaction', { id: idB, time: T0, amount: f.tiyin, account: { invoice_id: String(second.id) } }, T0 + 2));
      result(await rpc('PerformTransaction', { id: idB }, T0 + 3));
      // A's block started at T0+5d (previous end); 6 days later it is consumed (grace 24h), B's (T0+35d) is not.
      const later = T0 + 6 * DAY_MS + 3_600_000 * 2;
      expect(errCode(await rpc('CancelTransaction', { id: idA, reason: 5 }, later))).toBe(-31007);
      expect(result(await rpc('CheckTransaction', { id: idA })).state).toBe(2);
      expect(result(await rpc('CancelTransaction', { id: idB, reason: 5 }, later)).state).toBe(-2);
    });
    it('refund policy: a manual period edit is respected (relative math) and the snapshot is not applied over a changed tariff', async () => {
      const f = await fresh(5);
      const id = `m5e${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      result(await rpc('PerformTransaction', { id }, T0 + 1));
      // The superadmin adds 10 manual days after the payment.
      await bypass(() => ds.query("UPDATE store_subscriptions SET period_end = period_end + interval '10 day' WHERE store_id = $1", [f.storeId]));
      result(await rpc('CancelTransaction', { id, reason: 5 }, T0 + 1000));
      expect((await sub(f.storeId)).period_end.getTime()).toBe(T0 + 15 * DAY_MS);
    });
    it('refund policy: the configured grace is honoured (0 hours refuses almost immediately)', async () => {
      const strict = new PaymeService(ds, new PaymeSettingsService({
        get: () => paymeConfigFromEnv({ PAYME_TEST_KEY: KEY, SUBSCRIPTION_REFUND_GRACE_HOURS: '0' }),
      } as unknown as ConfigService));
      const f = await fresh(-1, 'EXPIRED');
      const id = `m5f${SUFFIX}`.slice(0, 24);
      const call = (method: string, params: Record<string, unknown>, now: number) =>
        strict.handle({ jsonrpc: '2.0', id: 1, method, params }, AUTH, now);
      result(await call('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      result(await call('PerformTransaction', { id }, T0));
      expect(errCode(await call('CancelTransaction', { id, reason: 5 }, T0 + 1000))).toBe(-31007);
      expect(result(await call('CancelTransaction', { id, reason: 5 }, T0)).state).toBe(-2);
    });
  });

  describe('CheckTransaction / GetStatement', () => {
    it('CheckTransaction reports times and a null reason for a live transaction', async () => {
      const f = await fresh();
      const id = `k1${SUFFIX}`.slice(0, 24);
      const created = result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      expect(result(await rpc('CheckTransaction', { id }))).toEqual({
        create_time: T0, perform_time: 0, cancel_time: 0, transaction: created.transaction, state: 1, reason: null,
      });
      expect(errCode(await rpc('CheckTransaction', { id: 'zzz' }))).toBe(-31003);
    });
    it('GetStatement returns create_time in [from, to], ascending', async () => {
      const a = await fresh();
      const b = await fresh();
      const base = T0 + 400 * DAY_MS; // far from the other tests
      const idA = `s1${SUFFIX}`.slice(0, 24);
      const idB = `s2${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id: idB, time: base, amount: b.tiyin, account: b.account }, base + 2000));
      result(await rpc('CreateTransaction', { id: idA, time: base, amount: a.tiyin, account: a.account }, base + 1000));
      const statement = result(await rpc('GetStatement', { from: base, to: base + 2000 }));
      expect(statement.transactions.map((t: { id: string }) => t.id)).toEqual([idA, idB]);
      expect(statement.transactions[0]).toMatchObject({ amount: a.tiyin, account: a.account, state: 1, reason: null });
      expect(result(await rpc('GetStatement', { from: base + 1500, to: base + 1999 })).transactions).toEqual([]);
    });
  });

  describe('concurrency', () => {
    it('parallel CreateTransaction with the same Payme id yields one row', async () => {
      const f = await fresh();
      const params = { id: `q1${SUFFIX}`.slice(0, 24), time: T0, amount: f.tiyin, account: f.account };
      const results = await Promise.all([1, 2, 3, 4].map(() => rpc('CreateTransaction', params, T0)));
      for (const r of results) expect(result(r).state).toBe(1);
      expect(await bypass(() => ds.getRepository(PaymeTransaction).countBy({ invoice_id: f.invoice.id }))).toBe(1);
    });
    it('parallel PerformTransaction extends the subscription exactly once', async () => {
      const f = await fresh(5);
      const id = `q2${SUFFIX}`.slice(0, 24);
      result(await rpc('CreateTransaction', { id, time: T0, amount: f.tiyin, account: f.account }, T0));
      const results = await Promise.all([1, 2, 3].map(() => rpc('PerformTransaction', { id }, T0 + 10)));
      for (const r of results) expect(result(r).state).toBe(2);
      expect((await sub(f.storeId)).period_end.getTime()).toBe(T0 + 35 * DAY_MS);
    });
    it('H1: Create racing Perform / Cancel on one invoice never deadlocks (single lock order)', async () => {
      for (let round = 0; round < 8; round += 1) {
        const f = await fresh(5);
        const first = `h1a${round}${SUFFIX}`.slice(0, 24);
        const second = `h1b${round}${SUFFIX}`.slice(0, 24);
        const third = `h1c${round}${SUFFIX}`.slice(0, 24);
        result(await rpc('CreateTransaction', { id: first, time: T0, amount: f.tiyin, account: f.account }, T0));
        // Every call is awaited with allSettled: a 40P01 deadlock would surface as a rejection.
        const settled = await Promise.allSettled([
          rpc('PerformTransaction', { id: first }, T0 + 10),
          rpc('CancelTransaction', { id: first, reason: 1 }, T0 + 10),
          rpc('CreateTransaction', { id: second, time: T0, amount: f.tiyin, account: f.account }, T0 + 10),
          rpc('CreateTransaction', { id: third, time: T0, amount: f.tiyin, account: f.account }, T0 + 10),
          rpc('CreateTransaction', { id: first, time: T0, amount: f.tiyin, account: f.account }, T0 + 10),
        ]);
        for (const outcome of settled) {
          expect(outcome.status).toBe('fulfilled');
          // -32400 is what a deadlock (40P01) turns into: it must never happen.
          if (outcome.status === 'fulfilled') expect(errCode(outcome.value)).not.toBe(-32400);
        }
        // At most one transaction of the invoice may be live or paid at the end.
        const rows = await bypass(() => ds.getRepository(PaymeTransaction).findBy({ invoice_id: f.invoice.id }));
        expect(rows.filter((r) => r.state === 1 || r.state === 2).length).toBeLessThanOrEqual(1);
      }
    });
  });
});
