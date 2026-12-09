/**
 * PII niqoblash + O'RQ-547 anonimlashtirish (ACCEPTANCE.md, B-bo'lim):
 *  - OMBORCHI javobida `phone`/`address`/`inn`/`email` yo'q (maydon
 *    darajasida, 403 emas).
 *  - Sotuvi bor mijozni o'chirish -> 409 -> anonimlashtirish -> 200 ->
 *    qayta `GET`da PII `null` -> qayta `PATCH .../anonymize` -> 409.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  AuditLog, Category, Customer, Order, OrderItem, Payment, Product, StockMovement, Unit, UserPermission, UserRole, Warehouse,
} from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import {
  addStock, createCategory, createCustomer, createOrder, createProduct, createUnit, createWarehouse,
  resolveMainStoreId,
} from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe('PII niqoblash va anonimlashtirish — mijozlar (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let productId: number;
  let mainStoreId: number;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);
    const adminToken = sessions[UserRole.ADMIN].token;

    categoryId = await createCategory(app, adminToken, SUFFIX);
    unitId = await createUnit(dataSource, SUFFIX);
    warehouseId = await createWarehouse(dataSource, SUFFIX);

    const productRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `E2E-CUST-${SUFFIX}`,
        name: `E2E mijoz-testi mahsulot ${SUFFIX}`,
        category_id: categoryId,
        unit_id: unitId,
        purchase_price: 1000,
        sale_price: 2000,
        min_stock: 1,
      })
      .expect(201);
    productId = productRes.body.data.id;
    await addStock(app, adminToken, { productId, warehouseId, quantity: 100 });
  }, 60_000);

  afterAll(async () => {
    // MT-06 — RLS ostidagi jadvallarga tozalash ANIQ `mainStoreId` kontekstida.
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Warehouse).delete(warehouseId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function authed(role: UserRole) {
    return {
      get: (path: string) =>
        request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${sessions[role].token}`),
      patch: (path: string) =>
        request(app.getHttpServer()).patch(path).set('Authorization', `Bearer ${sessions[role].token}`),
      post: (path: string) =>
        request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${sessions[role].token}`),
      delete: (path: string) =>
        request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${sessions[role].token}`),
    };
  }

  /**
   * ADR-12 — the default OMBORCHI has no `customers.read`: `/customers` is a 403 for him.
   * The masking below still matters for an OMBORCHI who was granted the permission
   * explicitly, so the block grants it (and removes it afterwards).
   */
  describe('ADR-12 — OMBORCHI has no customers section by default', () => {
    it('GET /customers and /customers/:id -> 403 for the default OMBORCHI', async () => {
      await authed(UserRole.OMBORCHI).get('/api/v1/customers').expect(403);
      await authed(UserRole.OMBORCHI).get('/api/v1/customers/1').expect(403);
    });

    it('ADMIN/MENEJER/SOTUVCHI still read customers', async () => {
      for (const role of [UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI]) {
        await authed(role).get('/api/v1/customers').expect(200);
      }
    });
  });

  describe('PII niqoblash — OMBORCHI (customers.read berilgan)', () => {
    let customerId: number;

    beforeAll(async () => {
      customerId = await createCustomer(app, sessions[UserRole.ADMIN].token, `pii-${SUFFIX}`);
      await runWithTenantContext({ storeId: null, bypass: true }, () =>
        dataSource.getRepository(UserPermission).save(dataSource.getRepository(UserPermission).create({
          user_id: sessions[UserRole.OMBORCHI].id, store_id: mainStoreId,
          permission_code: 'customers.read', granted: true, granted_by: null,
        })),
      );
    });

    afterAll(async () => {
      await runWithTenantContext({ storeId: null, bypass: true }, () =>
        dataSource.getRepository(UserPermission).delete({ user_id: sessions[UserRole.OMBORCHI].id }),
      );
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Customer).delete(customerId),
      );
    });

    it("GET /customers — OMBORCHI javobida phone/address/inn/email yo'q", async () => {
      const res = await authed(UserRole.OMBORCHI).get(`/api/v1/customers?search=pii-${SUFFIX}`).expect(200);
      const item = res.body.data.find((c: { id: number }) => c.id === customerId);
      expect(item).toBeDefined();
      expect(item).not.toHaveProperty('phone');
      expect(item).not.toHaveProperty('address');
      expect(item).not.toHaveProperty('inn');
      expect(item).not.toHaveProperty('email');
      expect(item).toHaveProperty('full_name');
      expect(item).toHaveProperty('debt');
    });

    it("GET /customers/:id — OMBORCHI javobida phone/address/inn/email yo'q", async () => {
      const res = await authed(UserRole.OMBORCHI).get(`/api/v1/customers/${customerId}`).expect(200);
      expect(res.body.data).not.toHaveProperty('phone');
      expect(res.body.data).not.toHaveProperty('address');
      expect(res.body.data).not.toHaveProperty('inn');
      expect(res.body.data).not.toHaveProperty('email');
    });

    for (const role of [UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI]) {
      it(`GET /customers/:id — ${role} uchun to'liq`, async () => {
        const res = await authed(role).get(`/api/v1/customers/${customerId}`).expect(200);
        expect(res.body.data).toHaveProperty('phone');
        expect(res.body.data).toHaveProperty('address');
      });
    }
  });

  describe("O'RQ-547 — anonimlashtirish", () => {
    let customerWithSalesId: number;
    let orderId: number;

    beforeAll(async () => {
      const adminToken = sessions[UserRole.ADMIN].token;
      customerWithSalesId = await createCustomer(app, adminToken, `anon-${SUFFIX}`);

      const order = await createOrder(app, adminToken, {
        customer_id: customerWithSalesId,
        warehouse_id: warehouseId,
        items: [{ product_id: productId, quantity: 1 }],
      });
      orderId = order.id;
    });

    afterAll(async () => {
      // `payments`/`order_items` — store_id USTUNI yo'q (RLS'dan tashqarida,
      // MT-06 strukturaviy testiga qarang), `orders`/`customers` esa RLS
      // ostida, shuning uchun ANIQ `mainStoreId` kontekstida.
      if (orderId) {
        await dataSource.getRepository(Payment).delete({ order_id: orderId });
        await dataSource.getRepository(OrderItem).delete({ order_id: orderId });
        await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
          dataSource.getRepository(Order).delete(orderId),
        );
      }
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Customer).delete(customerWithSalesId),
      );
    });

    it('DELETE — sotuvi bor mijoz uchun 409', async () => {
      const res = await authed(UserRole.ADMIN).delete(`/api/v1/customers/${customerWithSalesId}`).expect(409);
      expect(res.body.message).toContain("o'chirib bo'lmaydi");
    });

    it('OMBORCHI/SOTUVCHI anonimlashtira olmaydi (403)', async () => {
      await authed(UserRole.OMBORCHI).patch(`/api/v1/customers/${customerWithSalesId}/anonymize`).expect(403);
      await authed(UserRole.SOTUVCHI).patch(`/api/v1/customers/${customerWithSalesId}/anonymize`).expect(403);
    });

    it('PATCH .../anonymize — ADMIN uchun 200, PII tozalanadi, debt/tarix saqlanadi', async () => {
      const before = await authed(UserRole.ADMIN).get(`/api/v1/customers/${customerWithSalesId}`).expect(200);
      const debtBefore = before.body.data.debt;

      const res = await authed(UserRole.ADMIN)
        .patch(`/api/v1/customers/${customerWithSalesId}/anonymize`)
        .expect(200);
      expect(res.body.data.full_name).toBe(`O'chirilgan mijoz #${customerWithSalesId}`);
      expect(res.body.data.phone).toBeNull();
      expect(res.body.data.email).toBeNull();
      expect(res.body.data.address).toBeNull();
      expect(res.body.data.inn).toBeNull();
      expect(res.body.data.is_anonymized).toBe(true);
      expect(res.body.data.debt).toBe(debtBefore);

      const after = await authed(UserRole.ADMIN).get(`/api/v1/customers/${customerWithSalesId}`).expect(200);
      expect(after.body.data.phone).toBeNull();
      expect(after.body.data.address).toBeNull();
      expect(after.body.data.inn).toBeNull();
      // Sotuv tarixi o'zgarmagan
      expect(after.body.data.order_count).toBe(before.body.data.order_count);
      expect(after.body.data.total_purchase).toBe(before.body.data.total_purchase);
    });

    /**
     * SYS-02 — `CustomersService.anonymize()` aniq `CUSTOMER_ANONYMIZED`
     * yozuvini to'g'ridan-to'g'ri yozadi (`auditLogs.record(...)`). Bu
     * amal yozilmasa, kim/qachon anonimlashtirganini audit jurnali orqali
     * topib bo'lmaydi (O'RQ-547 talabi) — shuning uchun bazadan to'g'ridan-
     * to'g'ri tekshiriladi.
     */
    it("PATCH .../anonymize — audit jurnaliga CUSTOMER_ANONYMIZED yozuvi tushadi", async () => {
      const auditRepo = dataSource.getRepository(AuditLog);
      const row = await auditRepo.findOne({
        where: { action: 'CUSTOMER_ANONYMIZED', entity: 'customers', entity_id: String(customerWithSalesId) },
        order: { id: 'DESC' },
      });
      expect(row).not.toBeNull();
      expect(row!.user_id).toBe(sessions[UserRole.ADMIN].id);
      expect(row!.user_role).toBe(UserRole.ADMIN);
      expect(row!.method).toBe('PATCH');
      expect(row!.path).toBe(`/customers/${customerWithSalesId}/anonymize`);
      expect(row!.status_code).toBe(200);
    });

    it('qayta PATCH .../anonymize -> 409', async () => {
      const res = await authed(UserRole.ADMIN)
        .patch(`/api/v1/customers/${customerWithSalesId}/anonymize`)
        .expect(409);
      expect(res.body.message).toContain('anonimlashtirilgan');
    });

    it('Sotuvsiz mijoz uchun DELETE hozirgidek jismonan o\'chiradi', async () => {
      const soloCustomerId = await createCustomer(app, sessions[UserRole.ADMIN].token, `solo-${SUFFIX}`);
      await authed(UserRole.ADMIN).delete(`/api/v1/customers/${soloCustomerId}`).expect(204);
      const check = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Customer).findOne({ where: { id: soloCustomerId } }),
      );
      expect(check).toBeNull();
    });
  });

  /**
   * ACCEPTANCE.md "To'liq API ruxsat matritsasi": POST/PATCH /customers →
   * ADMIN/MENEJER/SOTUVCHI ✅, OMBORCHI ❌ (qabul auditi topgan teshik —
   * `@Roles` butunlay yo'q edi, OMBORCHI mijoz yaratishi/tahrirlashi mumkin
   * bo'lib qolgandi).
   */
  describe('RBAC — POST/PATCH /customers ruxsat matritsasi', () => {
    const createdIds: number[] = [];

    afterAll(async () => {
      if (createdIds.length) {
        await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
          dataSource.getRepository(Customer).delete(createdIds),
        );
      }
    });

    it('POST /customers — OMBORCHI uchun 403', async () => {
      await authed(UserRole.OMBORCHI)
        .post('/api/v1/customers')
        .send({ full_name: `RBAC OMBORCHI ${SUFFIX}`, phone: '+998901234567' })
        .expect(403);
    });

    for (const role of [UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI]) {
      it(`POST /customers — ${role} uchun muvaffaqiyatli`, async () => {
        const res = await authed(role)
          .post('/api/v1/customers')
          .send({ full_name: `RBAC ${role} ${SUFFIX}`, phone: '+998901234567' })
          .expect(201);
        createdIds.push(res.body.data.id);
      });
    }

    it('PATCH /customers/:id — OMBORCHI uchun 403', async () => {
      const id = await createCustomer(app, sessions[UserRole.ADMIN].token, `rbac-patch-${SUFFIX}`);
      createdIds.push(id);
      await authed(UserRole.OMBORCHI)
        .patch(`/api/v1/customers/${id}`)
        .send({ full_name: 'Yangi nom' })
        .expect(403);
    });

    for (const role of [UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI]) {
      it(`PATCH /customers/:id — ${role} uchun muvaffaqiyatli`, async () => {
        const id = await createCustomer(app, sessions[UserRole.ADMIN].token, `rbac-patch-${role}-${SUFFIX}`);
        createdIds.push(id);
        const res = await authed(role)
          .patch(`/api/v1/customers/${id}`)
          .send({ full_name: `Yangilangan ${role}` })
          .expect(200);
        expect(res.body.data.full_name).toBe(`Yangilangan ${role}`);
      });
    }
  });

  /**
   * RET-04 (ACCEPTANCE.md, D-bo'lim) — `POST /customers/:id/payments`:
   * umumiy to'lov mijozning ENG ESKI to'lanmagan buyurtmalarini FIFO
   * tartibida ketma-ket yopadi. 3 buyurtmali stsenariy: 1-chisi TO'LIQ,
   * 2-chisi TO'LIQ, 3-chisi QISMAN yopiladi; har biriga alohida `payments`
   * yozuvi tushishi tekshiriladi.
   */
  describe('RET-04 — umumiy mijoz qarzini yopish (FIFO)', () => {
    let fifoCustomerId: number;
    let fifoProductId: number;
    const fifoOrderIds: number[] = [];

    beforeAll(async () => {
      const adminToken = sessions[UserRole.ADMIN].token;
      fifoCustomerId = await createCustomer(app, adminToken, `fifo-${SUFFIX}`);
      const product = await createProduct(app, adminToken, {
        suffix: `fifo-${SUFFIX}`, categoryId, unitId, purchasePrice: 1000, salePrice: 2000,
      });
      fifoProductId = product.id;
      await addStock(app, adminToken, { productId: fifoProductId, warehouseId, quantity: 1000 });

      // Uchta ketma-ket (to'liq nasiya) sotuv — 10_000 / 6_000 / 20_000.
      for (const quantity of [5, 3, 10]) {
        const order = await createOrder(app, adminToken, {
          customer_id: fifoCustomerId,
          warehouse_id: warehouseId,
          items: [{ product_id: fifoProductId, quantity }],
        });
        fifoOrderIds.push(order.id as number);
        // created_at farqlanishi uchun — FIFO tartibi aniq bo'lishi uchun.
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    });

    afterAll(async () => {
      for (const orderId of fifoOrderIds) {
        await dataSource.getRepository(Payment).delete({ order_id: orderId });
        await dataSource.getRepository(OrderItem).delete({ order_id: orderId });
      }
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
        if (fifoOrderIds.length) await dataSource.getRepository(Order).delete(fifoOrderIds);
        await dataSource.getRepository(StockMovement).delete({ product_id: fifoProductId });
        await dataSource.getRepository(Product).delete(fifoProductId);
        await dataSource.getRepository(Customer).delete(fifoCustomerId);
      });
    });

    it("ochiq buyurtma yo'q mijozga to'lov -> 409", async () => {
      const soloId = await createCustomer(app, sessions[UserRole.ADMIN].token, `fifo-solo-${SUFFIX}`);
      const res = await authed(UserRole.SOTUVCHI)
        .post(`/api/v1/customers/${soloId}/payments`)
        .send({ amount: 1000, method: 'NAQD' })
        .expect(409);
      expect(res.body.message).toContain("to'lanmagan buyurtmalari yo'q");
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Customer).delete(soloId),
      );
    });

    it("umumiy qarzdan ortiq to'lov -> 409 (tranzaksiya bekor, hech narsa yozilmaydi)", async () => {
      await authed(UserRole.SOTUVCHI)
        .post(`/api/v1/customers/${fifoCustomerId}/payments`)
        .send({ amount: 999_999_999, method: 'NAQD' })
        .expect(409);

      const check = await authed(UserRole.ADMIN).get(`/api/v1/customers/${fifoCustomerId}`).expect(200);
      expect(check.body.data.debt).toBe(36_000); // 10_000+6_000+20_000, hali hech narsa to'lanmagan
    });

    it("17_000 to'lov — eng eski 2 buyurtmani TO'LIQ, uchinchisini QISMAN yopadi (FIFO)", async () => {
      const res = await authed(UserRole.SOTUVCHI)
        .post(`/api/v1/customers/${fifoCustomerId}/payments`)
        .send({ amount: 17_000, method: 'NAQD' })
        .expect(201);
      expect(res.body.data.debt).toBe(19_000); // 36_000 - 17_000

      const [order1, order2, order3] = await Promise.all(
        fifoOrderIds.map((id) => authed(UserRole.ADMIN).get(`/api/v1/orders/${id}`).expect(200)),
      );

      expect(order1!.body.data.payment_status).toBe('TOLANGAN');
      expect(order1!.body.data.paid_amount).toBe(10_000);
      expect(order2!.body.data.payment_status).toBe('TOLANGAN');
      expect(order2!.body.data.paid_amount).toBe(6_000);
      expect(order3!.body.data.payment_status).toBe('QISMAN');
      expect(order3!.body.data.paid_amount).toBe(1_000); // 17_000 - 10_000 - 6_000 = 1_000 qoldi 3-chiga

      // Har bir yopilgan buyurtma uchun ALOHIDA `payments` yozuvi (order_id bilan).
      const payments = await dataSource.getRepository(Payment).find({
        where: { order_id: fifoOrderIds[0] },
      });
      expect(payments).toHaveLength(1);
      expect(payments[0]!.amount).toBe(10_000);

      const payments2 = await dataSource.getRepository(Payment).find({ where: { order_id: fifoOrderIds[1] } });
      expect(payments2).toHaveLength(1);
      expect(payments2[0]!.amount).toBe(6_000);
    });

    it("qolgan qarzni to'liq yopadi — uchinchi buyurtma ham TOLANGAN bo'ladi", async () => {
      const res = await authed(UserRole.SOTUVCHI)
        .post(`/api/v1/customers/${fifoCustomerId}/payments`)
        .send({ amount: 19_000, method: 'NAQD' })
        .expect(201);
      expect(res.body.data.debt).toBe(0);

      const order3 = await authed(UserRole.ADMIN).get(`/api/v1/orders/${fifoOrderIds[2]}`).expect(200);
      expect(order3.body.data.payment_status).toBe('TOLANGAN');
      expect(order3.body.data.paid_amount).toBe(20_000);

      // Uchinchi buyurtma uchun IKKI ALOHIDA `payments` yozuvi (1_000 + 19_000).
      const payments3 = await dataSource.getRepository(Payment).find({ where: { order_id: fifoOrderIds[2] } });
      expect(payments3).toHaveLength(2);
      expect(payments3.reduce((sum, p) => sum + Number(p.amount), 0)).toBe(20_000);
    });

    /**
     * NACHALNIK KO'RIGI — RET-04 POYGA HOLATI: mijozning umumiy qarzi bor
     * paytda 5 so'rov PARALLEL `POST /customers/:id/payments` chaqirsa,
     * faqat biri sig'adigan bo'lsa ham, qulflashsiz hammasi "qoldiqdan
     * ko'p emas" tekshiruvidan o'tib, mijoz haqiqatan to'laganidan ko'p
     * to'lagan bo'lib qolishi mumkin edi. `CustomersService.payDebt`
     * ochiq buyurtmalarni `pessimistic_write` bilan qulflagani uchun
     * (RET-04ning o'zidan beri shunday yozilgan) bu holat allaqachon
     * himoyalangan — bu test shu himoyani MUHRLAYDI (keyingi
     * o'zgarishlar uchun regress signali).
     */
    it("RET-04 — POYGA HOLATI: 5 PARALLEL to'lov, faqat BITTASI sig'adi (debt <= 0 bo'lib ketmaydi)", async () => {
      const raceCustomerId = await createCustomer(app, sessions[UserRole.ADMIN].token, `fifo-race-${SUFFIX}`);
      const raceProduct = await createProduct(app, sessions[UserRole.ADMIN].token, {
        suffix: `fifo-race-${SUFFIX}`, categoryId, unitId, purchasePrice: 10_000, salePrice: 100_000,
      });
      await addStock(app, sessions[UserRole.ADMIN].token, {
        productId: raceProduct.id, warehouseId, quantity: 10,
      });
      const raceOrder = await createOrder(app, sessions[UserRole.ADMIN].token, {
        customer_id: raceCustomerId,
        warehouse_id: warehouseId,
        items: [{ product_id: raceProduct.id, quantity: 1 }],
      });
      // total_amount=100_000, paid_amount=0 -> umumiy qarz=100_000.

      try {
        const results = await Promise.all(
          Array.from({ length: 5 }, () =>
            authed(UserRole.SOTUVCHI)
              .post(`/api/v1/customers/${raceCustomerId}/payments`)
              .send({ amount: 60_000, method: 'NAQD' }),
          ),
        );
        const okCount = results.filter((r) => r.status === 201).length;
        const conflictCount = results.filter((r) => r.status === 409).length;
        expect(okCount).toBe(1);
        expect(conflictCount).toBe(4);

        const check = await authed(UserRole.ADMIN).get(`/api/v1/customers/${raceCustomerId}`).expect(200);
        expect(check.body.data.debt).toBe(40_000); // 100_000 - 60_000, manfiy emas
      } finally {
        await dataSource.getRepository(Payment).delete({ order_id: raceOrder.id as number });
        await dataSource.getRepository(OrderItem).delete({ order_id: raceOrder.id as number });
        await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
          await dataSource.getRepository(Order).delete(raceOrder.id as number);
          await dataSource.getRepository(StockMovement).delete({ product_id: raceProduct.id });
          await dataSource.getRepository(Product).delete(raceProduct.id);
          await dataSource.getRepository(Customer).delete(raceCustomerId);
        });
      }
    }, 30_000);
  });
});
