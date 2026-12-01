/**
 * PRM-02/PRM-05 (docs/ishlar/ACCEPTANCE-2.md) — per-user permission overrides
 * must take effect on store endpoints, with the token issued BEFORE the
 * override was written (no re-login).
 *
 * Overrides are written through the superadmin API and removed after every
 * test, so no case depends on the leftovers of another one.
 */
import type { INestApplication } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  Category, Customer, FiscalReceipt, Order, OrderItem, Payment, Product, Stock, StockMovement, Supplier,
  Unit, User, UserPermission, UserRole, Warehouse,
} from '../src/database/entities/index.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';
import { createTestApp } from './helpers/app.js';
import {
  createAllRoleSessions, createSuperadminSession, deleteRoleSessions, deleteSuperadminSession,
  TEST_PASSWORD, type RoleSession,
} from './helpers/roles.js';
import {
  addStock, createCategory, createCustomer, createOrder, createProduct, createSupplier, createUnit,
  createWarehouse, resolveMainStoreId,
} from './helpers/fixtures.js';

const SUFFIX = `prmenf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

describe('PRM-02/05 — user permission overrides are enforced on store endpoints (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let mainStoreId: number;
  let superadmin: RoleSession;
  let sessions: Record<UserRole, RoleSession>;
  let categoryId: number;
  let unitId: number;
  let supplierId: number;
  let customerId: number;
  let productId: number;
  let warehouseId: number;
  let orderId: number;
  const extraCategoryIds: number[] = [];
  const extraWarehouseIds: number[] = [];
  const extraUserIds: number[] = [];

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    mainStoreId = await resolveMainStoreId(dataSource);
    superadmin = await createSuperadminSession(app, dataSource, SUFFIX);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);

    const adminToken = sessions[UserRole.ADMIN].token;
    categoryId = await createCategory(app, adminToken, SUFFIX);
    unitId = await createUnit(dataSource, SUFFIX);
    supplierId = await createSupplier(app, adminToken, SUFFIX);
    customerId = await createCustomer(app, adminToken, SUFFIX);
    warehouseId = await createWarehouse(dataSource, SUFFIX);
    const product = await createProduct(app, adminToken, {
      suffix: SUFFIX, categoryId, unitId, supplierId, purchasePrice: 1000, salePrice: 2000,
    });
    productId = product.id;
    await addStock(app, adminToken, { productId, warehouseId, quantity: 100 });
    const order = await createOrder(app, adminToken, {
      customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: productId, quantity: 1 }],
    });
    orderId = order.id;
  });

  afterEach(async () => {
    await runWithTenantContext({ storeId: null, bypass: true }, () =>
      dataSource.getRepository(UserPermission).delete({
        user_id: In(Object.values(sessions).map((s) => s.id)),
      }),
    );
  });

  afterAll(async () => {
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(FiscalReceipt).delete({ order_id: orderId });
      await dataSource.getRepository(Payment).delete({ order_id: orderId });
      await dataSource.getRepository(OrderItem).delete({ order_id: orderId });
      await dataSource.getRepository(Order).delete(orderId);
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Stock).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Stock).delete({ warehouse_id: In([warehouseId, ...extraWarehouseIds]) });
      await dataSource.getRepository(Warehouse).delete([warehouseId, ...extraWarehouseIds]);
      await dataSource.getRepository(Customer).delete(customerId);
      await dataSource.getRepository(Supplier).delete(supplierId);
      await dataSource.getRepository(Category).delete([categoryId, ...extraCategoryIds]);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await runWithTenantContext({ storeId: null, bypass: true }, async () => {
      if (extraUserIds.length > 0) await dataSource.getRepository(User).delete(extraUserIds);
    });
    await deleteRoleSessions(dataSource, sessions);
    await deleteSuperadminSession(dataSource, superadmin);
    await app.close();
  });

  function as(role: UserRole) {
    const header = { Authorization: `Bearer ${sessions[role].token}` };
    const server = () => request(app.getHttpServer());
    return {
      get: (path: string) => server().get(`/api/v1${path}`).set(header),
      post: (path: string, body: object = {}) => server().post(`/api/v1${path}`).set(header).send(body),
      patch: (path: string, body: object = {}) => server().patch(`/api/v1${path}`).set(header).send(body),
      delete: (path: string) => server().delete(`/api/v1${path}`).set(header),
    };
  }

  async function setOverride(role: UserRole, code: string, granted: boolean): Promise<void> {
    await request(app.getHttpServer())
      .patch(`/api/v1/superadmin/users/${sessions[role].id}/permissions`)
      .set('Authorization', `Bearer ${superadmin.token}`)
      .send({ permission_code: code, granted, store_id: mainStoreId })
      .expect(200);
  }

  async function removeOverride(role: UserRole, code: string): Promise<void> {
    await request(app.getHttpServer())
      .delete(`/api/v1/superadmin/users/${sessions[role].id}/permissions/${code}`)
      .query({ store_id: mainStoreId })
      .set('Authorization', `Bearer ${superadmin.token}`)
      .expect(200);
  }

  function newUserBody(tag: string) {
    return {
      full_name: `PRM xodim ${tag}`,
      email: `prm-${tag}-${SUFFIX}@binokor.uz`,
      password: TEST_PASSWORD,
      role: UserRole.SOTUVCHI,
    };
  }

  describe('ACCEPTANCE-2 PRM-02 scenario with the old token', () => {
    it("SOTUVCHI: 403 -> grant 'reports.sales' -> 200 -> delete override -> 403", async () => {
      await as(UserRole.SOTUVCHI).get('/reports/sales').expect(403);

      await setOverride(UserRole.SOTUVCHI, 'reports.sales', true);
      await as(UserRole.SOTUVCHI).get('/reports/sales').expect(200);

      await removeOverride(UserRole.SOTUVCHI, 'reports.sales');
      await as(UserRole.SOTUVCHI).get('/reports/sales').expect(403);
    });

    it("ADMIN: revoke 'users.manage' -> POST /users 403 -> delete override -> 201", async () => {
      await setOverride(UserRole.ADMIN, 'users.manage', false);
      const denied = await as(UserRole.ADMIN).post('/users', newUserBody('denied')).expect(403);
      expect(denied.body.message).toContain('huquqingiz');
      await as(UserRole.ADMIN).get('/users').expect(403);

      await removeOverride(UserRole.ADMIN, 'users.manage');
      const created = await as(UserRole.ADMIN).post('/users', newUserBody('restored')).expect(201);
      extraUserIds.push(created.body.data.id);
    });
  });

  describe('grant opens an endpoint that the role does not have by default', () => {
    it.each([
      [UserRole.OMBORCHI, 'suppliers.read', '/suppliers'],
      [UserRole.SOTUVCHI, 'warehouse_transfers.manage', '/warehouse-transfers'],
      [UserRole.OMBORCHI, 'supplies.manage', '/supplies'],
      [UserRole.OMBORCHI, 'cash_shifts.read', '/cash-shifts'],
      [UserRole.OMBORCHI, 'fiscal.offline_warnings.read', '/fiscal/offline-warnings'],
      [UserRole.SOTUVCHI, 'orders.delivery_candidates.read', '/orders/delivery-candidates'],
      [UserRole.MENEJER, 'audit_logs.read', '/audit-logs'],
    ] as const)('%s + %s -> GET %s 200', async (role, code, path) => {
      await as(role).get(path).expect(403);
      await setOverride(role, code, true);
      await as(role).get(path).expect(200);
    });

    it("SOTUVCHI + 'categories.manage' -> POST /categories 201", async () => {
      const body = { name: `PRM grant kategoriya ${SUFFIX}` };
      await as(UserRole.SOTUVCHI).post('/categories', body).expect(403);
      await setOverride(UserRole.SOTUVCHI, 'categories.manage', true);
      const res = await as(UserRole.SOTUVCHI).post('/categories', body).expect(201);
      extraCategoryIds.push(res.body.data.id);
    });

    it("MENEJER + 'warehouses.manage' -> POST /warehouses 201", async () => {
      const body = { name: `PRM grant ombor ${SUFFIX}` };
      await as(UserRole.MENEJER).post('/warehouses', body).expect(403);
      await setOverride(UserRole.MENEJER, 'warehouses.manage', true);
      const res = await as(UserRole.MENEJER).post('/warehouses', body).expect(201);
      extraWarehouseIds.push(res.body.data.id);
    });
  });

  describe('revoke closes an endpoint that the role has by default', () => {
    it.each([
      [UserRole.SOTUVCHI, 'products.read', '/products'],
      [UserRole.SOTUVCHI, 'customers.read', '/customers'],
      [UserRole.OMBORCHI, 'orders.read', '/orders'],
      [UserRole.OMBORCHI, 'stock.read', '/stock'],
      [UserRole.SOTUVCHI, 'stock_movements.read', '/stock-movements'],
      [UserRole.SOTUVCHI, 'categories.read', '/categories'],
      [UserRole.MENEJER, 'warehouses.read', '/warehouses'],
      [UserRole.OMBORCHI, 'reports.dashboard', '/reports/dashboard'],
      [UserRole.MENEJER, 'suppliers.read', '/suppliers'],
      [UserRole.ADMIN, 'audit_logs.read', '/audit-logs'],
    ] as const)('%s - %s -> GET %s 403', async (role, code, path) => {
      await as(role).get(path).expect(200);
      await setOverride(role, code, false);
      await as(role).get(path).expect(403);
      await removeOverride(role, code);
      await as(role).get(path).expect(200);
    });

    it("SOTUVCHI - 'fiscal.status.read' -> GET /fiscal/orders/:id 403", async () => {
      await as(UserRole.SOTUVCHI).get(`/fiscal/orders/${orderId}`).expect(200);
      await setOverride(UserRole.SOTUVCHI, 'fiscal.status.read', false);
      await as(UserRole.SOTUVCHI).get(`/fiscal/orders/${orderId}`).expect(403);
    });

    it("OMBORCHI - 'stock_movements.create' -> POST /stock-movements 403", async () => {
      await setOverride(UserRole.OMBORCHI, 'stock_movements.create', false);
      await as(UserRole.OMBORCHI)
        .post('/stock-movements', {
          product_id: productId, warehouse_id: warehouseId, type: 'KIRIM', quantity: 1, reference_type: 'MANUAL',
        })
        .expect(403);
    });

    it("SOTUVCHI - 'customers.create' -> POST /customers 403", async () => {
      await setOverride(UserRole.SOTUVCHI, 'customers.create', false);
      await as(UserRole.SOTUVCHI).post('/customers', { full_name: `PRM mijoz ${SUFFIX}` }).expect(403);
    });
  });
});
