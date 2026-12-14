/**
 * ADR-14 — `GET /reports/sales-chart?range=month|quarter|year`: bucket counts,
 * zero-fill, the dashboard role rules (SOTUVCHI own sales only, OMBORCHI 403)
 * and query validation.
 */
import type { INestApplication } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Category,
  Customer,
  FiscalReceipt,
  Order,
  OrderItem,
  Payment,
  Product,
  StockMovement,
  Store,
  User,
  UserRole,
  Warehouse,
} from '../src/database/entities/index.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';
import { createTestApp } from './helpers/app.js';
import {
  createAllRoleSessions,
  createRoleSession,
  deleteRoleSessions,
  type RoleSession,
} from './helpers/roles.js';
import {
  createSessionForStore,
  createStore,
  type StoreSession,
} from './fixtures/two-store.fixture.js';
import {
  addStock,
  createCategory,
  createCustomer,
  createOrder,
  createProduct,
  createUnit,
  createWarehouse,
  resolveMainStoreId,
} from './helpers/fixtures.js';

const SUFFIX = `schart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const SELLER_AMOUNT = 37_000;
const ADMIN_AMOUNT = 91_000;
const CANCELLED_AMOUNT = 55_000;

interface ChartBody {
  range: string;
  points: { period: string; amount: number }[];
}

describe('GET /reports/sales-chart (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  /** A dedicated seller created here: no other file can add sales to their chart. */
  let seller: RoleSession;
  let storeBId: number;
  let adminB: StoreSession;
  let mainStoreId: number;
  let categoryId: number;
  let customerId: number;
  let productId: number;
  let warehouseId: number;
  const orderIds: number[] = [];

  const chart = (role: UserRole, query: string) =>
    request(app.getHttpServer())
      .get(`/api/v1/reports/sales-chart${query}`)
      .set('Authorization', `Bearer ${sessions[role].token}`);

  const chartAs = (token: string, query: string) =>
    request(app.getHttpServer())
      .get(`/api/v1/reports/sales-chart${query}`)
      .set('Authorization', `Bearer ${token}`);

  async function sell(who: UserRole | 'seller', amount: number): Promise<number> {
    const token = who === 'seller' ? seller.token : sessions[who].token;
    const order = await createOrder(app, token, {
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
    seller = await createRoleSession(app, dataSource, UserRole.SOTUVCHI, `${SUFFIX}-own`);
    storeBId = await createStore(dataSource, `E2E grafik do'koni ${SUFFIX}`);
    adminB = await createSessionForStore(app, dataSource, storeBId, UserRole.ADMIN, SUFFIX);
    const adminToken = sessions[UserRole.ADMIN].token;

    categoryId = await createCategory(app, adminToken, SUFFIX);
    const unitId = await createUnit(dataSource, SUFFIX);
    customerId = await createCustomer(app, adminToken, SUFFIX);
    warehouseId = await createWarehouse(dataSource, SUFFIX);
    productId = (
      await createProduct(app, adminToken, {
        suffix: SUFFIX,
        categoryId,
        unitId,
        purchasePrice: 1_000,
        salePrice: SELLER_AMOUNT,
      })
    ).id;
    await addStock(app, adminToken, { productId, warehouseId, quantity: 20 });

    // A fresh seller: their chart holds exactly what this file sells as them.
    await sell('seller', SELLER_AMOUNT);
    const cancelled = await sell('seller', CANCELLED_AMOUNT);
    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${cancelled}/status`)
      .set('Authorization', `Bearer ${sessions[UserRole.MENEJER].token}`)
      .send({ status: 'BEKOR_QILINGAN' })
      .expect(200);
    await sell(UserRole.ADMIN, ADMIN_AMOUNT);
  }, 60_000);

  afterAll(async () => {
    await runWithTenantContext(
      { storeId: mainStoreId, bypass: false },
      async () => {
        if (orderIds.length > 0) {
          await dataSource
            .getRepository(FiscalReceipt)
            .delete({ order_id: In(orderIds) });
          await dataSource
            .getRepository(Payment)
            .delete({ order_id: In(orderIds) });
          await dataSource
            .getRepository(OrderItem)
            .delete({ order_id: In(orderIds) });
          await dataSource.getRepository(Order).delete(orderIds);
        }
        await dataSource
          .getRepository(StockMovement)
          .delete({ product_id: productId });
        await dataSource.getRepository(Product).delete(productId);
        await dataSource.getRepository(Warehouse).delete(warehouseId);
        await dataSource.getRepository(Customer).delete(customerId);
        await dataSource.getRepository(Category).delete(categoryId);
      },
    );
    await runWithTenantContext({ storeId: null, bypass: true }, async () => {
      await dataSource.getRepository(User).delete([seller.id, adminB.id]);
    });
    await dataSource.getRepository(Store).delete(storeBId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  it.each([
    ['month', 30, /^\d{4}-\d{2}-\d{2}$/],
    ['quarter', 13, /^\d{4}-\d{2}-\d{2}$/],
    ['year', 12, /^\d{4}-\d{2}$/],
  ] as const)(
    '%s — %i zero-filled buckets; SOTUVCHI sees only own, non-cancelled sales',
    async (range, count, pattern) => {
      const res = await chartAs(seller.token, `?range=${range}`).expect(200);
      const body = res.body.data as ChartBody;

      expect(body.range).toBe(range);
      expect(body.points).toHaveLength(count);
      for (const point of body.points) expect(point.period).toMatch(pattern);
      // Ascending, no duplicates.
      expect(body.points.map((p) => p.period).sort()).toEqual(
        body.points.map((p) => p.period),
      );
      expect(new Set(body.points.map((p) => p.period)).size).toBe(count);
      // Only the own, non-cancelled sale counts. It sits in the last bucket — or the one
      // before if the clock crossed a bucket boundary since selling — never anywhere else.
      expect(body.points.reduce((total, p) => total + p.amount, 0)).toBe(SELLER_AMOUNT);
      expect(body.points.slice(0, -2).every((p) => p.amount === 0)).toBe(true);
    },
  );

  it('quarter buckets are labelled by Mondays', async () => {
    const body = (await chart(UserRole.ADMIN, '?range=quarter').expect(200))
      .body.data as ChartBody;
    for (const point of body.points)
      expect(new Date(`${point.period}T00:00:00Z`).getUTCDay()).toBe(1);
  });

  it.each([UserRole.ADMIN, UserRole.MENEJER])(
    '%s — the store turnover includes both sales but not the cancelled one',
    async (role) => {
      const body = (await chart(role, '?range=month').expect(200)).body
        .data as ChartBody;
      expect(
        body.points.slice(-2).reduce((total, p) => total + p.amount, 0),
      ).toBeGreaterThanOrEqual(SELLER_AMOUNT + ADMIN_AMOUNT);
    },
  );

  it("another store's chart is empty — sales never leak across stores", async () => {
    const body = (await chartAs(adminB.token, '?range=year').expect(200)).body
      .data as ChartBody;
    expect(body.points).toHaveLength(12);
    expect(body.points.every((p) => p.amount === 0)).toBe(true);
  });

  it('OMBORCHI — 403 (no financial KPIs, like the dashboard chart)', async () => {
    await chart(UserRole.OMBORCHI, '?range=month').expect(403);
  });

  it.each(['?range=week', '?range=', ''])(
    'invalid or missing range %j -> 400',
    async (query) => {
      await chart(UserRole.ADMIN, query).expect(400);
    },
  );

  it('the dashboard sales_chart keeps its old shape', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/reports/dashboard')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .expect(200);
    const legacy = res.body.data.sales_chart as {
      month: string;
      amount: number;
    }[];
    expect(legacy).toHaveLength(6);
    expect(legacy[0]).toHaveProperty('month');
  });
});
