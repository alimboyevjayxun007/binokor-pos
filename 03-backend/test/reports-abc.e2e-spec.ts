/**
 * ADR-17 — `GET /reports/abc`: classification over real sales, cancelled
 * orders excluded, role rules (SOTUVCHI/OMBORCHI 403, profit/customer
 * permission gates), validation and store isolation.
 */
import type { INestApplication } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Category, Customer, FiscalReceipt, Order, OrderItem, Payment, Product, StockMovement, Store, User,
  UserRole, Warehouse,
} from '../src/database/entities/index.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';
import { createTestApp } from './helpers/app.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import { createSessionForStore, createStore, type StoreSession } from './fixtures/two-store.fixture.js';
import {
  addStock, createCategory, createCustomer, createOrder, createProduct, createUnit, createWarehouse,
  resolveMainStoreId,
} from './helpers/fixtures.js';

const SUFFIX = `abc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

interface AbcBody {
  dimension: string; metric: string; from: string; to: string; a_share: number; b_share: number; total: number;
  items: { key: string; id: number; name: string; value: number; share_pct: number; cumulative_pct: number; class: string }[];
  summary: Record<'A' | 'B' | 'C', { count: number; value: number; share_pct: number }>;
}

describe('GET /reports/abc (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  let mainStoreId: number;
  let storeBId: number;
  let adminB: StoreSession;
  let categoryId: number;
  let customerId: number;
  let warehouseId: number;
  const productIds: number[] = [];
  const orderIds: number[] = [];
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 29 * 3600_000).toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 19 * 3600_000).toISOString().slice(0, 10);

  const abc = (token: string, query: string) =>
    request(app.getHttpServer()).get(`/api/v1/reports/abc?${query}`).set('Authorization', `Bearer ${token}`);
  const range = `from=${yesterday}&to=${tomorrow}`;

  async function sell(productId: number, amount: number): Promise<number> {
    const order = await createOrder(app, sessions[UserRole.ADMIN].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: productId, quantity: 1, unit_price: amount }],
      payment: { amount, method: 'PLASTIK' },
    });
    orderIds.push(order.id);
    return order.id;
  }

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);
    storeBId = await createStore(dataSource, `E2E ABC do'koni ${SUFFIX}`);
    adminB = await createSessionForStore(app, dataSource, storeBId, UserRole.ADMIN, SUFFIX);
    const adminToken = sessions[UserRole.ADMIN].token;
    categoryId = await createCategory(app, adminToken, SUFFIX);
    const unitId = await createUnit(dataSource, SUFFIX);
    customerId = await createCustomer(app, adminToken, SUFFIX);
    warehouseId = await createWarehouse(dataSource, SUFFIX);
    // Sales 800 / 150 / 50 -> A / B / C (previous cumulative 0 / 80 / 95).
    for (const [i, amount] of [800, 150, 50].entries()) {
      const p = await createProduct(app, adminToken, {
        suffix: `${SUFFIX}-${i}`, categoryId, unitId, purchasePrice: 10, salePrice: amount,
      });
      productIds.push(p.id);
      await addStock(app, adminToken, { productId: p.id, warehouseId, quantity: 5 });
      await sell(p.id, amount);
    }
    // A cancelled sale of the smallest product must not count.
    const cancelled = await sell(productIds[2]!, 5_000);
    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${cancelled}/status`)
      .set('Authorization', `Bearer ${sessions[UserRole.MENEJER].token}`)
      .send({ status: 'BEKOR_QILINGAN' })
      .expect(200);
  }, 90_000);

  afterAll(async () => {
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      if (orderIds.length > 0) {
        await dataSource.getRepository(FiscalReceipt).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Payment).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(OrderItem).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Order).delete(orderIds);
      }
      await dataSource.getRepository(StockMovement).delete({ product_id: In(productIds) });
      await dataSource.getRepository(Product).delete(productIds);
      await dataSource.getRepository(Warehouse).delete(warehouseId);
      await dataSource.getRepository(Customer).delete(customerId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await runWithTenantContext({ storeId: null, bypass: true }, async () => {
      await dataSource.getRepository(User).delete([adminB.id]);
    });
    await dataSource.getRepository(Store).delete(storeBId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  it.each([UserRole.ADMIN, UserRole.MENEJER])('%s — product revenue classified A/B/C, cancelled excluded', async (role) => {
    const res = await abc(sessions[role].token, `dimension=product&metric=revenue&${range}&warehouseId=${warehouseId}`).expect(200);
    const body = res.body.data as AbcBody;
    expect(body).toMatchObject({ dimension: 'product', metric: 'revenue', a_share: 80, b_share: 95, total: 1000 });
    expect(body.items.map((i) => [i.value, i.class])).toEqual([[800, 'A'], [150, 'B'], [50, 'C']]);
    expect(body.items.map((i) => i.cumulative_pct)).toEqual([80, 95, 100]);
    expect(body.summary.A).toEqual({ count: 1, value: 800, share_pct: 80 });
    expect(body.summary.C.count).toBe(1);
  });

  it('profit = revenue - cost (ADMIN has reports.stock)', async () => {
    const body = (await abc(sessions[UserRole.ADMIN].token, `dimension=product&metric=profit&${range}&warehouseId=${warehouseId}`).expect(200)).body.data as AbcBody;
    expect(body.total).toBe(1000 - 30);
    expect(body.items[0]!.value).toBe(790);
  });

  it('category and customer dimensions aggregate the same sales', async () => {
    const cat = (await abc(sessions[UserRole.ADMIN].token, `dimension=category&metric=quantity&${range}&warehouseId=${warehouseId}`).expect(200)).body.data as AbcBody;
    expect(cat.items).toHaveLength(1);
    expect(cat.items[0]!.value).toBe(3);
    const cust = (await abc(sessions[UserRole.ADMIN].token, `dimension=customer&metric=revenue&${range}&warehouseId=${warehouseId}`).expect(200)).body.data as AbcBody;
    expect(cust.items).toHaveLength(1);
    expect(cust.items[0]).toMatchObject({ id: customerId, value: 1000, class: 'A' });
  });

  it('custom thresholds change classes', async () => {
    const body = (await abc(sessions[UserRole.ADMIN].token, `dimension=product&metric=revenue&${range}&warehouseId=${warehouseId}&aShare=50&bShare=90`).expect(200)).body.data as AbcBody;
    expect(body.items.map((i) => i.class)).toEqual(['A', 'B', 'C']);
  });

  it('a range in the past is empty', async () => {
    const body = (await abc(sessions[UserRole.ADMIN].token, 'dimension=product&metric=revenue&from=2000-01-01&to=2000-01-02').expect(200)).body.data as AbcBody;
    expect(body.items).toEqual([]);
    expect(body.total).toBe(0);
  });

  it("another store sees nothing of this store's sales", async () => {
    const body = (await abc(adminB.token, `dimension=product&metric=revenue&${range}`).expect(200)).body.data as AbcBody;
    expect(body.items).toEqual([]);
  });

  it.each([UserRole.SOTUVCHI, UserRole.OMBORCHI])('%s — 403 (no reports.abc)', async (role) => {
    await abc(sessions[role].token, `dimension=product&metric=revenue&${range}`).expect(403);
  });

  it('no token -> 401', async () => {
    await request(app.getHttpServer()).get(`/api/v1/reports/abc?dimension=product&metric=revenue&${range}`).expect(401);
  });

  it.each([
    'dimension=x&metric=revenue&from=2026-01-01&to=2026-01-02',
    'dimension=product&metric=x&from=2026-01-01&to=2026-01-02',
    'dimension=product&metric=revenue&from=2026-01-01',
    'dimension=product&metric=revenue&from=2026-02-01&to=2026-01-01',
    'dimension=product&metric=revenue&from=2026-01-01&to=2026-01-02&aShare=95&bShare=80',
    'dimension=product&metric=revenue&from=2026-01-01&to=2026-01-02&bShare=101',
    // H2 — never a 500: date-times, impossible days and other formats are 400
    'dimension=product&metric=revenue&from=2026-01-01T00:00:00Z&to=2026-01-02',
    'dimension=product&metric=revenue&from=2026-01-01&to=2026-01-02T23:59:59%2B05:00',
    'dimension=product&metric=revenue&from=2026-02-30&to=2026-03-02',
    'dimension=product&metric=revenue&from=2026-13-01&to=2026-12-02',
    'dimension=product&metric=revenue&from=01.01.2026&to=02.01.2026',
    'dimension=product&metric=revenue&from=&to=2026-01-02',
    'dimension=product&metric=revenue&from=2026-1-1&to=2026-1-2',
  ])('invalid query %s -> 400', async (query) => {
    await abc(sessions[UserRole.ADMIN].token, query).expect(400);
  });

  it('keeps today in range (Tashkent day boundaries)', async () => {
    const body = (await abc(sessions[UserRole.ADMIN].token, `dimension=product&metric=revenue&from=${yesterday}&to=${today > tomorrow ? today : tomorrow}&warehouseId=${warehouseId}`).expect(200)).body.data as AbcBody;
    expect(body.total).toBe(1000);
  });
});
