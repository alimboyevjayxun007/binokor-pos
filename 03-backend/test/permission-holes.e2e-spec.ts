/**
 * Guards that keep a permission grant from opening more than the endpoint it
 * names (docs/ishlar/ACCEPTANCE-2.md PRM-02): ownership limits on delivery and
 * cash shifts, SUPERADMIN tenant isolation, non-grantable codes and the limits
 * on a non-ADMIN holder of `users.manage`.
 */
import type { INestApplication } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  CashShift, Category, Customer, FiscalReceipt, Order, OrderItem, Payment, Product, Stock, StockMovement,
  Store, Unit, User, UserPermission, UserRole, Warehouse,
} from '../src/database/entities/index.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';
import { createTestApp } from './helpers/app.js';
import {
  createAllRoleSessions, createRoleSession, createSuperadminSession, deleteRoleSessions,
  deleteSuperadminSession, TEST_PASSWORD, type RoleSession,
} from './helpers/roles.js';
import {
  addStock, createCategory, createCustomer, createOrder, createProduct, createUnit, createWarehouse,
  resolveMainStoreId, setWarehouseManager,
} from './helpers/fixtures.js';
import { createStore } from './fixtures/two-store.fixture.js';

const SUFFIX = `prmhole-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

describe('PRM — limits that survive a permission grant (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let mainStoreId: number;
  let superadmin: RoleSession;
  let sessions: Record<UserRole, RoleSession>;
  let secondOmborchi: RoleSession;
  let categoryId: number;
  let unitId: number;
  let customerId: number;
  let productId: number;
  const warehouseIds: number[] = [];
  const orderIds: number[] = [];
  const shiftIds: number[] = [];
  const extraUserIds: number[] = [];

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    mainStoreId = await resolveMainStoreId(dataSource);
    superadmin = await createSuperadminSession(app, dataSource, SUFFIX);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);
    secondOmborchi = await createRoleSession(app, dataSource, UserRole.OMBORCHI, `${SUFFIX}-second`);
    extraUserIds.push(secondOmborchi.id);

    const adminToken = sessions[UserRole.ADMIN].token;
    categoryId = await createCategory(app, adminToken, SUFFIX);
    unitId = await createUnit(dataSource, SUFFIX);
    customerId = await createCustomer(app, adminToken, SUFFIX);
    const product = await createProduct(app, adminToken, {
      suffix: SUFFIX, categoryId, unitId, purchasePrice: 1000, salePrice: 2000,
    });
    productId = product.id;
    await addStock(app, adminToken, { productId, warehouseId: await freshWarehouse(), quantity: 100 });
  });

  afterEach(async () => {
    await runWithTenantContext({ storeId: null, bypass: true }, () =>
      dataSource.getRepository(UserPermission).delete({
        user_id: In([...Object.values(sessions).map((s) => s.id), secondOmborchi.id]),
      }),
    );
  });

  afterAll(async () => {
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      if (shiftIds.length > 0) await dataSource.getRepository(CashShift).delete(shiftIds);
      if (orderIds.length > 0) {
        await dataSource.getRepository(FiscalReceipt).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Payment).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(OrderItem).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Order).delete(orderIds);
      }
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Stock).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Stock).delete({ warehouse_id: In(warehouseIds) });
      await dataSource.getRepository(Warehouse).delete(warehouseIds);
      await dataSource.getRepository(Customer).delete(customerId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await runWithTenantContext({ storeId: null, bypass: true }, async () => {
      await dataSource.getRepository(User).delete(extraUserIds);
    });
    await deleteRoleSessions(dataSource, sessions);
    await deleteSuperadminSession(dataSource, superadmin);
    await app.close();
  });

  async function freshWarehouse(): Promise<number> {
    const id = await createWarehouse(dataSource, `${SUFFIX}-${warehouseIds.length}`);
    warehouseIds.push(id);
    return id;
  }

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

  function patchOverride(userId: number, code: string, granted: boolean) {
    return as(superadmin).patch(`/superadmin/users/${userId}/permissions`, {
      permission_code: code, granted, store_id: mainStoreId,
    });
  }

  async function grant(session: RoleSession, code: string): Promise<void> {
    await patchOverride(session.id, code, true).expect(200);
  }

  describe('delivery completion stays limited to the assignee', () => {
    it("SOTUVCHI granted 'orders.delivery.complete' cannot complete somebody else's delivery", async () => {
      const order = await createOrder(app, sessions[UserRole.ADMIN].token, {
        customer_id: customerId, warehouse_id: warehouseIds[0], items: [{ product_id: productId, quantity: 1 }],
      });
      orderIds.push(order.id);
      await as(sessions[UserRole.ADMIN])
        .patch(`/orders/${order.id}/delivery`, { delivery_user_id: sessions[UserRole.OMBORCHI].id })
        .expect(200);
      await grant(sessions[UserRole.SOTUVCHI], 'orders.delivery.complete');

      const res = await as(sessions[UserRole.SOTUVCHI]).patch(`/orders/${order.id}/delivery/complete`).expect(403);
      expect(res.body.message).toContain('tayinlanmagan');
      // ADR-12 — the keepers must manage the order's warehouse to reach the order at all.
      await setWarehouseManager(dataSource, warehouseIds[0]!, secondOmborchi.id);
      await as(secondOmborchi).patch(`/orders/${order.id}/delivery/complete`).expect(403);
      await setWarehouseManager(dataSource, warehouseIds[0]!, sessions[UserRole.OMBORCHI].id);
      await as(sessions[UserRole.OMBORCHI]).patch(`/orders/${order.id}/delivery/complete`).expect(200);
    });
  });

  describe('closing a cash shift stays limited to the opener', () => {
    it("OMBORCHI granted 'cash_shifts.close' cannot close somebody else's shift, but closes their own", async () => {
      const sellerShift = await as(sessions[UserRole.SOTUVCHI])
        .post('/cash-shifts', { warehouse_id: await freshWarehouse(), starting_cash: 0 })
        .expect(201);
      shiftIds.push(sellerShift.body.data.id);
      await grant(sessions[UserRole.OMBORCHI], 'cash_shifts.close');
      await grant(sessions[UserRole.OMBORCHI], 'cash_shifts.open');

      const res = await as(sessions[UserRole.OMBORCHI])
        .patch(`/cash-shifts/${sellerShift.body.data.id}/close`, { actual_cash: 0 })
        .expect(403);
      expect(res.body.message).toContain("o'zingiz ochgan");

      const ownShift = await as(sessions[UserRole.OMBORCHI])
        .post('/cash-shifts', { warehouse_id: await freshWarehouse(), starting_cash: 0 })
        .expect(201);
      shiftIds.push(ownShift.body.data.id);
      await as(sessions[UserRole.OMBORCHI])
        .patch(`/cash-shifts/${ownShift.body.data.id}/close`, { actual_cash: 0 })
        .expect(200);
    });
  });

  describe('customer contact stays masked after a write grant', () => {
    const CONTACT_FIELDS = ['phone', 'email', 'address', 'inn'];

    it("OMBORCHI granted create/update/anonymize never receives contact fields back", async () => {
      const omborchi = sessions[UserRole.OMBORCHI];
      await grant(omborchi, 'customers.create');
      await grant(omborchi, 'customers.update');
      await grant(omborchi, 'customers.anonymize');

      const contact = { phone: '+998901112233', email: `${SUFFIX}@mask.test`, address: 'Chilonzor', inn: '123456789' };
      const created = await as(omborchi)
        .post('/customers', { full_name: `Masked ${SUFFIX}`, ...contact })
        .expect(201);
      const id: number = created.body.data.id;
      try {
        const updated = await as(omborchi).patch(`/customers/${id}`, { full_name: `Masked 2 ${SUFFIX}` }).expect(200);
        const anonymized = await as(omborchi).patch(`/customers/${id}/anonymize`).expect(200);

        for (const body of [created.body.data, updated.body.data, anonymized.body.data]) {
          for (const field of CONTACT_FIELDS) expect(body).not.toHaveProperty(field);
        }

        const adminView = await as(sessions[UserRole.ADMIN]).post('/customers', {
          full_name: `Visible ${SUFFIX}`, ...contact,
        }).expect(201);
        expect(adminView.body.data).toMatchObject(contact);
        await as(sessions[UserRole.ADMIN]).delete(`/customers/${adminView.body.data.id}`).expect(204);
      } finally {
        await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
          dataSource.getRepository(Customer).delete(id),
        );
      }
    });
  });

  describe('customer search does not match masked contact fields', () => {
    it('OMBORCHI finds customers by name only, ADMIN also by contact', async () => {
      const admin = sessions[UserRole.ADMIN];
      // ADR-12: OMBORCHI has no `customers.read` by default; the masking must hold once it is granted.
      await grant(sessions[UserRole.OMBORCHI], 'customers.read');
      const contact = { phone: '+998935557788', email: `${SUFFIX}@search.test`, inn: '987654321' };
      const created = await as(admin)
        .post('/customers', { full_name: `Qidiruv ${SUFFIX}`, ...contact })
        .expect(201);
      const id: number = created.body.data.id;
      const found = async (session: RoleSession, search: string): Promise<number[]> => {
        const res = await as(session).get(`/customers?search=${encodeURIComponent(search)}`).expect(200);
        return res.body.data.map((row: { id: number }) => row.id);
      };
      try {
        for (const value of Object.values(contact)) {
          expect(await found(admin, value)).toContain(id);
          expect(await found(sessions[UserRole.OMBORCHI], value)).not.toContain(id);
        }
        expect(await found(sessions[UserRole.OMBORCHI], `Qidiruv ${SUFFIX}`)).toEqual([id]);
      } finally {
        await as(admin).delete(`/customers/${id}`).expect(204);
      }
    });
  });

  describe('SUPERADMIN never enters a store context', () => {
    it.each([
      ['get', '/users'],
      ['get', '/products'],
      ['get', '/products/low-stock'],
      ['get', '/categories'],
      ['get', '/warehouses'],
      ['get', '/suppliers'],
      ['get', '/supplies'],
      ['get', '/stock'],
      ['get', '/stock/summary'],
      ['get', '/stock-movements'],
      ['get', '/warehouse-transfers'],
      ['get', '/customers'],
      ['get', '/orders'],
      ['get', '/orders/delivery-candidates'],
      ['get', '/reports/dashboard'],
      ['get', '/reports/sales'],
      ['get', '/cash-shifts'],
      ['get', '/fiscal/offline-warnings'],
      ['post', '/orders'],
      ['post', '/users'],
      ['post', '/warehouses'],
    ] as const)('%s %s -> 403 with the store context message', async (method, path) => {
      const res = await as(superadmin)[method](path).expect(403);
      expect(res.body.message).toContain("do'kon konteksti");
    });

    it('GET /audit-logs -> 200', async () => {
      await as(superadmin).get('/audit-logs').expect(200);
    });

    it('GET /units and GET /config/receipt stay open', async () => {
      await as(superadmin).get('/units').expect(200);
      await as(superadmin).get('/config/receipt').expect(200);
    });
  });

  describe('codes that cannot be overridden per user', () => {
    const FORBIDDEN_CODES = [
      'platform.stores.manage', 'platform.users.manage', 'platform.permissions.manage', 'platform.audit.read',
      'units.read', 'shop_config.read',
    ];

    it.each(FORBIDDEN_CODES.flatMap((code) => [[code, true], [code, false]] as const))(
      'PATCH %s granted=%s -> 400',
      async (code, granted) => {
        const res = await patchOverride(sessions[UserRole.SOTUVCHI].id, code, granted).expect(400);
        expect(res.body.message).toContain("o'zgartirib bo'lmaydi");
      },
    );

    it.each(['platform.users.manage', 'units.read'])('DELETE of an existing %s override stays allowed', async (code) => {
      const userId = sessions[UserRole.SOTUVCHI].id;
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(UserPermission).save(
          dataSource.getRepository(UserPermission).create({
            user_id: userId, store_id: mainStoreId, permission_code: code, granted: true,
          }),
        ),
      );
      await as(superadmin)
        .delete(`/superadmin/users/${userId}/permissions/${code}?store_id=${mainStoreId}`)
        .expect(200);
    });
  });

  describe("non-ADMIN holder of 'users.manage'", () => {
    function newUserBody(tag: string, role: UserRole) {
      return { full_name: `PRM ${tag}`, email: `${tag}-${SUFFIX}@binokor.uz`, password: TEST_PASSWORD, role };
    }

    it('manages warehouse and sales staff but no MENEJER or ADMIN account', async () => {
      const actor = sessions[UserRole.SOTUVCHI];
      const adminId = sessions[UserRole.ADMIN].id;
      const managerId = sessions[UserRole.MENEJER].id;
      await grant(actor, 'users.manage');

      const created = await as(actor).post('/users', newUserBody('staff', UserRole.SOTUVCHI)).expect(201);
      const staffId = created.body.data.id as number;
      extraUserIds.push(staffId);
      await as(actor).patch(`/users/${staffId}`, { role: UserRole.OMBORCHI }).expect(200);

      const denied = await as(actor).post('/users', newUserBody('boss', UserRole.ADMIN)).expect(403);
      expect(denied.body.message).toContain('ADMIN');
      await as(actor).patch(`/users/${staffId}`, { role: UserRole.ADMIN }).expect(403);
      await as(actor).patch(`/users/${adminId}`, { password: 'Egallash123!' }).expect(403);
      await as(actor).patch(`/users/${adminId}`, { is_active: false }).expect(403);
      await as(actor).delete(`/users/${adminId}`).expect(403);
      await as(actor).post('/users', newUserBody('chief', UserRole.MENEJER)).expect(403);
      await as(actor).patch(`/users/${staffId}`, { role: UserRole.MENEJER }).expect(403);
      await as(actor).patch(`/users/${managerId}`, { password: 'Egallash123!' }).expect(403);
      await as(actor).delete(`/users/${managerId}`).expect(403);
      const selfRole = await as(actor).patch(`/users/${actor.id}`, { role: UserRole.OMBORCHI }).expect(403);
      expect(selfRole.body.message).toContain("rolingizni");

      await as(actor).delete(`/users/${staffId}`).expect(200);
      // The ADMIN account is untouched: its token still works.
      await as(sessions[UserRole.ADMIN]).get('/users').expect(200);
    });

    it('cannot take over a colleague who reaches another store or holds more permissions', async () => {
      const actor = sessions[UserRole.SOTUVCHI];
      const roaming = await createRoleSession(app, dataSource, UserRole.SOTUVCHI, `${SUFFIX}-roaming`);
      const trusted = await createRoleSession(app, dataSource, UserRole.SOTUVCHI, `${SUFFIX}-trusted`);
      extraUserIds.push(roaming.id, trusted.id);
      const otherStoreId = await createStore(dataSource, `PRM ikkinchi do'kon ${SUFFIX}`);
      const passwordHash = async (id: number): Promise<string> =>
        (await dataSource.getRepository(User).findOneOrFail({
          where: { id }, select: { id: true, password_hash: true },
        })).password_hash;
      try {
        await as(superadmin).post(`/superadmin/users/${roaming.id}/stores`, { store_id: otherStoreId }).expect(201);
        await patchOverride(trusted.id, 'audit_logs.read', true).expect(200);
        await grant(actor, 'users.manage');

        for (const target of [roaming, trusted]) {
          const before = await passwordHash(target.id);
          await as(actor).patch(`/users/${target.id}`, { password: 'Egallash123!' }).expect(403);
          await as(actor).patch(`/users/${target.id}`, { is_active: false }).expect(403);
          await as(actor).delete(`/users/${target.id}`).expect(403);
          expect(await passwordHash(target.id)).toBe(before);
        }

        // Without the extra grant the colleague is ordinary staff again.
        await as(superadmin)
          .delete(`/superadmin/users/${trusted.id}/permissions/audit_logs.read?store_id=${mainStoreId}`)
          .expect(200);
        await as(actor).patch(`/users/${trusted.id}`, { full_name: 'Oddiy xodim' }).expect(200);
        // An ADMIN cannot reach into another store either: only SUPERADMIN manages a shared account.
        const adminDenied = await as(sessions[UserRole.ADMIN])
          .patch(`/users/${roaming.id}`, { password: 'Egallash123!' })
          .expect(403);
        expect(adminDenied.body.message).toContain("boshqa do'kon");
        await as(sessions[UserRole.ADMIN]).delete(`/users/${roaming.id}`).expect(403);
      } finally {
        await as(superadmin).delete(`/superadmin/users/${roaming.id}/stores/${otherStoreId}`);
        await runWithTenantContext({ storeId: null, bypass: true }, async () => {
          await dataSource.query('DELETE FROM audit_logs WHERE store_id = $1', [otherStoreId]);
          await dataSource.getRepository(Store).delete(otherStoreId);
        });
      }
    });
  });
});
