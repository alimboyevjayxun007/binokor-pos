/**
 * SEC-04 (ACCEPTANCE.md, B-bo'lim) — OMBORCHI kassa/sotuv amalini bajara
 * olmasligi kerak: `POST /orders` va `POST /orders/:id/payments` -> 403.
 * ADMIN/MENEJER/SOTUVCHI uchun esa ishlashda davom etadi. `GET /orders`,
 * `/:id` barcha rol uchun 200 bo'lib qoladi (ko'rish/yetkazish uchun kerak).
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  AuditLog, Category, Customer, Order, OrderItem, Payment, Product, Stock, StockMovement, Store, Unit, User,
  UserPermission, UserRole, Warehouse,
} from '../src/database/entities/index.js';
import { createAllRoleSessions, createRoleSession, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import {
  addStock, createCategory, createCustomer, createOrder as createOrderFixture, createProduct, createUnit,
  createWarehouse, resolveMainStoreId, setWarehouseManager,
} from './helpers/fixtures.js';
// MT-04 (ACCEPTANCE-2.md) — "boshqa do'kon xodimi" testi uchun mustaqil
// ikkinchi do'kon va unga biriktirilgan sessiya kerak, bu allaqachon
// `two-store.fixture.ts`da bor (takrorlamaymiz).
import { createSessionForStore, createStore } from './fixtures/two-store.fixture.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const ALLOWED_ROLES = [UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI];

describe("SEC-04 — OMBORCHI kassa/sotuv qila olmaydi (e2e)", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let productId: number;
  let customerId: number;
  let mainStoreId: number;
  const createdOrderIds: number[] = [];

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
    // ADR-12 — the OMBORCHI of this suite manages the warehouse of the orders.
    await setWarehouseManager(dataSource, warehouseId, sessions[UserRole.OMBORCHI].id);
    customerId = await createCustomer(app, adminToken, SUFFIX);

    const productRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `E2E-SEC04-${SUFFIX}`,
        name: `E2E SEC-04 mahsulot ${SUFFIX}`,
        category_id: categoryId,
        unit_id: unitId,
        purchase_price: 5000,
        sale_price: 10000,
        min_stock: 1,
      })
      .expect(201);
    productId = productRes.body.data.id;

    // 4 rol uchun yetarli (har biriga 10 dona sotiladigan buyurtma rejasi)
    await addStock(app, adminToken, { productId, warehouseId, quantity: 1000 });
  }, 60_000);

  afterAll(async () => {
    // `createdOrderIds` dan tashqari — shu mahsulot ishtirok etgan BARCHA
    // buyurtmalarni (shu jumladan testda xato tutilib qolgan bo'lsa ham)
    // topib tozalaymiz, aks holda `products` RESTRICT FK bilan o'chmaydi.
    const orderItemRepo = dataSource.getRepository(OrderItem);
    const relatedItems = await orderItemRepo.find({ where: { product_id: productId } });
    const orderIds = Array.from(
      new Set([...createdOrderIds, ...relatedItems.map((item) => item.order_id)]),
    );

    // MT-06 — `orders`/`stock_movements`/`products`/`customers`/`warehouses`/
    // `categories` RLS ostida (`payments`/`order_items` esa EMAS), ANIQ
    // `mainStoreId` kontekstida tozalanadi.
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      if (orderIds.length > 0) {
        await dataSource.getRepository(Payment).delete({ order_id: In(orderIds) });
        await orderItemRepo.delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Order).delete(orderIds);
      }
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Customer).delete(customerId);
      await dataSource.getRepository(Warehouse).delete(warehouseId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function tokenFor(role: UserRole) {
    return sessions[role].token;
  }

  function createOrder(role: UserRole, quantity = 2) {
    return request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tokenFor(role)}`)
      .send({
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: productId, quantity }],
      });
  }

  describe('POST /orders', () => {
    it('OMBORCHI -> 403', async () => {
      const res = await createOrder(UserRole.OMBORCHI).expect(403);
      expect(res.body.message).toContain('huquqingiz');
    });

    for (const role of ALLOWED_ROLES) {
      it(`${role} -> 201`, async () => {
        const data = await createOrderFixture(app, tokenFor(role), {
          customer_id: customerId,
          warehouse_id: warehouseId,
          items: [{ product_id: productId, quantity: 2 }],
        });
        expect(data).toHaveProperty('id');
        createdOrderIds.push(data.id);
      });
    }
  });

  describe('POST /orders/:id/payments', () => {
    it('OMBORCHI -> 403', async () => {
      const orderId = createdOrderIds[0]!;
      const res = await request(app.getHttpServer())
        .post(`/api/v1/orders/${orderId}/payments`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .send({ amount: 1000, method: 'NAQD' })
        .expect(403);
      expect(res.body.message).toContain('huquqingiz');
    });

    for (const role of ALLOWED_ROLES) {
      it(`${role} -> 201`, async () => {
        const order = await createOrderFixture(app, tokenFor(role), {
          customer_id: customerId,
          warehouse_id: warehouseId,
          items: [{ product_id: productId, quantity: 2 }],
        });
        createdOrderIds.push(order.id);

        await request(app.getHttpServer())
          .post(`/api/v1/orders/${order.id}/payments`)
          .set('Authorization', `Bearer ${tokenFor(role)}`)
          .send({ amount: 5000, method: 'NAQD' })
          .expect(201);
      });
    }
  });

  describe("GET /orders, /:id — ko'rish hamma rol uchun ochiq", () => {
    for (const role of [...ALLOWED_ROLES, UserRole.OMBORCHI]) {
      it(`${role} -> GET /orders 200`, async () => {
        await request(app.getHttpServer())
          .get('/api/v1/orders')
          .set('Authorization', `Bearer ${tokenFor(role)}`)
          .expect(200);
      });

      it(`${role} -> GET /orders/:id 200`, async () => {
        await request(app.getHttpServer())
          .get(`/api/v1/orders/${createdOrderIds[0]}`)
          .set('Authorization', `Bearer ${tokenFor(role)}`)
          .expect(200);
      });
    }
  });

  /**
   * PII niqoblash qoidalari (ACCEPTANCE.md, B-bo'lim) — `CustomersService`da
   * OMBORCHI uchun `phone` niqoblangan, lekin sotuv ichidagi `customer`
   * obyekti (`OrdersService.pickCustomer`) avval HAR DOIM `phone`ni
   * qaytarardi — bu nuqson tuzatildi, shu yerda regress sifatida tekshiriladi.
   */
  describe('PII niqoblash — sotuv ichidagi customer.phone', () => {
    it("GET /orders/:id — OMBORCHI uchun customer.phone yo'q", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/orders/${createdOrderIds[0]}`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);
      expect(res.body.data.customer).toBeDefined();
      expect(res.body.data.customer).not.toHaveProperty('phone');
      expect(res.body.data.customer).toHaveProperty('full_name');
    });

    it("GET /orders — ro'yxatda ham OMBORCHI uchun customer.phone yo'q", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/orders?customerId=${customerId}`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);
      const row = res.body.data.find((o: { id: number }) => o.id === createdOrderIds[0]);
      expect(row).toBeDefined();
      expect(row.customer).not.toHaveProperty('phone');
    });

    for (const role of [UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI]) {
      it(`GET /orders/:id — ${role} uchun customer.phone to'liq`, async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/orders/${createdOrderIds[0]}`)
          .set('Authorization', `Bearer ${tokenFor(role)}`)
          .expect(200);
        expect(res.body.data.customer).toHaveProperty('phone');
      });
    }
  });

  /**
   * RET-08 (ACCEPTANCE.md, D-bo'lim) — sotuv bekor qilinganda pul
   * qaytarilishi: naqd to'langan sotuv `BEKOR_QILINGAN`ga o'tganda yangi
   * `payments` yozuvi (`type='QAYTARISH'`, `amount=paid_amount`, MUSBAT)
   * qo'shiladi va `order.paid_amount -> 0`. `paid_amount=0` bo'lgan sotuvda
   * esa `QAYTARISH` yozuvi UMUMAN yaratilmaydi.
   */
  describe("RET-08 — sotuv bekor qilinganda pul qaytarish", () => {
    it("to'liq to'langan sotuv bekor qilinganda QAYTARISH yozuvi + paid_amount=0", async () => {
      const adminToken = tokenFor(UserRole.ADMIN);
      const order = await createOrderFixture(app, adminToken, {
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: productId, quantity: 2 }],
        payment: { amount: 20_000, method: 'NAQD' },
      });
      createdOrderIds.push(order.id as number);
      expect(order.paid_amount).toBe(20_000);

      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${order.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'BEKOR_QILINGAN' })
        .expect(200);

      const after = await request(app.getHttpServer())
        .get(`/api/v1/orders/${order.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(after.body.data.paid_amount).toBe(0);
      expect(after.body.data.status).toBe('BEKOR_QILINGAN');

      const refund = after.body.data.payments.find((p: { amount: number }) => p.amount === 20_000);
      expect(refund).toBeDefined();
      // Review finding: the detail payload must expose the payment type, otherwise the UI shows
      // the refund as an ordinary "To'lov".
      const types = after.body.data.payments.map((p: { type: string }) => p.type).sort();
      expect(types).toEqual(['QAYTARISH', 'TOLOV']);

      const refundRow = await dataSource.getRepository(Payment).findOne({
        where: { order_id: order.id, type: 'QAYTARISH' as never },
      });
      expect(refundRow).not.toBeNull();
      expect(Number(refundRow!.amount)).toBe(20_000); // MUSBAT, manfiy emas
      expect(refundRow!.method).toBe('NAQD'); // to'lov usulini meros oladi

      const tolovRow = await dataSource.getRepository(Payment).findOne({
        where: { order_id: order.id, type: 'TOLOV' as never },
      });
      expect(tolovRow).not.toBeNull();
    });

    it("to'lanmagan (paid_amount=0) sotuv bekor qilinganda QAYTARISH yozuvi YARATILMAYDI", async () => {
      const adminToken = tokenFor(UserRole.ADMIN);
      const order = await createOrderFixture(app, adminToken, {
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: productId, quantity: 1 }],
      });
      createdOrderIds.push(order.id as number);
      expect(order.paid_amount).toBe(0);

      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${order.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'BEKOR_QILINGAN' })
        .expect(200);

      const refundCount = await dataSource.getRepository(Payment).count({
        where: { order_id: order.id, type: 'QAYTARISH' as never },
      });
      expect(refundCount).toBe(0);
    });
  });

  /**
   * D3 (ACCEPTANCE.md, D-bo'lim izohi -- "B bo'limi soha mutaxassisi qabul
   * auditi"dagi omborchi-yetkazish ziddiyati): OMBORCHI odatda mijoz
   * `phone`/`address`ini ko'rmaydi (SEC-02/PII), LEKIN aynan shu sotuvni
   * yetkazishga TAYINLANGAN bo'lsa va yetkazish hali YAKUNLANMAGAN bo'lsa --
   * BITTA buyurtma tafsilotida (`GET /orders/:id`) vaqtincha ko'radi.
   * Ro'yxatda (`GET /orders`) va boshqa holatlarda hamon yashirin.
   */
  describe('D3 -- yetkazishga tayinlash va kontekstli PII istisnosi', () => {
    let omborchi2: RoleSession;

    beforeAll(async () => {
      omborchi2 = await createRoleSession(app, dataSource, UserRole.OMBORCHI, `${SUFFIX}-d3`);
      // ADR-12 removed `customers.read` from the OMBORCHI defaults, and the delivery
      // exception widens role masking only for a caller who holds it (ADR-11), so the
      // keeper of these tests is granted it explicitly.
      await runWithTenantContext({ storeId: null, bypass: true }, () =>
        dataSource.getRepository(UserPermission).save(dataSource.getRepository(UserPermission).create({
          user_id: sessions[UserRole.OMBORCHI].id, store_id: mainStoreId,
          permission_code: 'customers.read', granted: true, granted_by: null,
        })),
      );
    }, 30_000);

    afterAll(async () => {
      await runWithTenantContext({ storeId: null, bypass: true }, () =>
        dataSource.getRepository(UserPermission).delete({ user_id: sessions[UserRole.OMBORCHI].id }),
      );
      await dataSource.getRepository(User).delete(omborchi2.id);
    });

    async function freshOrder() {
      const order = await createOrderFixture(app, tokenFor(UserRole.ADMIN), {
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: productId, quantity: 1 }],
      });
      createdOrderIds.push(order.id as number);
      return order.id as number;
    }

    it("(a) tayinlanmagan buyurtmada OMBORCHI javobida phone/address YO'Q", async () => {
      const orderId = await freshOrder();
      const res = await request(app.getHttpServer())
        .get(`/api/v1/orders/${orderId}`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);
      expect(res.body.data.customer).not.toHaveProperty('phone');
      expect(res.body.data.customer).not.toHaveProperty('address');
      expect(res.body.data.delivery_status).toBe('TAYINLANMAGAN');
    });

    it("(b) MENEJER tayinlagandan keyin -- tayinlangan OMBORCHI javobida phone/address BOR", async () => {
      const orderId = await freshOrder();

      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.MENEJER)}`)
        .send({ delivery_user_id: sessions[UserRole.OMBORCHI].id })
        .expect(200);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/orders/${orderId}`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);
      expect(res.body.data.delivery_status).toBe('TAYINLANDI');
      expect(res.body.data.customer.phone).toBe('+998907776655');
      expect(res.body.data.customer.address).toBe('Maxfiy mijoz manzili');
    });

    it('(c) yetkazish yakunlangandan keyin (OMBORCHI o\'zi "Yetkazildi" deb belgilaydi) -- yana YO\'Q', async () => {
      const orderId = await freshOrder();
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
        .send({ delivery_user_id: sessions[UserRole.OMBORCHI].id })
        .expect(200);

      // Yakunlashdan OLDIN -- ko'rinadi.
      const before = await request(app.getHttpServer())
        .get(`/api/v1/orders/${orderId}`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);
      expect(before.body.data.customer).toHaveProperty('phone');

      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery/complete`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);

      const after = await request(app.getHttpServer())
        .get(`/api/v1/orders/${orderId}`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);
      expect(after.body.data.delivery_status).toBe('YETKAZILDI');
      expect(after.body.data.customer).not.toHaveProperty('phone');
      expect(after.body.data.customer).not.toHaveProperty('address');
    });

    it("(d) boshqa OMBORCHIga tayinlangan buyurtmada -- YO'Q", async () => {
      const orderId = await freshOrder();
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
        .send({ delivery_user_id: sessions[UserRole.OMBORCHI].id })
        .expect(200);

      // omborchi2ga tayinlanMAGAN -- tayinlangan `sessions[OMBORCHI]`dan
      // FARQLI xodim so'raydi (the warehouse is his for this test, ADR-12).
      await setWarehouseManager(dataSource, warehouseId, omborchi2.id);
      try {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/orders/${orderId}`)
          .set('Authorization', `Bearer ${omborchi2.token}`)
          .expect(200);
        expect(res.body.data.customer).not.toHaveProperty('phone');
        expect(res.body.data.customer).not.toHaveProperty('address');
      } finally {
        await setWarehouseManager(dataSource, warehouseId, sessions[UserRole.OMBORCHI].id);
      }
    });

    it('(e) OMBORCHI boshqaning buyurtmasini "yetkazildi" deb belgilay olmaydi -> 403', async () => {
      const orderId = await freshOrder();
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
        .send({ delivery_user_id: sessions[UserRole.OMBORCHI].id })
        .expect(200);

      await setWarehouseManager(dataSource, warehouseId, omborchi2.id);
      try {
        const res = await request(app.getHttpServer())
          .patch(`/api/v1/orders/${orderId}/delivery/complete`)
          .set('Authorization', `Bearer ${omborchi2.token}`)
          .expect(403);
        expect(res.body.message).toContain('tayinlanmagan');
      } finally {
        await setWarehouseManager(dataSource, warehouseId, sessions[UserRole.OMBORCHI].id);
      }
    });

    it("(f) ro'yxatda (GET /orders) tayinlangan OMBORCHI uchun ham phone/address YO'Q", async () => {
      const orderId = await freshOrder();
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
        .send({ delivery_user_id: sessions[UserRole.OMBORCHI].id })
        .expect(200);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/orders?customerId=${customerId}`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);
      const row = res.body.data.find((o: { id: number }) => o.id === orderId);
      expect(row).toBeDefined();
      expect(row.customer).not.toHaveProperty('phone');
      expect(row.customer).not.toHaveProperty('address');
    });

    it('(g) tayinlash va yakunlash audit jurnaliga tushadi (DELIVERY_ASSIGNED/DELIVERY_COMPLETED)', async () => {
      const orderId = await freshOrder();
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
        .send({ delivery_user_id: sessions[UserRole.OMBORCHI].id })
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery/complete`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);

      const assigned = await dataSource.getRepository(AuditLog).findOne({
        where: { action: 'DELIVERY_ASSIGNED', entity: 'orders', entity_id: String(orderId) },
      });
      expect(assigned).not.toBeNull();
      expect(assigned!.user_id).toBe(sessions[UserRole.ADMIN].id);

      const completed = await dataSource.getRepository(AuditLog).findOne({
        where: { action: 'DELIVERY_COMPLETED', entity: 'orders', entity_id: String(orderId) },
      });
      expect(completed).not.toBeNull();
      expect(completed!.user_id).toBe(sessions[UserRole.OMBORCHI].id);
    });

    it("yaroqsiz rol (SOTUVCHI) yetkazuvchi sifatida tayinlanmaydi -> 400", async () => {
      const orderId = await freshOrder();
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
        .send({ delivery_user_id: sessions[UserRole.SOTUVCHI].id })
        .expect(400);
      expect(res.body.message).toContain('OMBORCHI');
    });

    /**
     * UX-2-FIX (band 6, HOLAT.md D3 ochiq bandi) - deliveryCandidates()
     * ro'yxati nofaol xodimlarni oldindan filtrlaydi (dropdown xavfsiz),
     * lekin to'g'ridan-to'g'ri PATCH /orders/:id/delivery so'rovida bu
     * tekshiruv YO'Q edi -- bloklangan xodimga API orqali baribir tayinlash
     * mumkin edi.
     */
    it("bloklangan (nofaol) xodimga yetkazuvchi tayinlanmaydi -> 400", async () => {
      const orderId = await freshOrder();
      const blocked = await createRoleSession(app, dataSource, UserRole.OMBORCHI, `${SUFFIX}-blocked`);
      await dataSource.getRepository(User).update(blocked.id, { is_active: false });

      try {
        const res = await request(app.getHttpServer())
          .patch(`/api/v1/orders/${orderId}/delivery`)
          .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
          .send({ delivery_user_id: blocked.id })
          .expect(400);
        expect(res.body.message).toContain('bloklangan');

        const after = await request(app.getHttpServer())
          .get(`/api/v1/orders/${orderId}`)
          .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
          .expect(200);
        expect(after.body.data.delivery_status).toBe('TAYINLANMAGAN');
      } finally {
        await dataSource.getRepository(User).delete(blocked.id);
      }
    });

    /**
     * MT-04 (ACCEPTANCE-2.md) — `assignDelivery()`dagi `deliveryUserBelongs`
     * tekshiruvi (`orders.service.ts:903-906`) hech qanday test bilan
     * ushlab turilmagan edi. Boshqa (MUSTAQIL) do'konga biriktirilgan
     * xodimni yetkazuvchi qilib "topshirish" MT izolyatsiyasining
     * buzilishi bo'lardi — shuning uchun 400 va buyurtma holati
     * O'ZGARMAGANI tasdiqlanadi.
     */
    it("boshqa do'konga biriktirilgan xodim yetkazuvchi sifatida tayinlanmaydi -> 400", async () => {
      const orderId = await freshOrder();
      const otherStoreId = await createStore(dataSource, `MT orders boshqa do'kon ${SUFFIX}`);
      const otherStoreEmployee = await createSessionForStore(
        app,
        dataSource,
        otherStoreId,
        UserRole.OMBORCHI,
        `${SUFFIX}-otherstore`,
      );

      try {
        const res = await request(app.getHttpServer())
          .patch(`/api/v1/orders/${orderId}/delivery`)
          .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
          .send({ delivery_user_id: otherStoreEmployee.id })
          .expect(400);
        expect(res.body.message).toContain("do'konga biriktirilmagan");

        const after = await request(app.getHttpServer())
          .get(`/api/v1/orders/${orderId}`)
          .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
          .expect(200);
        expect(after.body.data.delivery_status).toBe('TAYINLANMAGAN');
      } finally {
        // MT-06 — `user_stores` RLS ostida, cascade delete ham bypass
        // kontekstida (`deleteRoleSessions` bilan BIR XIL naqsh).
        await runWithTenantContext({ storeId: null, bypass: true }, async () => {
          await dataSource.getRepository(User).delete(otherStoreEmployee.id);
        });
        await dataSource.getRepository(Store).delete(otherStoreId);
      }
    });

    it("OMBORCHI o'zi yetkazuvchi tayinlay olmaydi (faqat ADMIN/MENEJER) -> 403", async () => {
      const orderId = await freshOrder();
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .send({ delivery_user_id: sessions[UserRole.OMBORCHI].id })
        .expect(403);
    });

    it('tayinlanmagan buyurtmani yakunlashga urinish -> 409', async () => {
      const orderId = await freshOrder();
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery/complete`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(409);
    });

    it('allaqachon YETKAZILDI buyurtmani qayta yakunlash -> 409 (idempotentlik)', async () => {
      const orderId = await freshOrder();
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
        .send({ delivery_user_id: sessions[UserRole.OMBORCHI].id })
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery/complete`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${orderId}/delivery/complete`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(409);
    });

    it('GET /orders/delivery-candidates -- ADMIN/MENEJER uchun ishlaydi, OMBORCHI uchun 403', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/orders/delivery-candidates')
        .set('Authorization', `Bearer ${tokenFor(UserRole.MENEJER)}`)
        .expect(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.some((u: { id: number }) => u.id === sessions[UserRole.OMBORCHI].id)).toBe(true);
      expect(res.body.data.every((u: { role: string }) => u.role !== 'SOTUVCHI')).toBe(true);

      await request(app.getHttpServer())
        .get('/api/v1/orders/delivery-candidates')
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(403);
    });
  });

  /**
   * ADR-12 — an OMBORCHI sees only the orders of the warehouses he manages
   * (a foreign order is a 404, like any cross-scope lookup) and no money at all:
   * the amounts, the payment fields, the payments and the item prices are
   * OMITTED from his responses while ADMIN/MENEJER/SOTUVCHI keep them.
   */
  describe('ADR-12 — OMBORCHI own-warehouse scope and no money', () => {
    const MONEY_FIELDS = ['payment_status', 'subtotal', 'discount', 'total_amount', 'paid_amount', 'due_date', 'vat_total'];
    const ITEM_MONEY_FIELDS = ['unit_price', 'list_price', 'total_price', 'vat_amount'];
    let foreignWarehouseId: number;
    let ownOrderId: number;
    let foreignOrderId: number;
    let lonely: RoleSession;

    beforeAll(async () => {
      const adminToken = tokenFor(UserRole.ADMIN);
      foreignWarehouseId = await createWarehouse(dataSource, `${SUFFIX}-a12`);
      await addStock(app, adminToken, { productId, warehouseId: foreignWarehouseId, quantity: 50 });
      lonely = await createRoleSession(app, dataSource, UserRole.OMBORCHI, `${SUFFIX}-a12-lonely`);
      const own = await createOrderFixture(app, adminToken, {
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: productId, quantity: 1 }],
        payment: { amount: 3_000, method: 'NAQD' },
      });
      const foreign = await createOrderFixture(app, adminToken, {
        customer_id: customerId,
        warehouse_id: foreignWarehouseId,
        items: [{ product_id: productId, quantity: 1 }],
      });
      ownOrderId = own.id;
      foreignOrderId = foreign.id;
      createdOrderIds.push(ownOrderId, foreignOrderId);
    }, 60_000);

    afterAll(async () => {
      await dataSource.getRepository(User).delete(lonely.id);
      // The foreign order and warehouse are removed here; the suite afterAll cleans the rest.
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
        await dataSource.getRepository(OrderItem).delete({ order_id: foreignOrderId });
        await dataSource.getRepository(Order).delete(foreignOrderId);
        await dataSource.getRepository(StockMovement).delete({ warehouse_id: foreignWarehouseId });
        await dataSource.getRepository(Stock).delete({ warehouse_id: foreignWarehouseId });
        await dataSource.getRepository(Warehouse).delete(foreignWarehouseId);
      });
    });

    const get = (role: UserRole, path: string) =>
      request(app.getHttpServer()).get(`/api/v1${path}`).set('Authorization', `Bearer ${tokenFor(role)}`);

    it('GET /orders — the keeper lists only orders of his warehouse; an ADMIN sees both', async () => {
      const asKeeper = await get(UserRole.OMBORCHI, `/orders?customerId=${customerId}&limit=100`).expect(200);
      const keeperIds = asKeeper.body.data.map((o: { id: number }) => o.id);
      expect(keeperIds).toContain(ownOrderId);
      expect(keeperIds).not.toContain(foreignOrderId);
      expect(asKeeper.body.data.every((o: { warehouse_id: number }) => o.warehouse_id === warehouseId)).toBe(true);

      const asAdmin = await get(UserRole.ADMIN, `/orders?customerId=${customerId}&limit=100`).expect(200);
      const adminIds = asAdmin.body.data.map((o: { id: number }) => o.id);
      expect(adminIds).toEqual(expect.arrayContaining([ownOrderId, foreignOrderId]));
    });

    it('GET /orders?warehouseId=<foreign> — an explicit foreign filter does not widen the scope', async () => {
      const res = await get(UserRole.OMBORCHI, `/orders?warehouseId=${foreignWarehouseId}`).expect(200);
      expect(res.body.data).toEqual([]);
    });

    it('GET /orders/:id — a foreign warehouse order is 404 for the keeper, 200 for an ADMIN', async () => {
      await get(UserRole.OMBORCHI, `/orders/${foreignOrderId}`).expect(404);
      await get(UserRole.ADMIN, `/orders/${foreignOrderId}`).expect(200);
      await get(UserRole.OMBORCHI, `/orders/${ownOrderId}`).expect(200);
    });

    it('a foreign warehouse order assigned to the keeper is visible and completable by him only', async () => {
      await get(UserRole.OMBORCHI, `/orders/${foreignOrderId}`).expect(404);
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${foreignOrderId}/delivery`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
        .send({ delivery_user_id: sessions[UserRole.OMBORCHI].id })
        .expect(200);
      await get(UserRole.OMBORCHI, `/orders/${foreignOrderId}`).expect(200);
      const list = await get(UserRole.OMBORCHI, '/orders').expect(200);
      expect(list.body.data.map((row: { id: number }) => row.id)).toContain(foreignOrderId);
      await request(app.getHttpServer())
        .patch(`/api/v1/orders/${foreignOrderId}/delivery/complete`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);
    });

    it('GET /warehouses — the keeper lists and opens only the warehouses he manages', async () => {
      const list = await get(UserRole.OMBORCHI, '/warehouses?limit=100').expect(200);
      const ids = list.body.data.map((w: { id: number }) => w.id);
      expect(ids).toContain(warehouseId);
      expect(ids).not.toContain(foreignWarehouseId);
      await get(UserRole.OMBORCHI, `/warehouses/${warehouseId}`).expect(200);
      await get(UserRole.OMBORCHI, `/warehouses/${foreignWarehouseId}`).expect(404);
      const admin = await get(UserRole.ADMIN, '/warehouses?limit=100').expect(200);
      expect(admin.body.data.map((w: { id: number }) => w.id)).toContain(foreignWarehouseId);
    });

    it('GET /warehouses — a keeper who manages none gets an empty list', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/warehouses?limit=100')
        .set('Authorization', `Bearer ${lonely.token}`)
        .expect(200);
      expect(res.body.data).toEqual([]);
    });

    it('a keeper who manages no warehouse sees no orders (never all of them)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/orders')
        .set('Authorization', `Bearer ${lonely.token}`)
        .expect(200);
      expect(res.body.data).toEqual([]);
      await request(app.getHttpServer())
        .get(`/api/v1/orders/${ownOrderId}`)
        .set('Authorization', `Bearer ${lonely.token}`)
        .expect(404);
    });

    it('GET /orders and /orders/:id — the keeper gets no money fields, no payments, no item prices', async () => {
      const list = await get(UserRole.OMBORCHI, `/orders?customerId=${customerId}`).expect(200);
      const row = list.body.data.find((o: { id: number }) => o.id === ownOrderId);
      for (const field of MONEY_FIELDS) expect(row, field).not.toHaveProperty(field);
      expect(row).toHaveProperty('order_number');
      expect(row.customer).toEqual(expect.objectContaining({ id: customerId, full_name: expect.any(String) }));

      const detail = (await get(UserRole.OMBORCHI, `/orders/${ownOrderId}`).expect(200)).body.data;
      for (const field of MONEY_FIELDS) expect(detail, field).not.toHaveProperty(field);
      expect(detail).not.toHaveProperty('payments');
      expect(detail.items.length).toBeGreaterThan(0);
      for (const item of detail.items) {
        for (const field of ITEM_MONEY_FIELDS) expect(item, field).not.toHaveProperty(field);
        expect(item).toHaveProperty('quantity');
      }
    });

    it('GET /orders?paymentStatus= — the keeper cannot probe the payment status through the filter', async () => {
      const res = await get(UserRole.OMBORCHI, `/orders?customerId=${customerId}&paymentStatus=TOLANGAN`).expect(200);
      expect(res.body.data.map((o: { id: number }) => o.id)).toContain(ownOrderId);
    });

    it.each([UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI])('%s keeps every money field', async (role) => {
      const detail = (await get(role, `/orders/${ownOrderId}`).expect(200)).body.data;
      for (const field of MONEY_FIELDS) expect(detail, field).toHaveProperty(field);
      expect(detail.payments.length).toBeGreaterThan(0);
      for (const item of detail.items) {
        for (const field of ITEM_MONEY_FIELDS) expect(item, field).toHaveProperty(field);
      }
    });
  });
});

/**
 * DE-FIX band 3/4 (D/E-bo'lim soha mutaxassisi qabul auditi) — kassir narx
 * override'i audit izi (RET-02/SYS-02) va qarz limiti bir martalik
 * override'i (RET-03), haqiqiy HTTP so'rovlari orqali (`POST /orders`).
 */
describe('DE-FIX band 3/4 — narx override audit va qarz limiti override (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let mainStoreId: number;
  const createdOrderIds: number[] = [];
  const createdProductIds: number[] = [];
  const createdCustomerIds: number[] = [];

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, `${SUFFIX}-defix34`);
    const adminToken = sessions[UserRole.ADMIN].token;

    categoryId = await createCategory(app, adminToken, `${SUFFIX}-defix34`);
    unitId = await createUnit(dataSource, `${SUFFIX}-defix34`);
    warehouseId = await createWarehouse(dataSource, `${SUFFIX}-defix34`);
  }, 60_000);

  afterAll(async () => {
    const orderItemRepo = dataSource.getRepository(OrderItem);
    if (createdOrderIds.length > 0) {
      await dataSource.getRepository(AuditLog).delete({ entity: 'orders', entity_id: In(createdOrderIds.map(String)) });
      await dataSource.getRepository(Payment).delete({ order_id: In(createdOrderIds) });
      await orderItemRepo.delete({ order_id: In(createdOrderIds) });
    }
    // MT-06 — RLS ostidagi jadvallarga ANIQ `mainStoreId` kontekstida.
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      if (createdOrderIds.length > 0) await dataSource.getRepository(Order).delete(createdOrderIds);
      if (createdProductIds.length > 0) {
        await dataSource.getRepository(StockMovement).delete({ product_id: In(createdProductIds) });
        await dataSource.getRepository(Product).delete(createdProductIds);
      }
      if (createdCustomerIds.length > 0) await dataSource.getRepository(Customer).delete(createdCustomerIds);
      await dataSource.getRepository(Warehouse).delete(warehouseId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  it("POST /orders — kassir standart narxdan FARQLI narx kiritsa, javobda list_price saqlanadi va PRICE_OVERRIDE audit yozuvi yaratiladi", async () => {
    const adminToken = sessions[UserRole.ADMIN].token;
    const product = await createProduct(app, adminToken, {
      suffix: `DEFIX3OV-${SUFFIX}`, categoryId, unitId, purchasePrice: 20_000, salePrice: 50_000,
    });
    createdProductIds.push(product.id);
    const customerId = await createCustomer(app, adminToken, `${SUFFIX}-defix3ov`);
    createdCustomerIds.push(customerId);
    await addStock(app, adminToken, { productId: product.id, warehouseId, quantity: 10 });

    const order = await createOrderFixture(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 40_000 }],
    });
    createdOrderIds.push(order.id as number);

    const items = order.items as { unit_price: number; list_price: number }[];
    expect(items[0]!.unit_price).toBe(40_000);
    expect(items[0]!.list_price).toBe(50_000);

    const audit = await dataSource.getRepository(AuditLog).findOne({
      where: { action: 'PRICE_OVERRIDE', entity: 'orders', entity_id: String(order.id) },
    });
    expect(audit).not.toBeNull();
    // Review finding: a store ADMIN only sees audit rows of their own store, so the row needs it.
    expect(audit!.store_id).toBe(mainStoreId);
  });

  it("POST /orders — narx o'zgartirilmasa PRICE_OVERRIDE audit yozuvi YARATILMAYDI", async () => {
    const adminToken = sessions[UserRole.ADMIN].token;
    const product = await createProduct(app, adminToken, {
      suffix: `DEFIX3NOOV-${SUFFIX}`, categoryId, unitId, purchasePrice: 10_000, salePrice: 25_000,
    });
    createdProductIds.push(product.id);
    const customerId = await createCustomer(app, adminToken, `${SUFFIX}-defix3noov`);
    createdCustomerIds.push(customerId);
    await addStock(app, adminToken, { productId: product.id, warehouseId, quantity: 10 });

    const order = await createOrderFixture(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1 }],
    });
    createdOrderIds.push(order.id as number);

    const audit = await dataSource.getRepository(AuditLog).findOne({
      where: { action: 'PRICE_OVERRIDE', entity: 'orders', entity_id: String(order.id) },
    });
    expect(audit).toBeNull();
  });

  it('POST /orders — SOTUVCHI allow_over_limit yuborsa E\'TIBORSIZ qoldiriladi (409, 403 EMAS)', async () => {
    const adminToken = sessions[UserRole.ADMIN].token;
    const product = await createProduct(app, adminToken, {
      suffix: `DEFIX4SOT-${SUFFIX}`, categoryId, unitId, purchasePrice: 50_000, salePrice: 80_000,
    });
    createdProductIds.push(product.id);
    const customerId = await createCustomer(app, adminToken, `${SUFFIX}-defix4sot`, { debt_limit: 100_000 });
    createdCustomerIds.push(customerId);
    await addStock(app, adminToken, { productId: product.id, warehouseId, quantity: 10 });

    const res = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: product.id, quantity: 2 }], // 160_000 > 100_000
        allow_over_limit: true,
      })
      .expect(409);
    expect(res.body.message).toContain('qarz limiti');
  });

  it("POST /orders — ADMIN allow_over_limit bilan limitdan oshgan sotuvni o'tkazadi, debt_limit O'ZGARMAYDI, DEBT_LIMIT_OVERRIDE audit yozuvi", async () => {
    const adminToken = sessions[UserRole.ADMIN].token;
    const product = await createProduct(app, adminToken, {
      suffix: `DEFIX4ADM-${SUFFIX}`, categoryId, unitId, purchasePrice: 50_000, salePrice: 80_000,
    });
    createdProductIds.push(product.id);
    const customerId = await createCustomer(app, adminToken, `${SUFFIX}-defix4adm`, { debt_limit: 100_000 });
    createdCustomerIds.push(customerId);
    await addStock(app, adminToken, { productId: product.id, warehouseId, quantity: 10 });

    const order = await createOrderFixture(app, adminToken, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 2 }], // 160_000 > 100_000
      allow_over_limit: true,
    });
    createdOrderIds.push(order.id as number);

    const customerRes = await request(app.getHttpServer())
      .get(`/api/v1/customers/${customerId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(customerRes.body.data.debt_limit).toBe(100_000);
    expect(customerRes.body.data.debt).toBe(160_000);

    const audit = await dataSource.getRepository(AuditLog).findOne({
      where: { action: 'DEBT_LIMIT_OVERRIDE', entity: 'orders', entity_id: String(order.id) },
    });
    expect(audit).not.toBeNull();
    expect(audit!.user_id).toBe(sessions[UserRole.ADMIN].id);
  });
});
