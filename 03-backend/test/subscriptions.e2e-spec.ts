/**
 * ADR-15/16 (e2e) — tariffs, subscriptions, access restriction (402), tariff limits and the Payme
 * Merchant API over real HTTP (`POST /api/v1/payme`) against `binokor_test`.
 * Payme credentials are test-only values injected into `process.env` before the app is built;
 * the Subscribe API transport is replaced by a fake that never touches the network.
 */
import { Test } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PAYME_KEY = `e2e-test-key-${Date.now()}`;
process.env.PAYME_MODE = 'test';
// Each fixture store logs in once; keep the shared-IP login throttle out of the way.
process.env.AUTH_THROTTLE_LIMIT = '10000';
process.env.PAYME_TEST_KEY = PAYME_KEY;
process.env.PAYME_MERCHANT_ID = 'e2e-merchant';
process.env.PAYME_RETURN_URL = 'https://app.example.test/subscription';
process.env.PAYME_SUBSCRIBE_ID = 'e2e-sub-id';
process.env.PAYME_SUBSCRIBE_KEY = 'e2e-sub-key';
process.env.PAYME_IKPU_CODE = '10305001001000000';
process.env.PAYME_PACKAGE_CODE = '123456';

const { AppModule } = await import('../src/app.module.js');
const { PAYME_FETCH } = await import('../src/modules/payme/payme-subscribe.client.js');
const { runSubscriptionExpiry } = await import('../src/database/subscription-expiry.js');
const { AuditLog, Store, StoreSubscription, SubscriptionInvoice, User, UserRole } = await import('../src/database/entities/index.js');
const { runWithTenantContext } = await import('../src/common/tenancy/tenant-context.js');
const { createSuperadminSession, deleteSuperadminSession } = await import('./helpers/roles.js');
const { createSessionForStore } = await import('./fixtures/two-store.fixture.js');
const { createCategory, createUnit } = await import('./helpers/fixtures.js');
import type { RoleSession } from './helpers/roles.js';
import type { StoreSession } from './fixtures/two-store.fixture.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const bypass = <T>(fn: () => Promise<T>) => runWithTenantContext({ storeId: null, bypass: true }, fn);
const PAYME_AUTH = `Basic ${Buffer.from(`Paycom:${PAYME_KEY}`).toString('base64')}`;

describe('ADR-15/16 — subscriptions, restriction and Payme (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let sa: RoleSession;
  const storeIds: number[] = [];
  const tariffIds: number[] = [];
  const userIds: number[] = [];
  const cardNumbersSeen: string[] = [];

  const server = () => app.getHttpServer();
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  /** Fake Subscribe API: emulates Payme, including the Merchant API callbacks of `receipts.pay`. */
  const fakePayme = async (_url: string, init: { headers: Record<string, string>; body: string }) => {
    const { method, params } = JSON.parse(init.body) as { method: string; params: Record<string, any> };
    const reply = (result: unknown) => ({ ok: true, status: 200, json: async () => ({ result }) });
    if (method === 'cards.create') {
      cardNumbersSeen.push(params.card.number);
      return reply({ card: { number: '860006******6311', expire: params.card.expire, token: 'fake-token', recurrent: true, verify: false } });
    }
    if (method === 'cards.get_verify_code') return reply({ sent: true, phone: '99890*****31', wait: 60000 });
    if (method === 'cards.verify') return reply({ card: { number: '860006******6311', expire: '0399', token: params.token, recurrent: true, verify: true } });
    if (method === 'receipts.create') {
      return reply({ receipt: { _id: `rcp-${params.account.invoice_id}-${params.amount}` } });
    }
    if (method === 'receipts.pay') {
      const [, invoiceId, amount] = (params.id as string).split('-');
      const account = { invoice_id: invoiceId };
      const call = (m: string, p: object) =>
        request(server()).post('/api/v1/payme').set('Authorization', PAYME_AUTH).send({ id: 1, method: m, params: p });
      const txId = `fake${Date.now()}${invoiceId}`.slice(0, 24);
      await call('CheckPerformTransaction', { amount: Number(amount), account });
      await call('CreateTransaction', { id: txId, time: Date.now(), amount: Number(amount), account });
      await call('PerformTransaction', { id: txId });
      return reply({ receipt: { state: 4 } });
    }
    return { ok: true, status: 200, json: async () => ({ error: { code: -32601, message: 'unknown' } }) };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PAYME_FETCH).useValue(fakePayme)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    ds = app.get(DataSource);
    sa = await createSuperadminSession(app, ds, SUFFIX);
  }, 120_000);

  afterAll(async () => {
    await bypass(async () => {
      for (const id of storeIds) {
        for (const table of ['payme_transactions', 'subscription_invoices', 'store_subscriptions', 'stock', 'stock_movements', 'products', 'categories', 'warehouses']) {
          await ds.query(`DELETE FROM ${table} WHERE store_id = $1`, [id]).catch(() => undefined);
        }
      }
      if (userIds.length) await ds.getRepository(User).delete(userIds);
      for (const id of storeIds) {
        await ds.getRepository(AuditLog).delete({ store_id: id }).catch(() => undefined);
        await ds.getRepository(Store).delete(id).catch(() => undefined);
      }
      if (tariffIds.length) await ds.query('DELETE FROM tariffs WHERE id = ANY($1::int[])', [tariffIds]).catch(() => undefined);
    });
    await deleteSuperadminSession(ds, sa);
    await app.close();
  }, 120_000);

  async function createTariffApi(extra: Record<string, unknown> = {}) {
    const code = `e2e-${Math.random().toString(36).slice(2, 8)}-${SUFFIX}`.slice(0, 50);
    const res = await request(server()).post('/api/v1/superadmin/tariffs').set(as(sa.token))
      .send({ code, name: `E2E tarif ${code}`, price: 150000, period_days: 30, ...extra }).expect(201);
    tariffIds.push(res.body.data.id);
    return res.body.data as { id: number; code: string; price: number; period_days: number };
  }

  async function newStore(tag: string, role: (typeof UserRole)[keyof typeof UserRole] = UserRole.ADMIN): Promise<{ storeId: number; admin: StoreSession }> {
    const res = await request(server()).post('/api/v1/superadmin/stores').set(as(sa.token)).send({ name: `SUB ${tag} ${SUFFIX}` }).expect(201);
    const storeId = res.body.data.id as number;
    storeIds.push(storeId);
    const admin = await createSessionForStore(app, ds, storeId, role, `${tag}-${SUFFIX}`);
    userIds.push(admin.id);
    return { storeId, admin };
  }

  const payme = (method: string, params: object, auth: string | null = PAYME_AUTH, id: number | string = 1) => {
    const r = request(server()).post('/api/v1/payme');
    if (auth) r.set('Authorization', auth);
    return r.send({ jsonrpc: '2.0', id, method, params });
  };

  async function createInvoice(token: string, tariffId: number) {
    const res = await request(server()).post('/api/v1/subscription/invoices').set(as(token)).send({ tariff_id: tariffId }).expect(201);
    return res.body.data as { id: number; amount: number; status: string; checkout_url: string; period_days: number };
  }

  // ------------------------------------------------------------------------------------------
  describe('superadmin tariffs (CRUD)', () => {
    it('creates, reads, edits (code immutable, null = unlimited) and deactivates a tariff; never deletes', async () => {
      const t = await createTariffApi({ max_users: 3, features: { abc: true } });
      const got = await request(server()).get(`/api/v1/superadmin/tariffs/${t.id}`).set(as(sa.token)).expect(200);
      expect(got.body.data).toMatchObject({ id: t.id, code: t.code, price: 150000, period_days: 30, trial_days: 0, max_users: 3, max_products: null, is_active: true, subscriptions_count: 0 });

      const patched = await request(server()).patch(`/api/v1/superadmin/tariffs/${t.id}`).set(as(sa.token))
        .send({ name: 'Yangi nom', price: 199000.5, max_users: null, max_products: 10 }).expect(200);
      expect(patched.body.data).toMatchObject({ name: 'Yangi nom', price: 199000.5, max_users: null, max_products: 10, code: t.code });

      await request(server()).patch(`/api/v1/superadmin/tariffs/${t.id}`).set(as(sa.token)).send({ code: 'other' }).expect(400);

      const off = await request(server()).patch(`/api/v1/superadmin/tariffs/${t.id}/active`).set(as(sa.token)).send({ is_active: false }).expect(200);
      expect(off.body.data.is_active).toBe(false);
      await request(server()).delete(`/api/v1/superadmin/tariffs/${t.id}`).set(as(sa.token)).expect(404);

      const list = await request(server()).get('/api/v1/superadmin/tariffs?isActive=false&limit=200').set(as(sa.token)).expect(200);
      expect(list.body.data.map((x: { id: number }) => x.id)).toContain(t.id);
      expect(list.body.meta).toMatchObject({ page: 1 });
    });

    it('validates input and rejects a duplicate code (409)', async () => {
      const t = await createTariffApi();
      await request(server()).post('/api/v1/superadmin/tariffs').set(as(sa.token)).send({ code: t.code, name: 'dup', price: 1, period_days: 30 }).expect(409);
      await request(server()).post('/api/v1/superadmin/tariffs').set(as(sa.token)).send({ code: 'BAD CODE', name: 'x', price: 1, period_days: 30 }).expect(400);
      await request(server()).post('/api/v1/superadmin/tariffs').set(as(sa.token)).send({ code: `neg-${SUFFIX}`.slice(0, 30), name: 'x', price: -1, period_days: 30 }).expect(400);
      await request(server()).post('/api/v1/superadmin/tariffs').set(as(sa.token)).send({ code: `zero-${SUFFIX}`.slice(0, 30), name: 'x', price: 1, period_days: 0 }).expect(400);
      await request(server()).get('/api/v1/superadmin/tariffs/999999999').set(as(sa.token)).expect(404);
    });

    it('is closed to store roles and anonymous callers', async () => {
      const { admin } = await newStore('perm');
      await request(server()).get('/api/v1/superadmin/tariffs').set(as(admin.token)).expect(403);
      await request(server()).get('/api/v1/superadmin/subscriptions').set(as(admin.token)).expect(403);
      await request(server()).get('/api/v1/superadmin/payments').set(as(admin.token)).expect(403);
      await request(server()).get('/api/v1/superadmin/tariffs').expect(401);
    });
  });

  // ------------------------------------------------------------------------------------------
  describe('store subscription, assignment and RLS isolation', () => {
    it('a new store starts on the default trial tariff; GET /subscription has the documented shape', async () => {
      const { admin, storeId } = await newStore('trial');
      const res = await request(server()).get('/api/v1/subscription').set(as(admin.token)).expect(200);
      expect(res.body.data).toMatchObject({
        store_id: storeId, status: 'TRIAL', access_restricted: false, restricted_reason: null,
        tariff: { code: 'trial', price: 0, period_days: 30 },
        limits: { max_users: null, max_warehouses: null, max_products: null },
        usage: { users: 1, warehouses: 0, products: 0 },
      });
      expect(res.body.data.days_left).toBeGreaterThanOrEqual(29);
      expect(res.body.data.days_left).toBeLessThanOrEqual(30);
    });

    it('SUPERADMIN assigns a tariff/period/status; the list filters by status and shows days_left', async () => {
      const t = await createTariffApi();
      const { storeId } = await newStore('assign');
      const end = new Date(Date.now() + 10 * 86_400_000).toISOString();
      const res = await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token))
        .send({ tariff_id: t.id, period_end: end, status: 'ACTIVE' }).expect(200);
      expect(res.body.data).toMatchObject({ store_id: storeId, status: 'ACTIVE', tariff_id: t.id, tariff: { code: t.code }, days_left: 10 });
      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token)).send({}).expect(400);
      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token)).send({ tariff_id: 999999999 }).expect(404);

      const list = await request(server()).get(`/api/v1/superadmin/subscriptions?status=ACTIVE&search=SUB%20assign%20${SUFFIX}`).set(as(sa.token)).expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).toMatchObject({ store_id: storeId, tariff_code: t.code, status: 'ACTIVE', days_left: 10, access_restricted: false });
      const none = await request(server()).get(`/api/v1/superadmin/subscriptions?status=EXPIRED&search=SUB%20assign%20${SUFFIX}`).set(as(sa.token)).expect(200);
      expect(none.body.data).toHaveLength(0);

      const detail = await request(server()).get(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token)).expect(200);
      expect(detail.body.data).toMatchObject({ store_id: storeId, status: 'ACTIVE', usage: { users: 1 } });
    });

    it('stores never see each other\'s subscription or invoices (HTTP and database policy level)', async () => {
      const t = await createTariffApi();
      const a = await newStore('rlsa');
      const b = await newStore('rlsb');
      const inv = await createInvoice(a.admin.token, t.id);

      const mine = await request(server()).get('/api/v1/subscription/invoices').set(as(a.admin.token)).expect(200);
      expect(mine.body.data.map((i: { id: number }) => i.id)).toEqual([inv.id]);
      const theirs = await request(server()).get('/api/v1/subscription/invoices').set(as(b.admin.token)).expect(200);
      expect(theirs.body.data).toEqual([]);
      expect((await request(server()).get('/api/v1/subscription').set(as(b.admin.token)).expect(200)).body.data.store_id).toBe(b.storeId);
      // B cannot pay A's invoice
      await request(server()).post(`/api/v1/subscription/invoices/${inv.id}/pay-by-card`).set(as(b.admin.token)).send({ token: 'x' }).expect(404);

      // The policy itself: as the restricted application role, store B's context sees none of A's rows.
      const qr = ds.createQueryRunner();
      await qr.connect();
      try {
        const roleExists = (await qr.query("SELECT 1 FROM pg_roles WHERE rolname = 'binokor_app'")).length > 0;
        if (roleExists) {
          await qr.startTransaction();
          await qr.query('SET LOCAL ROLE binokor_app');
          for (const table of ['subscription_invoices', 'store_subscriptions', 'payme_transactions']) {
            await qr.query("SELECT set_config('app.bypass_rls', 'off', true), set_config('app.current_store_id', $1, true)", [String(b.storeId)]);
            const rows = await qr.query(`SELECT count(*)::int AS c FROM ${table} WHERE store_id = $1`, [a.storeId]);
            expect(rows[0].c, table).toBe(0);
          }
          await qr.query("SELECT set_config('app.current_store_id', $1, true)", [String(a.storeId)]);
          expect((await qr.query('SELECT count(*)::int AS c FROM subscription_invoices WHERE store_id = $1', [a.storeId]))[0].c).toBe(1);
          await qr.rollbackTransaction();
        }
      } finally {
        await qr.release();
      }
    });

    it('permissions: MENEJER reads but cannot pay; SOTUVCHI/OMBORCHI have no access', async () => {
      const t = await createTariffApi();
      const { storeId } = await newStore('roles');
      const sessions: Record<string, StoreSession> = {};
      for (const role of [UserRole.MENEJER, UserRole.SOTUVCHI, UserRole.OMBORCHI]) {
        sessions[role] = await createSessionForStore(app, ds, storeId, role, `roles-${role.toLowerCase()}-${SUFFIX}`);
        userIds.push(sessions[role]!.id);
      }
      await request(server()).get('/api/v1/subscription').set(as(sessions[UserRole.MENEJER]!.token)).expect(200);
      await request(server()).post('/api/v1/subscription/invoices').set(as(sessions[UserRole.MENEJER]!.token)).send({ tariff_id: t.id }).expect(403);
      await request(server()).get('/api/v1/subscription').set(as(sessions[UserRole.SOTUVCHI]!.token)).expect(403);
      await request(server()).get('/api/v1/subscription/tariffs').set(as(sessions[UserRole.OMBORCHI]!.token)).expect(403);
    });

    it('GET /subscription/tariffs lists active tariffs only; invoices need a priced tariff', async () => {
      const active = await createTariffApi();
      const inactive = await createTariffApi();
      await request(server()).patch(`/api/v1/superadmin/tariffs/${inactive.id}/active`).set(as(sa.token)).send({ is_active: false }).expect(200);
      const { admin } = await newStore('tariffs');
      const res = await request(server()).get('/api/v1/subscription/tariffs').set(as(admin.token)).expect(200);
      const ids = res.body.data.map((x: { id: number }) => x.id);
      expect(ids).toContain(active.id);
      expect(ids).not.toContain(inactive.id);

      await request(server()).post('/api/v1/subscription/invoices').set(as(admin.token)).send({ tariff_id: inactive.id }).expect(404);
      const trial = res.body.data.find((x: { code: string }) => x.code === 'trial');
      await request(server()).post('/api/v1/subscription/invoices').set(as(admin.token)).send({ tariff_id: trial.id }).expect(400);
    });

    it('creates a PENDING invoice with the exact checkout url', async () => {
      const t = await createTariffApi({ price: 299000 });
      const { admin } = await newStore('invoice');
      const inv = await createInvoice(admin.token, t.id);
      expect(inv).toMatchObject({ amount: 299000, status: 'PENDING', period_days: 30 });
      expect(inv.checkout_url.startsWith('https://test.paycom.uz/')).toBe(true);
      const decoded = Buffer.from(inv.checkout_url.split('/').pop()!, 'base64').toString('utf8');
      expect(decoded).toBe(`m=e2e-merchant;ac.invoice_id=${inv.id};a=29900000;l=uz;c=https://app.example.test/subscription`);
    });
  });

  // ------------------------------------------------------------------------------------------
  describe('Payme Merchant API over HTTP', () => {
    it('wrong/missing Basic auth -> HTTP 200 with JSON-RPC -32504; the raw body has no envelope', async () => {
      const bad = await payme('CheckTransaction', { id: 'x' }, `Basic ${Buffer.from('Paycom:wrong').toString('base64')}`, 'abc').expect(200);
      expect(bad.body).toMatchObject({ jsonrpc: '2.0', id: 'abc', error: { code: -32504 } });
      expect(bad.body.data).toBeUndefined();
      const none = await payme('CheckTransaction', { id: 'x' }, null).expect(200);
      expect(none.body.error.code).toBe(-32504);
    });

    it('protocol errors: GET -> -32300, broken JSON -> -32700, unknown method -> -32601', async () => {
      const get = await request(server()).get('/api/v1/payme').expect(200);
      expect(get.body.error.code).toBe(-32300);
      const broken = await request(server()).post('/api/v1/payme').set('Authorization', PAYME_AUTH)
        .set('Content-Type', 'application/json').send('{"id": 1, "method": ').expect(200);
      expect(broken.body.error.code).toBe(-32700);
      const unknown = await payme('NoSuchMethod', {}).expect(200);
      expect(unknown.body.error).toMatchObject({ code: -32601, data: 'NoSuchMethod' });
    });

    it('full flow: Check -> Create -> Perform -> Check -> Cancel (refund), with the subscription following', async () => {
      const t = await createTariffApi({ price: 199000 });
      const { admin, storeId } = await newStore('flow');
      const inv = await createInvoice(admin.token, t.id);
      const account = { invoice_id: String(inv.id) };
      const amount = 19_900_000;
      const txId = `e2e${Date.now()}${inv.id}`.slice(0, 24);

      const check = await payme('CheckPerformTransaction', { amount, account }).expect(200);
      expect(check.body.result).toMatchObject({
        allow: true,
        detail: { receipt_type: 0, items: [{ price: amount, count: 1, code: '10305001001000000', package_code: '123456', vat_percent: 0 }] },
      });
      expect((await payme('CheckPerformTransaction', { amount: amount + 1, account }).expect(200)).body.error.code).toBe(-31001);
      expect((await payme('CheckPerformTransaction', { amount, account: { invoice_id: '999999999' } }).expect(200)).body.error).toMatchObject({ code: -31050, data: 'invoice_id' });

      const now = Date.now();
      const created = await payme('CreateTransaction', { id: txId, time: now, amount, account }).expect(200);
      expect(created.body.result).toMatchObject({ state: 1 });
      expect(typeof created.body.result.transaction).toBe('string');
      const again = await payme('CreateTransaction', { id: txId, time: now, amount, account }).expect(200);
      expect(again.body.result).toEqual(created.body.result);

      const before = await request(server()).get('/api/v1/subscription').set(as(admin.token)).expect(200);
      const performed = await payme('PerformTransaction', { id: txId }).expect(200);
      expect(performed.body.result).toMatchObject({ state: 2, transaction: created.body.result.transaction });
      expect(performed.body.result.perform_time).toBeGreaterThan(0);

      const status = await payme('CheckTransaction', { id: txId }).expect(200);
      expect(status.body.result).toMatchObject({ state: 2, reason: null, cancel_time: 0, transaction: created.body.result.transaction });

      const afterPay = await request(server()).get('/api/v1/subscription').set(as(admin.token)).expect(200);
      expect(afterPay.body.data).toMatchObject({ status: 'ACTIVE', tariff: { id: t.id } });
      expect(afterPay.body.data.days_left).toBeGreaterThanOrEqual(before.body.data.days_left + 29);
      const invoices = await request(server()).get('/api/v1/subscription/invoices').set(as(admin.token)).expect(200);
      expect(invoices.body.data[0]).toMatchObject({ id: inv.id, status: 'PAID', checkout_url: null });
      expect(invoices.body.data[0].paid_at).not.toBeNull();
      // a paid invoice cannot be paid again
      expect((await payme('CheckPerformTransaction', { amount, account }).expect(200)).body.error.code).toBe(-31050);

      const statement = await payme('GetStatement', { from: now - 1000, to: Date.now() + 1000 }).expect(200);
      expect(statement.body.result.transactions.map((x: { id: string }) => x.id)).toContain(txId);

      const refund = await payme('CancelTransaction', { id: txId, reason: 5 }).expect(200);
      expect(refund.body.result).toMatchObject({ state: -2 });
      expect(refund.body.result.cancel_time).toBeGreaterThan(0);
      const afterRefund = await request(server()).get('/api/v1/subscription').set(as(admin.token)).expect(200);
      expect(afterRefund.body.data.days_left).toBe(before.body.data.days_left);
      expect((await payme('CheckTransaction', { id: txId }).expect(200)).body.result).toMatchObject({ state: -2, reason: 5 });

      const audits = await bypass(() => ds.getRepository(AuditLog).find({ where: { store_id: storeId } }));
      const actions = audits.map((a) => a.action);
      expect(actions).toEqual(expect.arrayContaining(['PAYME_CREATE', 'PAYME_PERFORM', 'PAYME_CANCEL', 'SUBSCRIPTION_PAID', 'SUBSCRIPTION_REVERTED']));
      expect(JSON.stringify(audits)).not.toContain(PAYME_KEY);

      const payments = await request(server()).get(`/api/v1/superadmin/payments?store_id=${storeId}`).set(as(sa.token)).expect(200);
      expect(payments.body.data[0]).toMatchObject({ store_id: storeId, invoice_id: inv.id, payme_id: txId, amount: 199000, amount_tiyin: amount, state: -2 });
    });
  });

  // ------------------------------------------------------------------------------------------
  describe('restriction: expiry job, 402 guard, payment and manual unrestrict', () => {
    it('expired -> job restricts -> 402 on store routes (auth and /subscription stay open) -> Payme payment unrestricts', async () => {
      const t = await createTariffApi({ price: 120000 });
      const { admin, storeId } = await newStore('expire');
      await request(server()).get('/api/v1/units').set(as(admin.token)).expect(200);

      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token))
        .send({ tariff_id: t.id, status: 'ACTIVE', period_end: new Date(Date.now() - 86_400_000).toISOString() }).expect(200);
      expect(await runSubscriptionExpiry(ds, new Date(), { storeIds: [storeId] })).toEqual({ expired: 1, reminded: 0 });
      expect(await runSubscriptionExpiry(ds, new Date(), { storeIds: [storeId] })).toEqual({ expired: 0, reminded: 0 });

      const blocked = await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(402);
      expect(blocked.body).toMatchObject({ statusCode: 402, code: 'SUBSCRIPTION_REQUIRED', error: 'Payment Required' });
      await request(server()).post('/api/v1/warehouses').set(as(admin.token)).send({ name: 'x' }).expect(402);

      // login/profile/subscription remain reachable
      const me = await request(server()).get('/api/v1/auth/me').set(as(admin.token)).expect(200);
      expect(me.body.data.store_restricted).toBe(true);
      const current = await request(server()).get('/api/v1/subscription').set(as(admin.token)).expect(200);
      expect(current.body.data).toMatchObject({ status: 'EXPIRED', access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED', days_left: 0 });
      await request(server()).post('/api/v1/auth/login').send({ email: admin.email, password: 'Parol123!' }).expect(200);
      const inv = await createInvoice(admin.token, t.id);

      const txId = `exp${Date.now()}${inv.id}`.slice(0, 24);
      const amount = 12_000_000;
      const account = { invoice_id: String(inv.id) };
      await payme('CreateTransaction', { id: txId, time: Date.now(), amount, account }).expect(200);
      await payme('PerformTransaction', { id: txId }).expect(200);

      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(200);
      const after = await request(server()).get('/api/v1/subscription').set(as(admin.token)).expect(200);
      expect(after.body.data).toMatchObject({ status: 'ACTIVE', access_restricted: false, restricted_reason: null });
      expect(after.body.data.days_left).toBeGreaterThanOrEqual(29);
    });

    it('SUPERADMIN restricts and unrestricts manually; a payment does not lift a MANUAL restriction', async () => {
      const t = await createTariffApi({ price: 110000 });
      const { admin, storeId } = await newStore('manual');
      const restricted = await request(server()).post(`/api/v1/superadmin/stores/${storeId}/restrict`).set(as(sa.token)).expect(200);
      expect(restricted.body.data).toMatchObject({ id: storeId, store_id: storeId, access_restricted: true, restricted_reason: 'MANUAL' });
      expect(restricted.body.data.restricted_at).not.toBeNull();
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(402);

      const inv = await createInvoice(admin.token, t.id);
      const txId = `man${Date.now()}${inv.id}`.slice(0, 24);
      await payme('CreateTransaction', { id: txId, time: Date.now(), amount: 11_000_000, account: { invoice_id: String(inv.id) } }).expect(200);
      await payme('PerformTransaction', { id: txId }).expect(200);
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(402);

      const open = await request(server()).post(`/api/v1/superadmin/stores/${storeId}/unrestrict`).set(as(sa.token)).expect(200);
      expect(open.body.data).toMatchObject({ access_restricted: false, restricted_reason: null, restricted_at: null });
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(200);

      const actions = (await bypass(() => ds.getRepository(AuditLog).find({ where: { entity: 'superadmin/stores' } })))
        .filter((a) => a.path.includes(`/stores/${storeId}/`)).map((a) => a.action);
      expect(actions).toEqual(expect.arrayContaining(['STORE_RESTRICTED', 'STORE_UNRESTRICTED']));
      await request(server()).post('/api/v1/superadmin/stores/999999999/restrict').set(as(sa.token)).expect(404);
      const outsider = await newStore('nope');
      await request(server()).post(`/api/v1/superadmin/stores/${storeId}/restrict`).set(as(outsider.admin.token)).expect(403);
    });

    it('a restricted store never blocks SUPERADMIN, and extending the period lifts an expiry restriction', async () => {
      const t = await createTariffApi();
      const { admin, storeId } = await newStore('extend');
      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token))
        .send({ tariff_id: t.id, period_end: new Date(Date.now() - 1000).toISOString() }).expect(200);
      await runSubscriptionExpiry(ds, new Date(), { storeIds: [storeId] });
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(402);
      await request(server()).get(`/api/v1/superadmin/stores/${storeId}`).set(as(sa.token)).expect(200);
      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token))
        .send({ status: 'ACTIVE', period_end: new Date(Date.now() + 5 * 86_400_000).toISOString() }).expect(200);
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(200);
    });
  });

  // ------------------------------------------------------------------------------------------
  describe('lazy restriction and unrestrict rule (M1, M2)', () => {
    const past = () => new Date(Date.now() - 86_400_000).toISOString();
    const future = (days = 5) => new Date(Date.now() + days * 86_400_000).toISOString();

    it('M1: a lapsed subscription restricts at once even though the expiry job never ran', async () => {
      const t = await createTariffApi();
      const { admin, storeId } = await newStore('lazy');
      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token))
        .send({ tariff_id: t.id, status: 'ACTIVE', period_end: future() }).expect(200);
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(200);

      // Simulate "cron has not run": the period lapsed in the database, the store flag is still false.
      await bypass(() => ds.query(
        "UPDATE store_subscriptions SET period_end = now() - interval '1 hour' WHERE store_id = $1", [storeId]));
      expect((await bypass(() => ds.getRepository(Store).findOneByOrFail({ id: storeId }))).access_restricted).toBe(false);

      const blocked = await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(402);
      expect(blocked.body.code).toBe('SUBSCRIPTION_REQUIRED');
      const me = await request(server()).get('/api/v1/auth/me').set(as(admin.token)).expect(200);
      expect(me.body.data.store_restricted).toBe(true);
      const current = await request(server()).get('/api/v1/subscription').set(as(admin.token)).expect(200);
      expect(current.body.data).toMatchObject({ access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED' });

      // A non-live status with a future end is restricted too.
      await bypass(() => ds.query(
        "UPDATE store_subscriptions SET status = 'PAST_DUE', period_end = now() + interval '3 day' WHERE store_id = $1", [storeId]));
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(402);

      // The job (now also covering PAST_DUE) writes the real flag and the store stays closed.
      expect((await runSubscriptionExpiry(ds, new Date(), { storeIds: [storeId] })).expired).toBe(1);
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(402);
    });

    it('M1: unrestrict on an expired subscription -> 409 until the period is extended', async () => {
      const t = await createTariffApi();
      const { admin, storeId } = await newStore('unrestrict');
      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token))
        .send({ tariff_id: t.id, period_end: future() }).expect(200);
      await request(server()).post(`/api/v1/superadmin/stores/${storeId}/restrict`).set(as(sa.token)).expect(200);
      await bypass(() => ds.query(
        "UPDATE store_subscriptions SET status = 'EXPIRED', period_end = now() - interval '1 day' WHERE store_id = $1", [storeId]));

      const rejected = await request(server()).post(`/api/v1/superadmin/stores/${storeId}/unrestrict`).set(as(sa.token)).expect(409);
      expect(rejected.body.message).toContain('avval muddatni uzaytiring');
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(402);

      // Extending the period keeps a MANUAL restriction (only an expiry one is lifted) ...
      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token))
        .send({ status: 'ACTIVE', period_end: future(10) }).expect(200);
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(402);
      // ... and now unrestrict is allowed.
      await request(server()).post(`/api/v1/superadmin/stores/${storeId}/unrestrict`).set(as(sa.token)).expect(200);
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(200);
    });

    it('M2: assigning EXPIRED / PAST_DUE / a past end restricts the store immediately', async () => {
      const t = await createTariffApi();
      for (const dto of [
        { status: 'EXPIRED' },
        { status: 'PAST_DUE', period_end: future() },
        { status: 'ACTIVE', period_end: past() },
      ]) {
        const { admin, storeId } = await newStore(`assign${dto.status.toLowerCase()}${dto.period_end ? "t" : "f"}`);
        await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token))
          .send({ tariff_id: t.id, ...dto }).expect(200);
        await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(402);
        const store = await bypass(() => ds.getRepository(Store).findOneByOrFail({ id: storeId }));
        expect(store).toMatchObject({ access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED' });
      }
    });
  });

  // ------------------------------------------------------------------------------------------
  describe('refund policy (Payme CancelTransaction of a performed payment)', () => {
    const DAY = 86_400_000;
    let txSeq = 0;
    const subOf = (storeId: number) => bypass(() => ds.getRepository(StoreSubscription).findOneByOrFail({ store_id: storeId }));
    const invoiceOf = (id: number) => bypass(() => ds.getRepository(SubscriptionInvoice).findOneByOrFail({ id }));

    async function pay(token: string, tariff: { id: number; price: number }) {
      const inv = await createInvoice(token, tariff.id);
      txSeq += 1;
      const id = `rf${Date.now()}${txSeq}`.slice(0, 24);
      const account = { invoice_id: String(inv.id) };
      await payme('CreateTransaction', { id, time: Date.now(), amount: tariff.price * 100, account }).expect(200);
      const done = await payme('PerformTransaction', { id }).expect(200);
      expect(done.body.result.state).toBe(2);
      return { id, invoiceId: inv.id };
    }
    const cancel = (id: string, reason = 5) => payme('CancelTransaction', { id, reason }).expect(200);

    it('single refund within the grace: period shrinks, invoice CANCELLED, repeat Cancel is idempotent', async () => {
      const t = await createTariffApi({ price: 100000 });
      const { admin, storeId } = await newStore('rf1');
      const before = await subOf(storeId);
      const paid = await pay(admin.token, t);
      expect((await subOf(storeId)).period_end.getTime()).toBe(before.period_end.getTime() + 30 * DAY);

      const first = await cancel(paid.id);
      expect(first.body.result).toMatchObject({ state: -2 });
      const after = await subOf(storeId);
      expect(after.period_end.getTime()).toBe(before.period_end.getTime());
      expect((await invoiceOf(paid.invoiceId)).status).toBe('CANCELLED');

      const repeat = await cancel(paid.id);
      expect(repeat.body.result).toEqual(first.body.result);
      expect((await subOf(storeId)).period_end.getTime()).toBe(before.period_end.getTime());
    });

    it('refund after the grace (block already running) -> -31007 and nothing changes', async () => {
      const t = await createTariffApi({ price: 100000 });
      const { admin, storeId } = await newStore('rf2');
      const paid = await pay(admin.token, t);
      // Make the block look 3 days old: payment and previous period end both moved back.
      await bypass(() => ds.query(
        "UPDATE subscription_invoices SET paid_at = now() - interval '3 day', prev_period_end = now() - interval '3 day' WHERE id = $1", [paid.invoiceId]));
      const endBefore = (await subOf(storeId)).period_end.getTime();
      const res = await cancel(paid.id);
      expect(res.body.error.code).toBe(-31007);
      expect((await subOf(storeId)).period_end.getTime()).toBe(endBefore);
      expect((await invoiceOf(paid.invoiceId)).status).toBe('PAID');
    });

    it('stacked A then B: A refundable while unused (tariff kept), B (latest) restores the snapshot; consumed A refused', async () => {
      const t1 = await createTariffApi({ price: 100000 });
      const t2 = await createTariffApi({ price: 200000 });
      const { admin, storeId } = await newStore('rf3');
      const start = await subOf(storeId);
      const trialTariff = start.tariff_id;
      const a = await pay(admin.token, t1);
      const b = await pay(admin.token, t2);
      expect((await subOf(storeId))).toMatchObject({ tariff_id: t2.id });
      expect((await subOf(storeId)).period_end.getTime()).toBe(start.period_end.getTime() + 60 * DAY);

      const refundA = await cancel(a.id);
      expect(refundA.body.result.state).toBe(-2);
      const afterA = await subOf(storeId);
      expect(afterA.tariff_id).toBe(t2.id);
      expect(afterA.period_end.getTime()).toBe(start.period_end.getTime() + 30 * DAY);

      const refundB = await cancel(b.id);
      expect(refundB.body.result.state).toBe(-2);
      const afterB = await subOf(storeId);
      expect(afterB.tariff_id).toBe(t1.id); // B's snapshot (the tariff before B)
      expect(afterB.period_end.getTime()).toBe(start.period_end.getTime());
      expect(trialTariff).not.toBe(t1.id);

      // A second store: A consumed (moved back in time) is refused while B is fine.
      const other = await newStore('rf3b');
      const a2 = await pay(other.admin.token, t1);
      const b2 = await pay(other.admin.token, t2);
      await bypass(() => ds.query(
        "UPDATE subscription_invoices SET paid_at = now() - interval '3 day', prev_period_end = now() - interval '3 day' WHERE id = $1", [a2.invoiceId]));
      expect((await cancel(a2.id)).body.error.code).toBe(-31007);
      expect((await cancel(b2.id)).body.result.state).toBe(-2);
    });

    it('a manual period edit by SUPERADMIN is respected (relative math)', async () => {
      const t = await createTariffApi({ price: 100000 });
      const { admin, storeId } = await newStore('rf4');
      const paid = await pay(admin.token, t);
      const manualEnd = new Date(Date.now() + 100 * DAY);
      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token))
        .send({ period_end: manualEnd.toISOString() }).expect(200);
      await cancel(paid.id);
      expect((await subOf(storeId)).period_end.getTime()).toBe(manualEnd.getTime() - 30 * DAY);
    });

    it('a refund that leaves the subscription not live expires it and restricts the store', async () => {
      const t = await createTariffApi({ price: 100000 });
      const { admin, storeId } = await newStore('rf5');
      const paid = await pay(admin.token, t);
      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token))
        .send({ period_end: new Date(Date.now() + 10 * DAY).toISOString() }).expect(200);
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(200);

      await cancel(paid.id);
      const after = await subOf(storeId);
      expect(after.status).toBe('EXPIRED');
      expect(after.last_reminder_days).toBeNull();
      expect(await bypass(() => ds.getRepository(Store).findOneByOrFail({ id: storeId })))
        .toMatchObject({ access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED' });
      await request(server()).get('/api/v1/categories').set(as(admin.token)).expect(402);

      const audit = await bypass(() => ds.getRepository(AuditLog).find({ where: { store_id: storeId, action: 'SUBSCRIPTION_REVERTED' } }));
      expect(audit).toHaveLength(1);
      expect(JSON.stringify(audit[0]!.new_value)).toContain('"reason":5');
    });
  });

  // ------------------------------------------------------------------------------------------
  describe('card endpoint throttle (L1)', () => {
    it('allows 5 card calls per minute per user and endpoint, then 429', async () => {
      const { admin } = await newStore('cardthr');
      const call = () => request(server()).post('/api/v1/subscription/cards').set(as(admin.token))
        .send({ number: '8600069195406311', expire: '0399' });
      for (let i = 0; i < 5; i += 1) await call().expect(201);
      await call().expect(429);
      // another user is unaffected
      const other = await newStore('cardthr2');
      await request(server()).post('/api/v1/subscription/cards').set(as(other.admin.token))
        .send({ number: '8600069195406311', expire: '0399' }).expect(201);
    });
  });

  // ------------------------------------------------------------------------------------------
  describe('tariff limits on every path (M3)', () => {
    it('parallel creates never overshoot max_products; assignment and reactivation respect max_users', async () => {
      const tiny = await createTariffApi({ max_users: 1, max_warehouses: 1, max_products: 1 });
      const { admin, storeId } = await newStore('m3');
      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token)).send({ tariff_id: tiny.id }).expect(200);

      const unitId = await createUnit(ds, `m3${Date.now() % 100000}`);
      const categoryId = await createCategory(app, admin.token, `m3-${SUFFIX}`);
      const product = (sku: string) => request(server()).post('/api/v1/products').set(as(admin.token))
        .send({ sku, name: sku, category_id: categoryId, unit_id: unitId, purchase_price: 100, sale_price: 200, min_stock: 1 });
      const statuses = (await Promise.all([1, 2, 3, 4].map((n) => product(`M3-${n}-${SUFFIX}`)))).map((r) => r.status);
      expect(statuses.filter((c) => c === 201)).toHaveLength(1);
      expect(statuses.filter((c) => c === 409)).toHaveLength(3);
      const wh = (await Promise.all([1, 2, 3].map((n) =>
        request(server()).post('/api/v1/warehouses').set(as(admin.token)).send({ name: `M3W${n} ${SUFFIX}` })))).map((r) => r.status);
      expect(wh.filter((c) => c === 201)).toHaveLength(1);

      // The ADMIN already fills the single user seat: assigning another active user is refused.
      const created = await request(server()).post('/api/v1/superadmin/users').set(as(sa.token))
        .send({ full_name: 'M3 user', email: `m3user-${SUFFIX}@binokor.uz`, password: 'Parol123!', role: 'SOTUVCHI' }).expect(201);
      const userId = created.body.data.id as number;
      userIds.push(userId);
      const assign = await request(server()).post(`/api/v1/superadmin/users/${userId}/stores`).set(as(sa.token))
        .send({ store_id: storeId }).expect(409);
      expect(assign.body.code).toBe('TARIFF_LIMIT_REACHED');
      // creating a user straight into the full store through the superadmin API is refused as well
      const direct = await request(server()).post('/api/v1/superadmin/users').set(as(sa.token))
        .send({ full_name: 'M3 b', email: `m3b-${SUFFIX}@binokor.uz`, password: 'Parol123!', role: 'SOTUVCHI', store_id: storeId }).expect(409);
      expect(direct.body.code).toBe('TARIFF_LIMIT_REACHED');
      // ... and leaves no orphan user behind.
      expect(await bypass(() => ds.getRepository(User).findOneBy({ email: `m3b-${SUFFIX}@binokor.uz` }))).toBeNull();

      // Reactivation takes a seat: the free-floating user is assigned while inactive (no seat), and
      // activating it afterwards is refused because the single seat is taken.
      await request(server()).patch(`/api/v1/superadmin/users/${userId}`).set(as(sa.token)).send({ is_active: false }).expect(200);
      await request(server()).post(`/api/v1/superadmin/users/${userId}/stores`).set(as(sa.token)).send({ store_id: storeId }).expect(201);
      const react = await request(server()).patch(`/api/v1/superadmin/users/${userId}`).set(as(sa.token)).send({ is_active: true }).expect(409);
      expect(react.body.code).toBe('TARIFF_LIMIT_REACHED');
    });
  });

  // ------------------------------------------------------------------------------------------
  describe('tariff limits (409 TARIFF_LIMIT_REACHED)', () => {
    it('blocks the 2nd product/warehouse/user at max=1 and lifts after a bigger tariff', async () => {
      const small = await createTariffApi({ max_users: 2, max_warehouses: 1, max_products: 1 });
      const big = await createTariffApi();
      const { admin, storeId } = await newStore('limits');
      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token)).send({ tariff_id: small.id }).expect(200);

      const unitId = await createUnit(ds, `lim${Date.now() % 100000}`);
      const categoryId = await createCategory(app, admin.token, `lim-${SUFFIX}`);
      const product = (sku: string) => request(server()).post('/api/v1/products').set(as(admin.token))
        .send({ sku, name: sku, category_id: categoryId, unit_id: unitId, purchase_price: 100, sale_price: 200, min_stock: 1 });
      await product(`LIM-1-${SUFFIX}`).expect(201);
      const blockedProduct = await product(`LIM-2-${SUFFIX}`).expect(409);
      expect(blockedProduct.body).toMatchObject({ statusCode: 409, code: 'TARIFF_LIMIT_REACHED' });

      await request(server()).post('/api/v1/warehouses').set(as(admin.token)).send({ name: `W1 ${SUFFIX}` }).expect(201);
      expect((await request(server()).post('/api/v1/warehouses').set(as(admin.token)).send({ name: `W2 ${SUFFIX}` }).expect(409)).body.code).toBe('TARIFF_LIMIT_REACHED');

      const user = (n: number) => request(server()).post('/api/v1/users').set(as(admin.token))
        .send({ full_name: `Lim ${n}`, email: `lim${n}-${SUFFIX}@binokor.uz`, password: 'Parol123!', role: 'SOTUVCHI' });
      const created = await user(1).expect(201);
      userIds.push(created.body.data.id);
      expect((await user(2).expect(409)).body.code).toBe('TARIFF_LIMIT_REACHED');

      const current = await request(server()).get('/api/v1/subscription').set(as(admin.token)).expect(200);
      expect(current.body.data).toMatchObject({
        limits: { max_users: 2, max_warehouses: 1, max_products: 1 }, usage: { users: 2, warehouses: 1, products: 1 },
      });

      await request(server()).patch(`/api/v1/superadmin/stores/${storeId}/subscription`).set(as(sa.token)).send({ tariff_id: big.id }).expect(200);
      await product(`LIM-3-${SUFFIX}`).expect(201);
    });
  });

  // ------------------------------------------------------------------------------------------
  describe('card payment (Subscribe API, fake transport)', () => {
    it('cards.create -> verify-code -> verify -> pay-by-card pays the invoice; no card data in the audit trail', async () => {
      const t = await createTariffApi({ price: 130000 });
      const { admin, storeId } = await newStore('card');
      const inv = await createInvoice(admin.token, t.id);

      const card = await request(server()).post('/api/v1/subscription/cards').set(as(admin.token))
        .send({ number: '8600069195406311', expire: '0399' }).expect(201);
      expect(card.body.data).toMatchObject({ token: 'fake-token', verify: false });
      await request(server()).post('/api/v1/subscription/cards').set(as(admin.token)).send({ number: '123', expire: '0399' }).expect(400);
      const code = await request(server()).post('/api/v1/subscription/cards/verify-code').set(as(admin.token)).send({ token: 'fake-token' }).expect(200);
      expect(code.body.data).toMatchObject({ sent: true });
      const verified = await request(server()).post('/api/v1/subscription/cards/verify').set(as(admin.token)).send({ token: 'fake-token', code: '666666' }).expect(200);
      expect(verified.body.data.verify).toBe(true);

      const paid = await request(server()).post(`/api/v1/subscription/invoices/${inv.id}/pay-by-card`).set(as(admin.token)).send({ token: 'fake-token' }).expect(200);
      expect(paid.body.data).toMatchObject({ paid: true, invoice: { id: inv.id, status: 'PAID' } });
      expect(cardNumbersSeen).toContain('8600069195406311');

      const stored = await bypass(() => ds.getRepository(SubscriptionInvoice).findOneByOrFail({ id: inv.id }));
      expect(stored.status).toBe('PAID');
      const sub = await bypass(() => ds.getRepository(StoreSubscription).findOneByOrFail({ store_id: storeId }));
      expect(sub.status).toBe('ACTIVE');

      const audits = JSON.stringify(await bypass(() => ds.getRepository(AuditLog).find({ where: { store_id: storeId } })));
      expect(audits).not.toContain('8600069195406311');
      expect(audits).not.toContain('fake-token');
      expect(audits).not.toContain('666666');
      // the card number was only sent to Payme, never kept in any table
      const hits = await ds.query("SELECT count(*)::int AS c FROM audit_logs WHERE summary LIKE '%8600069195406311%' OR new_value::text LIKE '%8600069195406311%'");
      expect(hits[0].c).toBe(0);

      await request(server()).post(`/api/v1/subscription/invoices/${inv.id}/pay-by-card`).set(as(admin.token)).send({ token: 'fake-token' }).expect(400);
    });
  });
});
