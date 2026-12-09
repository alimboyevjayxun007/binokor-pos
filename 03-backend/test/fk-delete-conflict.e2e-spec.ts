/**
 * DAT-05 (ACCEPTANCE.md, C-bo'lim) — `stock_movements`/`payments` bilan
 * bog'liq yozuvni o'chirishga urinish ilgari bazadagi FK `ON DELETE
 * RESTRICT` tufayli 500 (Internal Server Error) bilan qulardi (hech qanday
 * aniq xabarsiz). Endi `ProductsService`/`WarehousesService`/`UsersService`
 * oldindan tekshirib, aniq o'zbekcha xabar bilan 409 qaytaradi.
 *
 * ESLATMA: `products.e2e-spec.ts`/`warehouses.e2e-spec.ts`/`users.e2e-spec.ts`
 * nomlari ACCEPTANCE.mdda eslatilgan, lekin `users.e2e-spec.ts` ayni paytda
 * boshqa agent (B3) tomonidan boshqa maqsadda yozilayotgani uchun bu uchta
 * holat (mahsulot/ombor/foydalanuvchi) to'qnashuvsiz, ALOHIDA yangi faylga
 * jamlandi — qamrov bir xil, faqat joylashuv.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  Category, Order, OrderItem, Payment, Product, Stock, StockMovement, Unit, User, UserRole, Warehouse,
} from '../src/database/entities/index.js';
import { createAllRoleSessions, createRoleSession, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import {
  addStock, createCategory, createOrder, createUnit, createWarehouse, resolveMainStoreId, setWarehouseManager,
} from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe('DAT-05 — bog\'liq yozuv bilan DELETE -> 409 (500 emas)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  let adminToken: string;

  let categoryId: number;
  let unitId: number;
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
    adminToken = sessions[UserRole.ADMIN].token;

    categoryId = await createCategory(app, adminToken, SUFFIX);
    unitId = await createUnit(dataSource, SUFFIX);
  }, 60_000);

  afterAll(async () => {
    await deleteRoleSessions(dataSource, sessions);
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(Category).delete(categoryId),
    );
    await dataSource.getRepository(Unit).delete(unitId);
    await app.close();
  });

  describe('Mahsulot — stock_movements bilan bog\'langan', () => {
    let productId: number;
    let warehouseId: number;

    beforeAll(async () => {
      warehouseId = await createWarehouse(dataSource, `${SUFFIX}-prod`);
      const productRes = await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          sku: `E2E-DAT05-PROD-${SUFFIX}`,
          name: `E2E DAT-05 mahsulot ${SUFFIX}`,
          category_id: categoryId,
          unit_id: unitId,
          purchase_price: 1000,
          sale_price: 2000,
          min_stock: 1,
        })
        .expect(201);
      productId = productRes.body.data.id;

      // Sotuvda ISHTIROK ETMAYDI (orderItemCount=0), lekin KIRIM harakatida
      // ishtirok etadi — aynan shu holat ilgari 500 bilan qulagan.
      await addStock(app, adminToken, { productId, warehouseId, quantity: 5 });
    }, 30_000);

    afterAll(async () => {
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
        await dataSource.getRepository(StockMovement).delete({ product_id: productId });
        await dataSource.getRepository(Product).delete(productId);
        await dataSource.getRepository(Warehouse).delete(warehouseId);
      });
    });

    it("DELETE /products/:id -> 409 (500 emas), aniq o'zbekcha xabar", async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/products/${productId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
      expect(res.body.message).toContain('ombor harakatlari');
    });
  });

  describe('Ombor — stock_movements bilan bog\'langan', () => {
    let productId: number;
    let warehouseId: number;

    beforeAll(async () => {
      warehouseId = await createWarehouse(dataSource, `${SUFFIX}-wh`);
      const productRes = await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          sku: `E2E-DAT05-WH-${SUFFIX}`,
          name: `E2E DAT-05 ombor mahsuloti ${SUFFIX}`,
          category_id: categoryId,
          unit_id: unitId,
          purchase_price: 1000,
          sale_price: 2000,
          min_stock: 1,
        })
        .expect(201);
      productId = productRes.body.data.id;

      await addStock(app, adminToken, { productId, warehouseId, quantity: 5 });
      // Qoldiqni 0 ga qaytarish — `hasStock` (quantity>0) tekshiruvi EMAS,
      // aynan `stock_movements` tarixi FK cheklovi sinalishi uchun.
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Stock)
          .update({ warehouse_id: warehouseId, product_id: productId }, { quantity: 0 }),
      );
    }, 30_000);

    afterAll(async () => {
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
        await dataSource.getRepository(StockMovement).delete({ product_id: productId });
        await dataSource.getRepository(Product).delete(productId);
        await dataSource.getRepository(Warehouse).delete(warehouseId);
      });
    });

    it("DELETE /warehouses/:id -> 409 (500 emas), qoldiq 0 bo'lsa ham (harakat tarixi bor)", async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/warehouses/${warehouseId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
      expect(res.body.message).toContain('harakat');
    });
  });

  describe('Foydalanuvchi — stock_movements bilan bog\'langan', () => {
    let movementUser: RoleSession;
    let productId: number;
    let warehouseId: number;

    beforeAll(async () => {
      movementUser = await createRoleSession(app, dataSource, UserRole.OMBORCHI, `${SUFFIX}-mvuser`);
      warehouseId = await createWarehouse(dataSource, `${SUFFIX}-mvuser`);
      // ADR-12 — an OMBORCHI moves stock only in a warehouse he manages.
      await setWarehouseManager(dataSource, warehouseId, movementUser.id);
      const productRes = await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          sku: `E2E-DAT05-USR-MV-${SUFFIX}`,
          name: `E2E DAT-05 foydalanuvchi (harakat) ${SUFFIX}`,
          category_id: categoryId,
          unit_id: unitId,
          purchase_price: 1000,
          sale_price: 2000,
          min_stock: 1,
        })
        .expect(201);
      productId = productRes.body.data.id;

      // Harakat aynan OMBORCHI tokeni bilan — `stock_movements.user_id` shu
      // foydalanuvchiga ishora qiladi, uning o'zining sotuvlari YO'Q.
      await addStock(app, movementUser.token, { productId, warehouseId, quantity: 3 });
    }, 30_000);

    afterAll(async () => {
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
        await dataSource.getRepository(StockMovement).delete({ product_id: productId });
        await dataSource.getRepository(Product).delete(productId);
        await dataSource.getRepository(Warehouse).delete(warehouseId);
      });
      await dataSource.getRepository(User).delete(movementUser.id);
    });

    it("DELETE /users/:id -> 409 (sotuvi yo'q, lekin ombor harakati bor)", async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/users/${movementUser.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
      expect(res.body.message).toContain('harakat');
    });
  });

  describe('Foydalanuvchi — payments bilan bog\'langan', () => {
    let paymentUser: RoleSession;
    let customerId: number;
    let warehouseId: number;
    let productId: number;
    let orderId: number;

    beforeAll(async () => {
      paymentUser = await createRoleSession(app, dataSource, UserRole.MENEJER, `${SUFFIX}-payuser`);
      warehouseId = await createWarehouse(dataSource, `${SUFFIX}-payuser`);

      const customerRes = await request(app.getHttpServer())
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ full_name: `E2E DAT-05 mijoz ${SUFFIX}`, type: 'JISMONIY' })
        .expect(201);
      customerId = customerRes.body.data.id;

      const productRes = await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          sku: `E2E-DAT05-USR-PAY-${SUFFIX}`,
          name: `E2E DAT-05 foydalanuvchi (to'lov) ${SUFFIX}`,
          category_id: categoryId,
          unit_id: unitId,
          purchase_price: 1000,
          sale_price: 2000,
          min_stock: 1,
        })
        .expect(201);
      productId = productRes.body.data.id;
      await addStock(app, adminToken, { productId, warehouseId, quantity: 5 });

      // Sotuv ADMIN nomidan (dastlab to'lovsiz) yaratiladi — demak
      // `paymentUser`ning o'zining HECH QANDAY sotuvi yo'q.
      const order = await createOrder(app, adminToken, {
        customer_id: customerId,
        warehouse_id: warehouseId,
        discount: 0,
        items: [{ product_id: productId, quantity: 1 }],
      });
      orderId = order.id;

      // To'lov `paymentUser` (MENEJER) tokeni bilan qo'shiladi —
      // `payments.user_id` shu foydalanuvchiga ishora qiladi.
      await request(app.getHttpServer())
        .post(`/api/v1/orders/${orderId}/payments`)
        .set('Authorization', `Bearer ${paymentUser.token}`)
        .send({ amount: 1000, method: 'NAQD' })
        .expect(201);
    }, 30_000);

    afterAll(async () => {
      await dataSource.getRepository(Payment).delete({ order_id: orderId });
      await dataSource.getRepository(OrderItem).delete({ order_id: orderId });
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
        await dataSource.getRepository(Order).delete(orderId);
        await dataSource.getRepository(StockMovement).delete({ product_id: productId });
        await dataSource.getRepository(Product).delete(productId);
        await dataSource.getRepository(Warehouse).delete(warehouseId);
      });
      await dataSource.getRepository(User).delete(paymentUser.id);
    });

    it("DELETE /users/:id -> 409 (sotuvi yo'q, lekin to'lovlar tarixida ishtirok etgan)", async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/users/${paymentUser.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
      expect(res.body.message).toContain('to\'lov');
    });
  });
});
