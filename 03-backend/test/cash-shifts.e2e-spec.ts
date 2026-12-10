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
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  CashShift, Category, Customer, FiscalReceipt, OrderItem, Payment, Product, StockMovement,
  Order, User, UserRole,
} from '../src/database/entities/index.js';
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
