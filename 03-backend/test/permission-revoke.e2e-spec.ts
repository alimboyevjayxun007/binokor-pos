/**
 * A revoked permission must take effect everywhere: an ADMIN cannot hand out
 * or take over rights they no longer hold, and data guarded by `orders.read`,
 * `customers.read` and `orders.payments.create` does not leak through other
 * endpoints (dashboard, order responses, sales report, customer payments).
 */
import type { INestApplication } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  Category, Customer, FiscalReceipt, Order, OrderItem, Payment, Product, Stock, StockMovement,
  Unit, User, UserPermission, UserRole, UserStore, Warehouse,
} from '../src/database/entities/index.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';
import { createTestApp } from './helpers/app.js';
import {
  createAllRoleSessions, createSuperadminSession, deleteRoleSessions, deleteSuperadminSession,
  TEST_PASSWORD, type RoleSession,
} from './helpers/roles.js';
import {
  addStock, createCategory, createCustomer, createOrder, createProduct, createUnit, createWarehouse,
  resolveMainStoreId,
} from './helpers/fixtures.js';

const SUFFIX = `prmrevoke-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const STORE_ROLES = [UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI];

describe('PRM — a revoked permission takes effect everywhere (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let mainStoreId: number;
  let superadmin: RoleSession;
  let sessions: Record<UserRole, RoleSession>;
  let categoryId: number;
  let unitId: number;
  let customerId: number;
  let productId: number;
  let warehouseId: number;
  const orderIds: number[] = [];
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
    customerId = await createCustomer(app, adminToken, SUFFIX);
    const product = await createProduct(app, adminToken, {
      suffix: SUFFIX, categoryId, unitId, purchasePrice: 1000, salePrice: 2000,
    });
    productId = product.id;
    warehouseId = await createWarehouse(dataSource, SUFFIX);
    await addStock(app, adminToken, { productId, warehouseId, quantity: 100 });
  });

  afterEach(async () => {
    await runWithTenantContext({ storeId: null, bypass: true }, () =>
      dataSource.getRepository(UserPermission).delete({ user_id: In(Object.values(sessions).map((s) => s.id)) }),
    );
  });

  afterAll(async () => {
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      if (orderIds.length > 0) {
        await dataSource.getRepository(FiscalReceipt).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Payment).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(OrderItem).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Order).delete(orderIds);
      }
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Stock).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Stock).delete({ warehouse_id: warehouseId });
      await dataSource.getRepository(Warehouse).delete(warehouseId);
      await dataSource.getRepository(Customer).delete(customerId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await runWithTenantContext({ storeId: null, bypass: true }, async () => {
      if (extraUserIds.length > 0) await dataSource.getRepository(User).delete(extraUserIds);
    });
    await deleteRoleSessions(dataSource, sessions);
    await deleteSuperadminSession(dataSource, superadmin);
    await app.close();
  });

  function as(session: RoleSession) {
    const header = { Authorization: `Bearer ${session.token}` };
    const server = () => request(app.getHttpServer());
    return {
      get: (path: string) => server().get(`/api/v1${path}`).set(header),
      post: (path: string, body: object = {}) => server().post(`/api/v1${path}`).set(header).send(body),
      patch: (path: string, body: object = {}) => server().patch(`/api/v1${path}`).set(header).send(body),
      delete: (path: string) => server().delete(`/api/v1${path}`).set(header),
    };
  }

  async function revoke(session: RoleSession, code: string): Promise<void> {
    await as(superadmin).patch(`/superadmin/users/${session.id}/permissions`, {
      permission_code: code, granted: false, store_id: mainStoreId,
    }).expect(200);
  }

  async function newOrder(): Promise<number> {
    const order = await createOrder(app, sessions[UserRole.ADMIN].token, {
      customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: productId, quantity: 1 }],
    });
    orderIds.push(order.id);
    return order.id;
  }

  describe('ADMIN is bound by their own effective permissions', () => {
    function newUserBody(tag: string, role: UserRole) {
      return { full_name: `PRM ${tag}`, email: `${tag}-${SUFFIX}@binokor.uz`, password: TEST_PASSWORD, role };
    }

    it('an ADMIN without overrides creates, edits and deletes accounts of all four store roles', async () => {
      const admin = as(sessions[UserRole.ADMIN]);
      for (const role of STORE_ROLES) {
        const tag = `full-${role.toLowerCase()}`;
        const created = await admin.post('/users', newUserBody(tag, role)).expect(201);
        const id = created.body.data.id as number;
        extraUserIds.push(id);
        await admin.patch(`/users/${id}`, { password: 'Yangi123!', role }).expect(200);
        await admin.delete(`/users/${id}`).expect(200);
      }
    });

    it('an ADMIN with a revoked code cannot create or promote an ADMIN, but still manages staff', async () => {
      const actor = sessions[UserRole.ADMIN];
      await revoke(actor, 'reports.sales');

      const denied = await as(actor).post('/users', newUserBody('cut-admin', UserRole.ADMIN)).expect(403);
      expect(denied.body.message).toContain('reports.sales');
      await as(actor).post('/users', newUserBody('cut-manager', UserRole.MENEJER)).expect(403);

      const staff = await as(actor).post('/users', newUserBody('cut-staff', UserRole.SOTUVCHI)).expect(201);
      const staffId = staff.body.data.id as number;
      extraUserIds.push(staffId);
      await as(actor).patch(`/users/${staffId}`, { role: UserRole.ADMIN }).expect(403);
      await as(actor).patch(`/users/${staffId}`, { role: UserRole.OMBORCHI }).expect(200);

      // MENEJER holds `reports.sales` by default: out of reach now.
      await as(actor).patch(`/users/${sessions[UserRole.MENEJER].id}`, { password: 'Egallash123!' }).expect(403);
      await as(actor).delete(`/users/${sessions[UserRole.MENEJER].id}`).expect(403);

      // Own account, role unchanged.
      await as(actor).patch(`/users/${actor.id}`, { full_name: 'Cheklangan admin', role: UserRole.ADMIN }).expect(200);
      await as(actor).delete(`/users/${staffId}`).expect(200);
    });

    it('an ADMIN cannot modify or delete a SUPERADMIN account still linked to the store', async () => {
      const usersRepo = dataSource.getRepository(User);
      const linked = await usersRepo.save(usersRepo.create({
        full_name: 'Linked SUPERADMIN',
        email: `linked-sa-${SUFFIX}@binokor.uz`,
        password_hash: await bcrypt.hash(TEST_PASSWORD, 10),
        role: UserRole.SUPERADMIN,
        is_active: true,
      }));
      extraUserIds.push(linked.id);
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(UserStore).save(
          dataSource.getRepository(UserStore).create({ user_id: linked.id, store_id: mainStoreId }),
        ),
      );

      const admin = as(sessions[UserRole.ADMIN]);
      await admin.get(`/users/${linked.id}`).expect(200);
      await admin.patch(`/users/${linked.id}`, { password: 'Egallash123!' }).expect(403);
      await admin.patch(`/users/${linked.id}`, { is_active: false }).expect(403);
      await admin.delete(`/users/${linked.id}`).expect(403);

      const after = await usersRepo.findOneByOrFail({ id: linked.id });
      expect(after.is_active).toBe(true);
    });
  });

  describe('GET /reports/dashboard', () => {
    it('without orders.read the response has no recent_orders field', async () => {
      await newOrder();
      const admin = sessions[UserRole.ADMIN];
      const before = await as(admin).get('/reports/dashboard').expect(200);
      expect(before.body.data.recent_orders.length).toBeGreaterThan(0);

      await revoke(admin, 'orders.read');
      const res = await as(admin).get('/reports/dashboard').expect(200);
      expect(res.body.data).not.toHaveProperty('recent_orders');
      expect(res.body.data).toHaveProperty('monthly_sales');
    });

    it('with orders.read but without customers.read the orders stay, the customer phone is removed', async () => {
      const orderId = await newOrder();
      const admin = sessions[UserRole.ADMIN];
      const before = await as(admin).get('/reports/dashboard').expect(200);
      const visible = before.body.data.recent_orders.find((row: { id: number }) => row.id === orderId);
      expect(visible.customer.phone).toBe('+998907776655');

      await revoke(admin, 'customers.read');
      const res = await as(admin).get('/reports/dashboard').expect(200);
      const row = res.body.data.recent_orders.find((item: { id: number }) => item.id === orderId);
      expect(row.customer).toMatchObject({ id: customerId });
      for (const item of res.body.data.recent_orders) {
        if (item.customer) expect(item.customer).not.toHaveProperty('phone');
      }
    });
  });

  describe('orders responses', () => {
    const CONTACT_FIELDS = ['phone', 'address', 'email', 'inn'];

    function expectNoContact(customer: Record<string, unknown>): void {
      expect(customer).toMatchObject({ id: customerId, type: expect.any(String), full_name: expect.any(String) });
      for (const field of CONTACT_FIELDS) expect(customer).not.toHaveProperty(field);
    }

    it('without customers.read the embedded customer keeps only id, full_name and type', async () => {
      const orderId = await newOrder();
      const admin = sessions[UserRole.ADMIN];
      const full = await as(admin).get(`/orders/${orderId}`).expect(200);
      expect(full.body.data.customer).toMatchObject({ phone: '+998907776655', address: 'Maxfiy mijoz manzili' });

      await revoke(admin, 'customers.read');
      const detail = await as(admin).get(`/orders/${orderId}`).expect(200);
      expectNoContact(detail.body.data.customer);
      const list = await as(admin).get(`/orders?customerId=${customerId}`).expect(200);
      expect(list.body.data.length).toBeGreaterThan(0);
      for (const row of list.body.data) expectNoContact(row.customer);
    });

    it('the assigned delivery exception opens contact for OMBORCHI without customers.read, and only for his own delivery', async () => {
      const orderId = await newOrder();
      const omborchi = sessions[UserRole.OMBORCHI];
      // ADR-12: OMBORCHI has no `customers.read`; the exception does not depend on it.
      await as(omborchi).get(`/orders/${orderId}`).expect(404); // foreign warehouse, not assigned
      await as(sessions[UserRole.ADMIN])
        .patch(`/orders/${orderId}/delivery`, { delivery_user_id: omborchi.id })
        .expect(200);

      const assigned = await as(omborchi).get(`/orders/${orderId}`).expect(200);
      expect(assigned.body.data.customer).toMatchObject({ phone: '+998907776655', address: 'Maxfiy mijoz manzili' });
    });
  });

  describe('GET /reports/sales', () => {
    it('without customers.read the response has no top_customers field', async () => {
      await newOrder();
      const manager = sessions[UserRole.MENEJER];
      const before = await as(manager).get('/reports/sales').expect(200);
      expect(before.body.data.top_customers.length).toBeGreaterThan(0);

      await revoke(manager, 'customers.read');
      const res = await as(manager).get('/reports/sales').expect(200);
      expect(res.body.data).not.toHaveProperty('top_customers');
      expect(res.body.data).toHaveProperty('total_revenue');
    });
  });

  describe('POST /customers/:id/payments', () => {
    it('without orders.payments.create the payment is refused and nothing is written', async () => {
      const orderId = await newOrder();
      const seller = sessions[UserRole.SOTUVCHI];
      await revoke(seller, 'orders.payments.create');

      const res = await as(seller).post(`/customers/${customerId}/payments`, { amount: 500, method: 'NAQD' }).expect(403);
      expect(res.body.message).toContain("to'lov");
      const payments = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Payment).countBy({ order_id: orderId }),
      );
      expect(payments).toBe(0);
    });

    it('with the default codes the payment is accepted', async () => {
      await newOrder();
      await as(sessions[UserRole.SOTUVCHI])
        .post(`/customers/${customerId}/payments`, { amount: 500, method: 'NAQD' })
        .expect(201);
    });
  });
});
