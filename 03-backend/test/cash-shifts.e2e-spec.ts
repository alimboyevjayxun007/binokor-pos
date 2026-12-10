/**
 * POS-03 (ACCEPTANCE.md, E-bo'lim) — kassa smenasi (X/Z hisobot).
 * Ochish -> naqd sotuv -> X-hisobot -> yopish -> difference, rol matritsasi,
 * `CASH_SHIFT_REQUIRED` bayrog'i. Haqiqiy `binokor_test` bazasiga ulanadi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  CashRegister, CashShift, Category, Customer, FiscalReceipt, OrderItem, Payment, Product, StockMovement,
  Order, User, UserRole,
} from '../src/database/entities/index.js';
import { createTestApp } from './helpers/app.js';
import { createAllRoleSessions, createRoleSession, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import {
  addStock, createCategory, createCustomer, createOrder, createProduct, createUnit, createWarehouse,
  resolveMainStoreId,
} from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `cashshift-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

describe('POS-03 — kassa smenasi (X/Z hisobot, e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  let categoryId: number;
  let unitId: number;
  let customerId: number;
  let mainStoreId: number;
  const warehouseIds: number[] = [];
  const productIds: number[] = [];
  const orderIds: number[] = [];
  const shiftIds: number[] = [];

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
    customerId = await createCustomer(app, adminToken, SUFFIX);
  });

  afterAll(async () => {
    // MT-06 — RLS ostidagi jadvallarga tozalash ANIQ `mainStoreId` kontekstida.
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      if (shiftIds.length > 0) await dataSource.getRepository(CashShift).delete(shiftIds);
      if (orderIds.length > 0) {
        await dataSource.getRepository(FiscalReceipt).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Payment).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(OrderItem).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Order).delete(orderIds);
      }
      if (productIds.length > 0) {
        await dataSource.getRepository(StockMovement).delete({ product_id: In(productIds) });
        await dataSource.getRepository(Product).delete(productIds);
      }
      await dataSource.getRepository(Customer).delete(customerId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  // ADR-13 — a user may hold one open shift at a time, and every test opens shifts with the
  // same seller: close whatever a test left open so the next one starts clean.
  afterEach(async () => {
    if (shiftIds.length === 0) return;
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(CashShift).update({ id: In(shiftIds), status: 'OCHIQ' }, { status: 'YOPIQ', closed_at: new Date() }),
    );
  });

  async function freshWarehouse(): Promise<number> {
    const id = await createWarehouse(dataSource, `${SUFFIX}-${warehouseIds.length}`);
    warehouseIds.push(id);
    return id;
  }

  it('POST /cash-shifts — ochish, keyin bir xil ombor uchun ikkinchi ochish 409', async () => {
    const warehouseId = await freshWarehouse();
    const res = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({ warehouse_id: warehouseId, starting_cash: 100_000 })
      .expect(201);
    shiftIds.push(res.body.data.id);
    expect(res.body.data.status).toBe('OCHIQ');
    expect(res.body.data.starting_cash).toBe(100_000);

    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ warehouse_id: warehouseId, starting_cash: 0 })
      .expect(409);
    expect(dupRes.body.message).toContain('ochiq kassa smenasi');
  });

  /**
   * NACHALNIK KO'RIGI — HAQIQIY poyga holati sinovi (ketma-ket emas,
   * `Promise.all` bilan AYNAN BIR VAQTDA). `open()` o'zi `pessimistic_write`
   * ishlatmaydi (kommentga qarang — DB qisman UNIQUE indeksi
   * `uq_cash_shifts_one_open_per_warehouse`ga tayanadi), shuning uchun
   * bu haqiqiy parallel so'rov ostida ham DB darajasida bitta g'olib
   * bo'lishini RAQAM bilan tasdiqlaydi (oldingi test faqat ketma-ket
   * ikki so'rovni tekshirardi — bu haqiqiy poyga emas edi).
   */
  it('10 TA PARALLEL POST /cash-shifts — bir xil ombor uchun AYNAN BITTASI 201 oladi, qolgani 409', async () => {
    const warehouseId = await freshWarehouse();
    const attempts = 10;
    const results = await Promise.all(
      Array.from({ length: attempts }, (_, i) =>
        request(app.getHttpServer())
          .post('/api/v1/cash-shifts')
          .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
          .send({ warehouse_id: warehouseId, starting_cash: 1000 * i }),
      ),
    );
    const succeeded = results.filter((r) => r.status === 201);
    const conflicted = results.filter((r) => r.status === 409);
    expect(succeeded.length).toBe(1);
    expect(conflicted.length).toBe(attempts - 1);
    shiftIds.push(succeeded[0]!.body.data.id);

    // DB'da ham haqiqatda faqat BITTA OCHIQ smena qolgani tasdiqlanadi.
    const openCount = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(CashShift).count({ where: { warehouse_id: warehouseId, status: 'OCHIQ' } }),
    );
    expect(openCount).toBe(1);
  });

  it('OMBORCHI kassa smenasini ocha olmaydi (403)', async () => {
    const warehouseId = await freshWarehouse();
    await request(app.getHttpServer())
      .post('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.OMBORCHI].token}`)
      .send({ warehouse_id: warehouseId, starting_cash: 0 })
      .expect(403);
  });

  it("ochish -> naqd sotuv -> X-hisobot (kutilgan = boshlang'ich + naqd to'lov) -> yopish -> difference", async () => {
    const warehouseId = await freshWarehouse();
    const openRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({ warehouse_id: warehouseId, starting_cash: 50_000 })
      .expect(201);
    const shiftId = openRes.body.data.id;
    shiftIds.push(shiftId);

    const product = await createProduct(app, sessions[UserRole.ADMIN].token, {
      suffix: `CASH-${SUFFIX}`, categoryId, unitId, purchasePrice: 10_000, salePrice: 30_000,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 10 });

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 30_000 }],
      payment: { amount: 30_000, method: 'NAQD' },
    });
    orderIds.push(order.id as number);

    const xReport = await request(app.getHttpServer())
      .get('/api/v1/cash-shifts/current')
      .query({ warehouseId })
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .expect(200);
    // 50 000 (boshlang'ich) + 30 000 (naqd to'lov) = 80 000. Smena hali OCHIQ.
    expect(xReport.body.data.expected_cash).toBe(80_000);
    expect(xReport.body.data.status).toBe('OCHIQ');

    const closeRes = await request(app.getHttpServer())
      .patch(`/api/v1/cash-shifts/${shiftId}/close`)
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({ actual_cash: 78_000 })
      .expect(200);
    expect(closeRes.body.data.status).toBe('YOPIQ');
    expect(closeRes.body.data.expected_cash).toBe(80_000);
    expect(closeRes.body.data.actual_cash).toBe(78_000);
    // Kamomad: 78 000 - 80 000 = -2000.
    expect(closeRes.body.data.difference).toBe(-2_000);

    // Yopilgan smenani qayta yopishga urinish -> 409, natija o'zgarmas.
    await request(app.getHttpServer())
      .patch(`/api/v1/cash-shifts/${shiftId}/close`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ actual_cash: 999_999 })
      .expect(409);

    // ACCEPTANCE.md POS-03 — Z-hisobot yopilgandan keyin O'ZGARMAS: xuddi
    // shu ombor/oynaga tushadigan YANGI naqd to'lov (masalan keyingi,
    // YANGI smenadagi sotuv) paydo bo'lsa ham, YOPILGAN smenaning
    // SAQLANGAN `expected_cash`/`difference`i qayta hisoblanib
    // o'zgarmasligi kerak (`findAll`/`GET /cash-shifts` DB'dagi
    // ustunlarni o'qiydi, `computeExpectedCash`ni QAYTA chaqirmaydi).
    const newShiftRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({ warehouse_id: warehouseId, starting_cash: 0 })
      .expect(201);
    shiftIds.push(newShiftRes.body.data.id);
    const extraOrder = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 30_000 }],
      payment: { amount: 30_000, method: 'NAQD' },
    });
    orderIds.push(extraOrder.id as number);

    const historyRes = await request(app.getHttpServer())
      .get('/api/v1/cash-shifts')
      .query({ warehouseId })
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .expect(200);
    const closedRow = historyRes.body.data.find((row: { id: number }) => row.id === shiftId);
    expect(closedRow.expected_cash).toBe(80_000);
    expect(closedRow.difference).toBe(-2_000);
  });

  /**
   * NACHALNIK KO'RIGI — HAQIQIY poyga holati: BIR XIL ochiq smenaga
   * BIR VAQTDA 8 ta `close` so'rovi yuborilsa, `pessimistic_write` qulfi
   * tufayli ular KETMA-KET ishlanadi — AYNAN BITTASI 200 (haqiqiy
   * yopish), qolgani 409 ("allaqachon yopilgan") olishi SHART. Tuzatishdan
   * OLDIN (qulfsiz) bu holatda bir nechta so'rov 200 olib, bir-birining
   * `actual_cash`/`difference`ini "lost update" bilan EZIB yuborishi
   * mumkin edi.
   */
  it('8 TA PARALLEL PATCH /:id/close — bir xil smenaga AYNAN BITTASI 200 oladi, qolgani 409', async () => {
    const warehouseId = await freshWarehouse();
    const openRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({ warehouse_id: warehouseId, starting_cash: 10_000 })
      .expect(201);
    const shiftId = openRes.body.data.id;
    shiftIds.push(shiftId);

    const attempts = 8;
    const results = await Promise.all(
      Array.from({ length: attempts }, (_, i) =>
        request(app.getHttpServer())
          .patch(`/api/v1/cash-shifts/${shiftId}/close`)
          .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
          .send({ actual_cash: 10_000 + i }),
      ),
    );
    const succeeded = results.filter((r) => r.status === 200);
    const conflicted = results.filter((r) => r.status === 409);
    expect(succeeded.length).toBe(1);
    expect(conflicted.length).toBe(attempts - 1);

    // Natija DB darajasida ham izchil — faqat BITTA yopilish qayd etilgan,
    // `actual_cash` g'olib so'rovnikiga teng (boshqasi bilan "aralashmagan").
    const row = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(CashShift).findOneOrFail({ where: { id: shiftId } }),
    );
    expect(row.status).toBe('YOPIQ');
    expect(row.actual_cash).toBe(succeeded[0]!.body.data.actual_cash);
  });

  it("boshqa SOTUVCHI o'zi ochmagan smenani yopa olmaydi (403), ADMIN/MENEJER esa yopa oladi", async () => {
    const warehouseId = await freshWarehouse();
    const openRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({ warehouse_id: warehouseId, starting_cash: 0 })
      .expect(201);
    const shiftId = openRes.body.data.id;
    shiftIds.push(shiftId);

    const secondSotuvchi = await createRoleSession(app, dataSource, UserRole.SOTUVCHI, `${SUFFIX}-second`);
    try {
      await request(app.getHttpServer())
        .patch(`/api/v1/cash-shifts/${shiftId}/close`)
        .set('Authorization', `Bearer ${secondSotuvchi.token}`)
        .send({ actual_cash: 5_000 })
        .expect(403);

      await request(app.getHttpServer())
        .patch(`/api/v1/cash-shifts/${shiftId}/close`)
        .set('Authorization', `Bearer ${sessions[UserRole.MENEJER].token}`)
        .send({ actual_cash: 5_000 })
        .expect(200);
    } finally {
      await dataSource.getRepository(User).delete(secondSotuvchi.id);
    }
  });

  it("GET /cash-shifts/current — SOTUVCHI faqat o'z smenasini ko'radi (boshqasiniki 404), MENEJER har qandayini", async () => {
    const warehouseId = await freshWarehouse();
    const openRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({ warehouse_id: warehouseId, starting_cash: 0 })
      .expect(201);
    const shiftId = openRes.body.data.id;
    shiftIds.push(shiftId);

    const otherSotuvchi = await createRoleSession(app, dataSource, UserRole.SOTUVCHI, `${SUFFIX}-viewer`);
    try {
      await request(app.getHttpServer())
        .get('/api/v1/cash-shifts/current')
        .query({ warehouseId })
        .set('Authorization', `Bearer ${otherSotuvchi.token}`)
        .expect(404);

      const own = await request(app.getHttpServer())
        .get('/api/v1/cash-shifts/current')
        .query({ warehouseId })
        .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
        .expect(200);
      expect(own.body.data.id).toBe(shiftId);

      const managerView = await request(app.getHttpServer())
        .get('/api/v1/cash-shifts/current')
        .query({ warehouseId })
        .set('Authorization', `Bearer ${sessions[UserRole.MENEJER].token}`)
        .expect(200);
      expect(managerView.body.data.id).toBe(shiftId);
    } finally {
      await dataSource.getRepository(User).delete(otherSotuvchi.id);
    }
  });

  it("ACCEPTANCE chekka holat: ADMIN ochiq qolgan smenani majburan yopadi — actual_cash/difference NULL, is_forced=true", async () => {
    const warehouseId = await freshWarehouse();
    const openRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({ warehouse_id: warehouseId, starting_cash: 20_000 })
      .expect(201);
    const shiftId = openRes.body.data.id;
    shiftIds.push(shiftId);

    const forceRes = await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shiftId}/force-close`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .expect(200);
    expect(forceRes.body.data.status).toBe('YOPIQ');
    expect(forceRes.body.data.is_forced).toBe(true);
    expect(forceRes.body.data.actual_cash).toBeNull();
    expect(forceRes.body.data.difference).toBeNull();

    // MENEJER majburan yopa olmaydi — faqat ADMIN.
    const warehouseId2 = await freshWarehouse();
    const openRes2 = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({ warehouse_id: warehouseId2, starting_cash: 0 })
      .expect(201);
    shiftIds.push(openRes2.body.data.id);
    await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${openRes2.body.data.id}/force-close`)
      .set('Authorization', `Bearer ${sessions[UserRole.MENEJER].token}`)
      .expect(403);
  });

  it('GET /cash-shifts — faqat ADMIN/MENEJER ko\'radi (SOTUVCHI 403)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.MENEJER].token}`)
      .expect(200);
  });
});

/**
 * `CASH_SHIFT_REQUIRED=true` — ALOHIDA ilova nusxasi (`fiscal.e2e-spec.ts`
 * dagi `FISCAL_ENFORCEMENT=BLOCK` bloki bilan BIR XIL uslub): konfiguratsiya
 * `ConfigModule` ishga tushganda O'QILADI, shuning uchun flag faqat YANGI
 * `Test.createTestingModule` nusxasida ta'sir qiladi.
 */
describe('POS-03 — CASH_SHIFT_REQUIRED=true (alohida ilova nusxasi)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let customerId: number;
  let productId: number;
  let mainStoreId: number;

  const SUFFIX_REQ = `csr${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const originalFlag = process.env.CASH_SHIFT_REQUIRED;

  beforeAll(async () => {
    process.env.CASH_SHIFT_REQUIRED = 'true';

    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX_REQ);
    const adminToken = sessions[UserRole.ADMIN].token;
    categoryId = await createCategory(app, adminToken, SUFFIX_REQ);
    unitId = await createUnit(dataSource, SUFFIX_REQ);
    warehouseId = await createWarehouse(dataSource, SUFFIX_REQ);
    customerId = await createCustomer(app, adminToken, SUFFIX_REQ);
    const product = await createProduct(app, adminToken, {
      suffix: SUFFIX_REQ, categoryId, unitId, purchasePrice: 10_000, salePrice: 25_000,
    });
    productId = product.id;
    await addStock(app, adminToken, { productId, warehouseId, quantity: 10 });
  });

  afterAll(async () => {
    process.env.CASH_SHIFT_REQUIRED = originalFlag;
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      if (warehouseId) await dataSource.getRepository(CashShift).delete({ warehouse_id: warehouseId });
      if (productId) {
        await dataSource.getRepository(StockMovement).delete({ product_id: productId });
        await dataSource.getRepository(Product).delete(productId);
      }
      if (customerId) await dataSource.getRepository(Customer).delete(customerId);
      if (categoryId) await dataSource.getRepository(Category).delete(categoryId);
    });
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  it('ochiq smena YO\'Q holatda naqd to\'lovli yangi sotuv 409 bilan rad etiladi', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: productId, quantity: 1, unit_price: 25_000 }],
        payment: { amount: 25_000, method: 'NAQD' },
      })
      .expect(409);
    expect(JSON.stringify(res.body.message)).toContain('kassa smena');
  });

  it("boshqa to'lov usuli (PLASTIK) smenasiz ham davom etadi — faqat NAQD tekshiriladi", async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: productId, quantity: 1, unit_price: 25_000 }],
        payment: { amount: 25_000, method: 'PLASTIK' },
      })
      .expect(201);
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(Order).delete(res.body.data.id),
    );
  });

  it('smena ochilgandan keyin naqd sotuv davom etadi', async () => {
    const openRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({ warehouse_id: warehouseId, starting_cash: 0 })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: productId, quantity: 1, unit_price: 25_000 }],
        payment: { amount: 25_000, method: 'NAQD' },
      })
      .expect(201);

    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(Order).delete(res.body.data.id);
      await dataSource.getRepository(CashShift).delete(openRes.body.data.id);
    });
  });

  it("kassali omborda naqd sotuv uchun O'Z smenasi kerak: hamkasbniki yetmaydi (409)", async () => {
    const adminToken = sessions[UserRole.ADMIN].token;
    const regWarehouse = await createWarehouse(dataSource, `${SUFFIX_REQ}-reg`);
    await addStock(app, adminToken, { productId, warehouseId: regWarehouse, quantity: 5 });
    const registerIds: number[] = [];
    for (const name of ['Kassa R1', 'Kassa R2']) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/cash-registers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ warehouse_id: regWarehouse, name })
        .expect(201);
      registerIds.push(res.body.data.id as number);
    }
    const colleague = await createRoleSession(app, dataSource, UserRole.SOTUVCHI, `${SUFFIX_REQ}-regcol`);
    const sell = () =>
      request(app.getHttpServer())
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
        .send({
          customer_id: customerId,
          warehouse_id: regWarehouse,
          items: [{ product_id: productId, quantity: 1, unit_price: 25_000 }],
          payment: { amount: 25_000, method: 'NAQD' },
        });
    try {
      await request(app.getHttpServer())
        .post('/api/v1/cash-shifts')
        .set('Authorization', `Bearer ${colleague.token}`)
        .send({ warehouse_id: regWarehouse, cash_register_id: registerIds[0] })
        .expect(201);
      const refused = await sell().expect(409);
      expect(refused.body.message).toBe("Naqd sotuv uchun avval o'z kassangizda smena oching");

      await request(app.getHttpServer())
        .post('/api/v1/cash-shifts')
        .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
        .send({ warehouse_id: regWarehouse, cash_register_id: registerIds[1] })
        .expect(201);
      const sold = await sell().expect(201);
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Order).delete(sold.body.data.id),
      );
    } finally {
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
        await dataSource.getRepository(CashShift).delete({ warehouse_id: regWarehouse });
        await dataSource.getRepository(CashRegister).delete({ id: In(registerIds) });
      });
      await dataSource.getRepository(User).delete(colleague.id);
    }
  });

  // The open-shift check for a cash sale stays per warehouse: hiding a colleague's shift
  // from GET /current must not block the colleague's own cash sales in that warehouse.
  it("hamkasb ochgan smena ostida boshqa SOTUVCHI ham naqd sota oladi (tekshiruv ombor bo'yicha)", async () => {
    const colleague = await createRoleSession(app, dataSource, UserRole.SOTUVCHI, `${SUFFIX_REQ}-col`);
    let shiftId: number | undefined;
    try {
      const openRes = await request(app.getHttpServer())
        .post('/api/v1/cash-shifts')
        .set('Authorization', `Bearer ${colleague.token}`)
        .send({ warehouse_id: warehouseId, starting_cash: 0 })
        .expect(201);
      shiftId = openRes.body.data.id as number;

      const res = await request(app.getHttpServer())
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
        .send({
          customer_id: customerId,
          warehouse_id: warehouseId,
          items: [{ product_id: productId, quantity: 1, unit_price: 25_000 }],
          payment: { amount: 25_000, method: 'NAQD' },
        })
        .expect(201);
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Order).delete(res.body.data.id),
      );
    } finally {
      if (shiftId !== undefined) {
        const id = shiftId;
        await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
          dataSource.getRepository(CashShift).delete(id),
        );
      }
      await dataSource.getRepository(User).delete(colleague.id);
    }
  });
});

/**
 * ADR-13 — shifts bound to cash registers: a warehouse with active registers
 * requires one, a register holds one open shift, a user holds one open shift.
 */
describe('ADR-13 — kassa apparatiga bog\'langan smena (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  let mainStoreId: number;
  const SUFFIX_REG = `csreg${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const extraUsers: RoleSession[] = [];
  const registerIds: number[] = [];
  const warehouseIds: number[] = [];
  const orderIds: number[] = [];
  let categoryId: number;
  let unitId: number;
  let customerId: number;
  let productId: number;

  const post = (token: string, path: string, body: object) =>
    request(app.getHttpServer()).post(`/api/v1${path}`).set('Authorization', `Bearer ${token}`).send(body);
  const get = (token: string, path: string) =>
    request(app.getHttpServer()).get(`/api/v1${path}`).set('Authorization', `Bearer ${token}`);

  async function warehouse(): Promise<number> {
    const id = await createWarehouse(dataSource, `${SUFFIX_REG}-${warehouseIds.length}`);
    warehouseIds.push(id);
    return id;
  }

  async function register(warehouseId: number, name: string, extra: object = {}): Promise<number> {
    const res = await post(sessions[UserRole.ADMIN].token, '/cash-registers', { warehouse_id: warehouseId, name, ...extra }).expect(201);
    registerIds.push(res.body.data.id as number);
    return res.body.data.id as number;
  }

  async function seller(tag: string): Promise<RoleSession> {
    const session = await createRoleSession(app, dataSource, UserRole.SOTUVCHI, `${SUFFIX_REG}-${tag}`);
    extraUsers.push(session);
    return session;
  }

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX_REG);
    const adminToken = sessions[UserRole.ADMIN].token;
    categoryId = await createCategory(app, adminToken, SUFFIX_REG);
    unitId = await createUnit(dataSource, SUFFIX_REG);
    customerId = await createCustomer(app, adminToken, SUFFIX_REG);
    const product = await createProduct(app, adminToken, {
      suffix: `REG-${SUFFIX_REG}`, categoryId, unitId, purchasePrice: 10_000, salePrice: 30_000,
    });
    productId = product.id;
  });

  afterAll(async () => {
    const userIds = [...Object.values(sessions), ...extraUsers].map((s) => s.id);
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(CashShift).delete({ opened_by: In(userIds) });
      if (orderIds.length > 0) {
        await dataSource.getRepository(FiscalReceipt).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Payment).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(OrderItem).delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Order).delete(orderIds);
      }
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Customer).delete(customerId);
      await dataSource.getRepository(Category).delete(categoryId);
      if (registerIds.length > 0) await dataSource.getRepository(CashRegister).delete({ id: In(registerIds) });
    });
    await runWithTenantContext({ storeId: null, bypass: true }, async () => {
      if (extraUsers.length > 0) await dataSource.getRepository(User).delete(extraUsers.map((s) => s.id));
    });
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  it("omborda faol kassa bo'lsa kassa majburiy (400), boshqa ombor kassasi 400, mavjud bo'lmagan kassa 404", async () => {
    const w1 = await warehouse();
    const w2 = await warehouse();
    await register(w1, 'Kassa 1');
    const r2 = await register(w2, 'Kassa 2');
    const token = sessions[UserRole.SOTUVCHI].token;

    const required = await post(token, '/cash-shifts', { warehouse_id: w1, starting_cash: 0 }).expect(400);
    expect(required.body.message).toBe('Bu omborda kassa apparatlari bor — smena ochish uchun kassani tanlang');

    const wrong = await post(token, '/cash-shifts', { warehouse_id: w1, cash_register_id: r2 }).expect(400);
    expect(wrong.body.message).toBe('Tanlangan kassa bu omborga tegishli emas');

    await post(token, '/cash-shifts', { warehouse_id: w1, cash_register_id: 2_000_000_000 }).expect(404);

    const w3 = await warehouse();
    const notExpected = await post(token, '/cash-shifts', { warehouse_id: w3, cash_register_id: r2 }).expect(400);
    expect(notExpected.body.message).toBe('Tanlangan kassa bu omborga tegishli emas');
  });

  it("nofaol kassa bilan ochib bo'lmaydi; kassasi faqat nofaol ombor eski tartibda ishlaydi", async () => {
    const w = await warehouse();
    const r = await register(w, 'Eski kassa', { is_active: false });
    const s = await seller('inactive');
    const res = await post(s.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r }).expect(400);
    expect(res.body.message).toBe("Bu omborda faol kassa apparati yo'q — smena kassasiz ochiladi");
    const opened = await post(s.token, '/cash-shifts', { warehouse_id: w, starting_cash: 0 }).expect(201);
    expect(opened.body.data.cash_register).toBeNull();
    expect(opened.body.data.cash_register_id).toBeNull();
  });

  it("bitta kassada bitta ochiq smena, bir omborda ikki kassa — ikki smena; javobda cash_register", async () => {
    const w = await warehouse();
    const r1 = await register(w, 'Kassa A', { paper_width: 58, printer_connection: 'NETWORK', printer_host: '192.168.1.60' });
    const r2 = await register(w, 'Kassa B');
    const s1 = await seller('one');
    const s2 = await seller('two');

    const first = await post(s1.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r1, starting_cash: 1000 }).expect(201);
    expect(first.body.data.cash_register_id).toBe(r1);
    expect(first.body.data.cash_register).toEqual({ id: r1, name: 'Kassa A', paper_width: 58, printer_connection: 'NETWORK' });

    const taken = await post(s2.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r1 }).expect(409);
    expect(taken.body.message).toBe('Bu kassada allaqachon ochiq smena mavjud');

    await post(s2.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r2 }).expect(201);

    // GET /current?cashRegisterId= — the manager picks a register; a seller still sees only his own shift.
    const managerView = await get(sessions[UserRole.MENEJER].token, `/cash-shifts/current?warehouseId=${w}&cashRegisterId=${r2}`).expect(200);
    expect(managerView.body.data.cash_register.id).toBe(r2);
    expect(managerView.body.data.opened_by).toBe(s2.id);
    await get(s1.token, `/cash-shifts/current?warehouseId=${w}&cashRegisterId=${r2}`).expect(404);
    const own = await get(s1.token, `/cash-shifts/current?warehouseId=${w}&cashRegisterId=${r1}`).expect(200);
    expect(own.body.data.id).toBe(first.body.data.id);

    const history = await get(sessions[UserRole.ADMIN].token, `/cash-shifts?warehouseId=${w}`).expect(200);
    const row = (history.body.data as { id: number; cash_register: { id: number } | null }[]).find((r) => r.id === first.body.data.id);
    expect(row?.cash_register?.id).toBe(r1);
  });

  it('bitta foydalanuvchida bitta ochiq smena — boshqa omborda ham 409', async () => {
    const w1 = await warehouse();
    const w2 = await warehouse();
    const r1 = await register(w1, 'Kassa 1');
    const s = await seller('per-user');
    await post(s.token, '/cash-shifts', { warehouse_id: w1, cash_register_id: r1 }).expect(201);

    const res = await post(s.token, '/cash-shifts', { warehouse_id: w2, starting_cash: 0 }).expect(409);
    expect(res.body.message).toBe('Sizda allaqachon ochiq kassa smenasi bor — yangisini ochishdan oldin uni yoping');
  });

  it("PARALLEL: bir kassaga 5 sotuvchi — AYNAN BITTASI 201; bir sotuvchi ikki kassaga — AYNAN BITTASI 201", async () => {
    const w = await warehouse();
    const r1 = await register(w, 'Kassa P1');
    const r2 = await register(w, 'Kassa P2');
    const r3 = await register(w, 'Kassa P3');
    const sellers = await Promise.all([0, 1, 2, 3, 4].map((i) => seller(`race${i}`)));

    const sameRegister = await Promise.all(
      sellers.map((s) => post(s.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r1 })),
    );
    expect(sameRegister.filter((r) => r.status === 201)).toHaveLength(1);
    expect(sameRegister.filter((r) => r.status === 409)).toHaveLength(sellers.length - 1);

    const loser = sellers.find((_, i) => sameRegister[i]!.status === 409)!;
    const sameUser = await Promise.all([
      post(loser.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r2 }),
      post(loser.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r3 }),
    ]);
    expect(sameUser.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);

    const openForLoser = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(CashShift).count({ where: { opened_by: loser.id, status: 'OCHIQ' } }),
    );
    expect(openForLoser).toBe(1);
  });

  it("kassada ochiq smena bo'lsa uni nofaol qilib bo'lmaydi (409)", async () => {
    const w = await warehouse();
    const r = await register(w, 'Kassa band');
    const s = await seller('deactivate');
    await post(s.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r }).expect(201);
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/cash-registers/${r}`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ is_active: false })
      .expect(409);
    expect(res.body.message).toBe("Bu kassada ochiq smena bor — nofaol qilishdan oldin smenani yoping");
  });
  it("bir omborda ikki kassa smenasi: har smenaning kutilgan naqdi faqat o'z kassirining to'lovlari", async () => {
    const w = await warehouse();
    const r1 = await register(w, 'Kassa naqd 1');
    const r2 = await register(w, 'Kassa naqd 2');
    const s1 = await seller('cash1');
    const s2 = await seller('cash2');
    await addStock(app, sessions[UserRole.ADMIN].token, { productId, warehouseId: w, quantity: 10 });

    const shift1 = await post(s1.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r1, starting_cash: 10_000 }).expect(201);
    await post(s2.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r2, starting_cash: 20_000 }).expect(201);

    const sale = async (token: string, quantity: number) => {
      const order = await createOrder(app, token, {
        customer_id: customerId,
        warehouse_id: w,
        items: [{ product_id: productId, quantity, unit_price: 30_000 }],
        payment: { amount: 30_000 * quantity, method: 'NAQD' },
      });
      orderIds.push(order.id as number);
    };
    await sale(s1.token, 1);
    await sale(s2.token, 2);

    const x1 = await get(s1.token, `/cash-shifts/current?warehouseId=${w}&cashRegisterId=${r1}`).expect(200);
    expect(x1.body.data.expected_cash).toBe(40_000); // 10 000 + 30 000, not the colleague's 60 000
    const x2 = await get(s2.token, `/cash-shifts/current?warehouseId=${w}&cashRegisterId=${r2}`).expect(200);
    expect(x2.body.data.expected_cash).toBe(80_000); // 20 000 + 60 000

    const closed = await request(app.getHttpServer())
      .patch(`/api/v1/cash-shifts/${shift1.body.data.id as number}/close`)
      .set('Authorization', `Bearer ${s1.token}`)
      .send({ actual_cash: 40_000 })
      .expect(200);
    expect(closed.body.data.expected_cash).toBe(40_000);
    expect(closed.body.data.difference).toBe(0);
  });

  it("GET /current kassasiz: o'z smenasi birinchi, MENEJER o'zinikisiz eng oxirgi ochilganini oladi", async () => {
    const w = await warehouse();
    const r1 = await register(w, 'Kassa joriy 1');
    const r2 = await register(w, 'Kassa joriy 2');
    const r3 = await register(w, 'Kassa joriy 3');
    const s1 = await seller('cur1');
    const s2 = await seller('cur2');
    await post(s1.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r1 }).expect(201);
    const later = await post(s2.token, '/cash-shifts', { warehouse_id: w, cash_register_id: r2 }).expect(201);

    const manager = sessions[UserRole.MENEJER].token;
    const latest = await get(manager, `/cash-shifts/current?warehouseId=${w}`).expect(200);
    expect(latest.body.data.id).toBe(later.body.data.id);

    const own = await post(manager, '/cash-shifts', { warehouse_id: w, cash_register_id: r3 }).expect(201);
    const mine = await get(manager, `/cash-shifts/current?warehouseId=${w}`).expect(200);
    expect(mine.body.data.id).toBe(own.body.data.id);

    const first = await get(s1.token, `/cash-shifts/current?warehouseId=${w}`).expect(200);
    expect(first.body.data.opened_by).toBe(s1.id);
  });
});
