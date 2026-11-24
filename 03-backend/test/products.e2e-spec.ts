/**
 * SEC-02 (ACCEPTANCE.md, B-bo'lim) — tannarx (`purchase_price`) va undan
 * hisoblangan `value` (stock) OMBORCHI/SOTUVCHI javobida BUTUNLAY
 * bo'lmasligi kerak (`null` emas), ADMIN/MENEJER uchun esa to'liq qolishi
 * kerak. Haqiqiy `binokor_test` bazasiga ulanadi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Category, Product, StockMovement, Supplier, Unit, UserRole, Warehouse } from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import { addStock, createCategory, createSupplier, createWarehouse, createUnit, resolveMainStoreId } from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const ALL_ROLES = [UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI];
const PRICE_VISIBLE_ROLES = [UserRole.ADMIN, UserRole.MENEJER];
const PRICE_HIDDEN_ROLES = [UserRole.OMBORCHI, UserRole.SOTUVCHI];

describe("SEC-02 — tannarx niqoblash (e2e)", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let supplierId: number;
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
    supplierId = await createSupplier(app, adminToken, SUFFIX);

    const productRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `E2E-SEC02-${SUFFIX}`,
        name: `E2E SEC-02 mahsulot ${SUFFIX}`,
        category_id: categoryId,
        unit_id: unitId,
        supplier_id: supplierId,
        purchase_price: 40000,
        sale_price: 65000,
        min_stock: 100,
      })
      .expect(201);
    productId = productRes.body.data.id;

    // Kritik (KRITIK) holatga keltirish — min_stock=100, qoldiq=10 —
    // shuning uchun bu mahsulot `GET /products/low-stock` da ham ko'rinadi.
    await addStock(app, adminToken, { productId, warehouseId, quantity: 10 });
  }, 60_000);

  afterAll(async () => {
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Supplier).delete(supplierId);
      await dataSource.getRepository(Warehouse).delete(warehouseId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function authed(path: string, role: UserRole) {
    return request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${sessions[role].token}`);
  }

  describe('GET /products', () => {
    for (const role of PRICE_VISIBLE_ROLES) {
      it(`${role} uchun purchase_price to'liq`, async () => {
        const res = await authed(`/api/v1/products?search=E2E-SEC02-${SUFFIX}`, role).expect(200);
        const item = res.body.data.find((p: { id: number }) => p.id === productId);
        expect(item).toBeDefined();
        expect(item).toHaveProperty('purchase_price', 40000);
      });
    }
    for (const role of PRICE_HIDDEN_ROLES) {
      it(`${role} uchun purchase_price butunlay yo'q`, async () => {
        const res = await authed(`/api/v1/products?search=E2E-SEC02-${SUFFIX}`, role).expect(200);
        const item = res.body.data.find((p: { id: number }) => p.id === productId);
        expect(item).toBeDefined();
        expect(item).not.toHaveProperty('purchase_price');
        // sale_price niqoblanmaydi — ACCEPTANCE.md chekka holati
        expect(item).toHaveProperty('sale_price', 65000);
      });
    }
  });

  describe('GET /products/:id', () => {
    for (const role of PRICE_VISIBLE_ROLES) {
      it(`${role} uchun purchase_price to'liq`, async () => {
        const res = await authed(`/api/v1/products/${productId}`, role).expect(200);
        expect(res.body.data).toHaveProperty('purchase_price', 40000);
      });
    }
    for (const role of PRICE_HIDDEN_ROLES) {
      it(`${role} uchun purchase_price yo'q`, async () => {
        const res = await authed(`/api/v1/products/${productId}`, role).expect(200);
        expect(res.body.data).not.toHaveProperty('purchase_price');
      });
    }
  });

  describe('GET /products/low-stock', () => {
    for (const role of PRICE_VISIBLE_ROLES) {
      it(`${role} uchun purchase_price to'liq`, async () => {
        const res = await authed('/api/v1/products/low-stock?limit=200', role).expect(200);
        const item = res.body.data.find((p: { id: number }) => p.id === productId);
        expect(item).toBeDefined();
        expect(item).toHaveProperty('purchase_price', 40000);
      });
    }
    for (const role of PRICE_HIDDEN_ROLES) {
      it(`${role} uchun purchase_price yo'q`, async () => {
        const res = await authed('/api/v1/products/low-stock?limit=200', role).expect(200);
        const item = res.body.data.find((p: { id: number }) => p.id === productId);
        expect(item).toBeDefined();
        expect(item).not.toHaveProperty('purchase_price');
      });
    }
  });

  describe('GET /stock', () => {
    for (const role of PRICE_VISIBLE_ROLES) {
      it(`${role} uchun value to'liq`, async () => {
        const res = await authed(`/api/v1/stock?search=E2E-SEC02-${SUFFIX}`, role).expect(200);
        const item = res.body.data.find((p: { product_id: number }) => p.product_id === productId);
        expect(item).toBeDefined();
        expect(item).toHaveProperty('value', 400000); // 10 * 40000
      });
    }
    for (const role of PRICE_HIDDEN_ROLES) {
      it(`${role} uchun value yo'q`, async () => {
        const res = await authed(`/api/v1/stock?search=E2E-SEC02-${SUFFIX}`, role).expect(200);
        const item = res.body.data.find((p: { product_id: number }) => p.product_id === productId);
        expect(item).toBeDefined();
        expect(item).not.toHaveProperty('value');
      });
    }
  });

  describe('GET /stock/summary', () => {
    for (const role of PRICE_VISIBLE_ROLES) {
      it(`${role} uchun total_value va har bir ombor value'si bor`, async () => {
        const res = await authed('/api/v1/stock/summary', role).expect(200);
        expect(res.body.data).toHaveProperty('total_value');
        expect(typeof res.body.data.total_value).toBe('number');
        expect(res.body.data.warehouses.length).toBeGreaterThan(0);
        for (const w of res.body.data.warehouses) expect(w).toHaveProperty('value');
      });
    }
    for (const role of PRICE_HIDDEN_ROLES) {
      it(`${role} uchun total_value va value maydonlari yo'q`, async () => {
        const res = await authed('/api/v1/stock/summary', role).expect(200);
        expect(res.body.data).not.toHaveProperty('total_value');
        for (const w of res.body.data.warehouses) expect(w).not.toHaveProperty('value');
      });
    }
  });

  describe('Hamma rol uchun 200 (ko\'rish ochiq)', () => {
    for (const role of ALL_ROLES) {
      it(`${role} — GET /products 200`, async () => {
        await authed('/api/v1/products', role).expect(200);
      });
    }
  });
});

/**
 * DAT-04 (ACCEPTANCE.md, C-bo'lim) — `GET /products?warehouseId=<id>`
 * javobida har bir mahsulotda SHU OMBORDAGI qoldiq (`warehouse_stock`)
 * bo'lishi kerak. Ilgari `NewOrderPage.tsx` alohida `GET /stock?limit=200`
 * chaqirardi — 200 dan ko'p SKU bo'lsa 201-mahsulotdan boshlab qoldiq "0"
 * ko'rinib qolardi. `warehouseId` berilmasa maydon umuman bo'lmasligi, ombor
 * almashtirilganda qiymat o'zgarishi va qoldiq yo'q omborda `0` (`undefined`
 * emas) bo'lishi tekshiriladi.
 */
describe('GET /products — warehouseId -> warehouse_stock (DAT-04, e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
  let warehouseAId: number;
  let warehouseBId: number;
  let productId: number;
  let mainStoreId: number;

  const SUFFIX2 = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX2);
    const adminToken = sessions[UserRole.ADMIN].token;

    categoryId = await createCategory(app, adminToken, SUFFIX2);
    unitId = await createUnit(dataSource, SUFFIX2);
    warehouseAId = await createWarehouse(dataSource, `${SUFFIX2}-A`);
    warehouseBId = await createWarehouse(dataSource, `${SUFFIX2}-B`);

    const productRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `E2E-DAT04-${SUFFIX2}`,
        name: `E2E DAT-04 mahsulot ${SUFFIX2}`,
        category_id: categoryId,
        unit_id: unitId,
        purchase_price: 1000,
        sale_price: 2000,
        min_stock: 1,
      })
      .expect(201);
    productId = productRes.body.data.id;

    // Faqat A omborga qoldiq qo'shiladi — B omborda 0 bo'lib qolishi kerak.
    await addStock(app, adminToken, { productId, warehouseId: warehouseAId, quantity: 25 });
  }, 60_000);

  afterAll(async () => {
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Warehouse).delete([warehouseAId, warehouseBId]);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function authed2(path: string, role: UserRole) {
    return request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${sessions[role].token}`);
  }

  it('warehouseId berilmasa warehouse_stock maydoni umuman yo\'q', async () => {
    const res = await authed2(`/api/v1/products?search=E2E-DAT04-${SUFFIX2}`, UserRole.ADMIN).expect(200);
    const item = res.body.data.find((p: { id: number }) => p.id === productId);
    expect(item).toBeDefined();
    expect(item).not.toHaveProperty('warehouse_stock');
  });

  it('warehouseId=A -> warehouse_stock=25 (shu ombordagi aniq qoldiq)', async () => {
    const res = await authed2(
      `/api/v1/products?search=E2E-DAT04-${SUFFIX2}&warehouseId=${warehouseAId}`,
      UserRole.ADMIN,
    ).expect(200);
    const item = res.body.data.find((p: { id: number }) => p.id === productId);
    expect(item).toBeDefined();
    expect(item).toHaveProperty('warehouse_stock', 25);
  });

  it('warehouseId=B (qoldiq yo\'q) -> warehouse_stock=0, undefined emas', async () => {
    const res = await authed2(
      `/api/v1/products?search=E2E-DAT04-${SUFFIX2}&warehouseId=${warehouseBId}`,
      UserRole.ADMIN,
    ).expect(200);
    const item = res.body.data.find((p: { id: number }) => p.id === productId);
    expect(item).toBeDefined();
    expect(item).toHaveProperty('warehouse_stock', 0);
  });

  it('OMBORCHI/SOTUVCHI uchun ham warehouse_stock ko\'rinadi (purchase_price dan farqli — SEC-02 doirasiga kirmaydi)', async () => {
    for (const role of PRICE_HIDDEN_ROLES) {
      const res = await authed2(
        `/api/v1/products?search=E2E-DAT04-${SUFFIX2}&warehouseId=${warehouseAId}`,
        role,
      ).expect(200);
      const item = res.body.data.find((p: { id: number }) => p.id === productId);
      expect(item).toBeDefined();
      expect(item).toHaveProperty('warehouse_stock', 25);
    }
  });
});

/**
 * UX-2-FIX (🔴 2-band, 2-tur audit) — `stock_level` global ro'yxatda
 * (`warehouseId` filtrisiz) UMUMIY qoldiq (`total_stock`) bo'yicha
 * hisoblanadi, `warehouseId` filtri berilganda esa AYNAN shu ombordagi
 * qoldiq bo'yicha ("eng yomon ombor" EMAS). Ilgari global ro'yxatda ham
 * "eng yomon ombor" ishlatilardi — ekranda umumiy qoldiq ko'rsatilsa-da
 * (masalan "997 dona"), daraja bitta boshqa ombordagi tanqislik tufayli
 * "Kritik" chiqib qolardi (signal 100% hollarda ishga tushib shovqinga
 * aylanardi).
 */
describe('GET /products — stock_level: umumiy vs aniq ombor (UX-2-FIX, e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
  let warehouseAId: number;
  let warehouseBId: number;
  /** A=200 (ko'p), B=0 (bo'sh) — umumiy 200 >> min_stock(50), lekin B omborida 0. */
  let healthyProductId: number;
  /** A=30, B=20 — umumiy 50 <= min_stock(100) — haqiqatan ham kritik. */
  let criticalProductId: number;
  let mainStoreId: number;

  const SUFFIX3 = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-lvl`;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX3);
    const adminToken = sessions[UserRole.ADMIN].token;

    categoryId = await createCategory(app, adminToken, SUFFIX3);
    unitId = await createUnit(dataSource, SUFFIX3);
    warehouseAId = await createWarehouse(dataSource, `${SUFFIX3}-A`);
    warehouseBId = await createWarehouse(dataSource, `${SUFFIX3}-B`);

    const healthyRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `E2E-LVL-OK-${SUFFIX3}`,
        name: `E2E stock_level sog'lom ${SUFFIX3}`,
        category_id: categoryId,
        unit_id: unitId,
        purchase_price: 1000,
        sale_price: 2000,
        min_stock: 50,
      })
      .expect(201);
    healthyProductId = healthyRes.body.data.id;
    // Faqat A omborga — B omborda 0 qolib, umumiy qoldiq baribir yetarli.
    await addStock(app, adminToken, { productId: healthyProductId, warehouseId: warehouseAId, quantity: 200 });

    const criticalRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `E2E-LVL-CRIT-${SUFFIX3}`,
        name: `E2E stock_level kritik ${SUFFIX3}`,
        category_id: categoryId,
        unit_id: unitId,
        purchase_price: 1000,
        sale_price: 2000,
        min_stock: 100,
      })
      .expect(201);
    criticalProductId = criticalRes.body.data.id;
    await addStock(app, adminToken, { productId: criticalProductId, warehouseId: warehouseAId, quantity: 30 });
    await addStock(app, adminToken, { productId: criticalProductId, warehouseId: warehouseBId, quantity: 20 });
  }, 60_000);

  afterAll(async () => {
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(StockMovement).delete({ product_id: In([healthyProductId, criticalProductId]) });
      await dataSource.getRepository(Product).delete([healthyProductId, criticalProductId]);
      await dataSource.getRepository(Warehouse).delete([warehouseAId, warehouseBId]);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function authed3(path: string, role: UserRole = UserRole.ADMIN) {
    return request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${sessions[role].token}`);
  }

  it('(a) umumiy qoldiq yetarli, bitta ombor bo\'sh -> global ro\'yxatda KRITIK EMAS', async () => {
    const res = await authed3(`/api/v1/products?search=E2E-LVL-OK-${SUFFIX3}`).expect(200);
    const item = res.body.data.find((p: { id: number }) => p.id === healthyProductId);
    expect(item).toBeDefined();
    expect(item.total_stock).toBe(200);
    expect(item.stock_level).toBe('YETARLI');
  });

  it('(b) umumiy qoldiq min_stock dan past -> KRITIK', async () => {
    const res = await authed3(`/api/v1/products?search=E2E-LVL-CRIT-${SUFFIX3}`).expect(200);
    const item = res.body.data.find((p: { id: number }) => p.id === criticalProductId);
    expect(item).toBeDefined();
    expect(item.total_stock).toBe(50);
    expect(item.stock_level).toBe('KRITIK');
  });

  it('(c) warehouseId filtri bilan — aynan o\'sha ombor qoldig\'i bo\'yicha, "eng yomon ombor" EMAS', async () => {
    // Sog'lom mahsulot, lekin B omborida 0 — B bo'yicha filtrlansa shu
    // ombor uchun KRITIK chiqishi kerak (A bo'yicha esa YETARLI).
    const resA = await authed3(
      `/api/v1/products?search=E2E-LVL-OK-${SUFFIX3}&warehouseId=${warehouseAId}`,
    ).expect(200);
    const itemA = resA.body.data.find((p: { id: number }) => p.id === healthyProductId);
    expect(itemA.warehouse_stock).toBe(200);
    expect(itemA.stock_level).toBe('YETARLI');

    const resB = await authed3(
      `/api/v1/products?search=E2E-LVL-OK-${SUFFIX3}&warehouseId=${warehouseBId}`,
    ).expect(200);
    const itemB = resB.body.data.find((p: { id: number }) => p.id === healthyProductId);
    expect(itemB.warehouse_stock).toBe(0);
    expect(itemB.stock_level).toBe('KRITIK');
  });

  it('Dashboard "Kritik qoldiq" soni (low_stock_count) ro\'yxatdagi ta\'rif bilan mos keladi', async () => {
    const before = await authed3('/api/v1/reports/dashboard').expect(200);
    const baseline = before.body.data.low_stock_count as number;

    // Yangi, izolyatsiyalangan kritik mahsulot qo'shiladi — son aynan 1ga oshishi kerak.
    const extraRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({
        sku: `E2E-LVL-DASH-${SUFFIX3}`,
        name: `E2E dashboard izchillik ${SUFFIX3}`,
        category_id: categoryId,
        unit_id: unitId,
        purchase_price: 1000,
        sale_price: 2000,
        min_stock: 100,
      })
      .expect(201);
    const extraProductId = extraRes.body.data.id;
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: extraProductId, warehouseId: warehouseAId, quantity: 10 });

    try {
      const after = await authed3('/api/v1/reports/dashboard').expect(200);
      expect(after.body.data.low_stock_count).toBe(baseline + 1);

      // `/products/low-stock` dagi son bilan ham bir xil ta'rif ishlatilishi
      // (ProductsPage.tsx sarlavhasi shu endpointdan keladi).
      const lowStock = await authed3('/api/v1/products/low-stock?limit=1').expect(200);
      expect(lowStock.body.meta.total).toBe(after.body.data.low_stock_count);
    } finally {
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
        await dataSource.getRepository(StockMovement).delete({ product_id: extraProductId });
        await dataSource.getRepository(Product).delete(extraProductId);
      });
    }

    const restored = await authed3('/api/v1/reports/dashboard').expect(200);
    expect(restored.body.data.low_stock_count).toBe(baseline);
  });
});

/**
 * Qo'shimcha (soha mutaxassisi auditi, ACCEPTANCE.md C-bo'lim) —
 * `sortBy=purchase_price` SEC-02 bilan bir xil qoidaga bo'ysunadi: aniq
 * qiymat ko'rinmasa ham, saralash TARTIBI orqali OMBORCHI/SOTUVCHI nisbiy
 * tannarx tartibini bilib olishi mumkin edi. ADMIN/MENEJER uchun saralash
 * ishlaydi, OMBORCHI/SOTUVCHI uchun standart (`created_at`) tartibga
 * qaytiladi (400 emas — mavjud kod uslubi).
 */
describe('sortBy=purchase_price — rolga qarab cheklov (qo\'shimcha, e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let productIds: number[] = [];
  let mainStoreId: number;

  const SUFFIX3 = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // Narxlar yaratilish tartibidan ATAYLAB farqli — shunda `purchase_price`
  // bo'yicha saralash natijasi `created_at` bo'yicha (standart) natijadan
  // ANIQ farq qiladi, bu farqni testda aniq ko'rish mumkin.
  const PRICES = [30000, 10000, 20000];

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX3);
    const adminToken = sessions[UserRole.ADMIN].token;

    categoryId = await createCategory(app, adminToken, SUFFIX3);
    unitId = await createUnit(dataSource, SUFFIX3);
    warehouseId = await createWarehouse(dataSource, SUFFIX3);

    for (let i = 0; i < PRICES.length; i++) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          sku: `E2E-SORT-${SUFFIX3}-${i}`,
          name: `E2E sort mahsulot ${SUFFIX3}-${i}`,
          category_id: categoryId,
          unit_id: unitId,
          purchase_price: PRICES[i],
          sale_price: PRICES[i]! + 5000,
          min_stock: 1,
        })
        .expect(201);
      productIds.push(res.body.data.id);
    }
  }, 60_000);

  afterAll(async () => {
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(StockMovement).delete({ product_id: In(productIds) });
      await dataSource.getRepository(Product).delete(productIds);
      await dataSource.getRepository(Warehouse).delete(warehouseId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function authed3(path: string, role: UserRole) {
    return request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${sessions[role].token}`);
  }

  it("ADMIN uchun purchase_price bo'yicha ASC saralanadi", async () => {
    const res = await authed3(
      `/api/v1/products?search=E2E-SORT-${SUFFIX3}&sortBy=purchase_price&sortOrder=ASC&limit=50`,
      UserRole.ADMIN,
    ).expect(200);
    const ours = res.body.data.filter((p: { id: number }) => productIds.includes(p.id));
    expect(ours.map((p: { purchase_price: number }) => p.purchase_price)).toEqual([10000, 20000, 30000]);
  });

  it("OMBORCHI/SOTUVCHI uchun sortBy=purchase_price e'tiborsiz qoldiriladi (standart tartibga qaytiladi, 400 emas)", async () => {
    for (const role of PRICE_HIDDEN_ROLES) {
      const sortedRes = await authed3(
        `/api/v1/products?search=E2E-SORT-${SUFFIX3}&sortBy=purchase_price&sortOrder=ASC&limit=50`,
        role,
      ).expect(200);
      // `sortOrder=ASC` ATAYLAB ham shu yerda uzatiladi — `sortBy` rad etilgan
      // taqdirda ham ustun `created_at`ga qaytadi, LEKIN so'ralgan `sortOrder`
      // o'zi o'zgarmaydi (mavjud kod uslubi — `dto.sortOrder ?? 'DESC'`
      // `sortColumn`dan MUSTAQIL qo'llanadi). Solishtiruv adolatli bo'lishi
      // uchun "standart" so'rov ham AYNAN shu `sortOrder`ni oladi.
      const defaultRes = await authed3(
        `/api/v1/products?search=E2E-SORT-${SUFFIX3}&sortOrder=ASC&limit=50`,
        role,
      ).expect(200);

      const sortedIds = sortedRes.body.data
        .filter((p: { id: number }) => productIds.includes(p.id))
        .map((p: { id: number }) => p.id);
      const defaultIds = defaultRes.body.data
        .filter((p: { id: number }) => productIds.includes(p.id))
        .map((p: { id: number }) => p.id);

      // Saralash e'tiborsiz qoldirilgani uchun natija standart (`created_at`)
      // tartib bilan BIR XIL bo'ladi — va bu tartib ATAYLAB `purchase_price`
      // tartibidan (yuqoridagi ADMIN testi) farq qiladi.
      expect(sortedIds).toEqual(defaultIds);
      expect(sortedIds).not.toEqual(productIds.slice().sort((a, b) => {
        const pa = PRICES[productIds.indexOf(a)]!;
        const pb = PRICES[productIds.indexOf(b)]!;
        return pa - pb;
      }));
      for (const p of sortedRes.body.data) expect(p).not.toHaveProperty('purchase_price');
    }
  });
});

/**
 * RET-01/RET-02 (ACCEPTANCE.md, D-bo'lim) — mahsulot yaratishda
 * `base_unit_id`/`unit_conversions` (ko'p o'lchov birligi) va `prices`
 * (3 narx toifasi) birga ishlashi.
 */
describe("POST/GET /products — ko'p o'lchov birligi + 3 narx (RET-01/RET-02, e2e)", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let baseUnitId: number; // tonna
  let bagUnitId: number; // qop
  let productId: number;
  let mainStoreId: number;

  const SUFFIX4 = `ret0102-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX4);
    const adminToken = sessions[UserRole.ADMIN].token;

    categoryId = await createCategory(app, adminToken, SUFFIX4);
    baseUnitId = await createUnit(dataSource, `${SUFFIX4}-t`);
    bagUnitId = await createUnit(dataSource, `${SUFFIX4}-q`);

    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `E2E-RET0102-${SUFFIX4}`,
        name: `E2E RET-01/02 mahsulot ${SUFFIX4}`,
        category_id: categoryId,
        unit_id: baseUnitId,
        base_unit_id: baseUnitId,
        purchase_price: 400_000,
        sale_price: 500_000,
        min_stock: 0,
        unit_conversions: [{ unit_id: bagUnitId, factor_to_base: 0.05 }],
        prices: [
          { price_type: 'CHAKANA', price: 500_000 },
          { price_type: 'USTA', price: 470_000 },
          { price_type: 'ULGURJI', price: 440_000 },
        ],
      })
      .expect(201);
    productId = res.body.data.id;
  }, 60_000);

  afterAll(async () => {
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete([baseUnitId, bagUnitId]);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function authed4(path: string, role: UserRole) {
    return request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${sessions[role].token}`);
  }

  it('POST — base_unit_id, units (bazaviy+qop) va 3 narx to\'g\'ri saqlanadi', async () => {
    const res = await authed4(`/api/v1/products/${productId}`, UserRole.ADMIN).expect(200);
    expect(res.body.data.base_unit_id).toBe(baseUnitId);
    expect(res.body.data.units).toEqual([
      { id: baseUnitId, name: expect.any(String), short_name: expect.any(String), factor_to_base: 1 },
      { id: bagUnitId, name: expect.any(String), short_name: expect.any(String), factor_to_base: 0.05 },
    ]);
    expect(res.body.data.prices).toEqual({ CHAKANA: 500_000, USTA: 470_000, ULGURJI: 440_000 });
  });

  it("GET /products ro'yxatida ham units/prices to'g'ri keladi (batch, N+1 emas)", async () => {
    const res = await authed4(`/api/v1/products?search=E2E-RET0102-${SUFFIX4}`, UserRole.ADMIN).expect(200);
    const item = res.body.data.find((p: { id: number }) => p.id === productId);
    expect(item).toBeDefined();
    expect(item.prices).toEqual({ CHAKANA: 500_000, USTA: 470_000, ULGURJI: 440_000 });
    expect(item.units).toHaveLength(2);
  });

  it("PATCH — unit_conversions/prices to'liq almashtiriladi", async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ prices: [{ price_type: 'CHAKANA', price: 555_000 }] })
      .expect(200);

    const res = await authed4(`/api/v1/products/${productId}`, UserRole.ADMIN).expect(200);
    expect(res.body.data.prices).toEqual({ CHAKANA: 555_000 });
  });

  it("bazaviy birlikning o'zi uchun unit_conversions qatori -> 400", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ unit_conversions: [{ unit_id: baseUnitId, factor_to_base: 1 }] })
      .expect(400);
    expect(res.body.message).toContain("Bazaviy birlik");
  });

  /**
   * NACHALNIK KO'RIGI — `unit_id` (eski/orqaga moslik maydoni) va
   * `base_unit_id` ATAYLAB bir-biridan FARQLI qilib yaratilgan mahsulot.
   * Tuzatishdan OLDIN `units[0]` (bazaviy, factor=1) yozuvining `name`/
   * `short_name`si `product.unit`dan (demak `dona`, ADASHGAN birlik) olinar
   * edi, `id`=`base_unit_id`(`tonna`) bo'lsa ham — kassir ekranda "dona"
   * deb o'qib, aslida "tonna" birligini tanlagan bo'lardi. Endi `base_unit`
   * relatsiyasidan olinadi — nom va id BIR XIL birlikka tegishli bo'lishi
   * SHART (GET /products/:id, GET /products ro'yxati, GET /products/low-stock
   * uchundan HAMMASI).
   */
  it("unit_id != base_unit_id bo'lsa — units[0].name AYNAN base_unit_id'ga tegishli bo'lishi kerak", async () => {
    const legacyUnitId = await createUnit(dataSource, `${SUFFIX4}-dona`);
    const legacyUnit = await dataSource.getRepository(Unit).findOne({ where: { id: legacyUnitId } });

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({
        sku: `E2ERM-${SUFFIX4}`,
        name: `E2E RET-01 mos kelmaydigan birlik ${SUFFIX4}`,
        category_id: categoryId,
        unit_id: legacyUnitId, // "dona" — eski maydon, FARQLI
        base_unit_id: baseUnitId, // "tonna" — qoldiq shu birlikda saqlanadi
        purchase_price: 100_000,
        sale_price: 150_000,
        min_stock: 0,
      })
      .expect(201);
    const mismatchProductId = createRes.body.data.id;

    try {
      // GET /products/:id
      const detailRes = await authed4(`/api/v1/products/${mismatchProductId}`, UserRole.ADMIN).expect(200);
      expect(detailRes.body.data.units[0]).toMatchObject({ id: baseUnitId, factor_to_base: 1 });
      expect(detailRes.body.data.units[0].name).not.toBe(legacyUnit!.name);

      // GET /products (ro'yxat)
      const listRes = await authed4(
        `/api/v1/products?search=E2ERM-${SUFFIX4}`,
        UserRole.ADMIN,
      ).expect(200);
      const listItem = listRes.body.data.find((p: { id: number }) => p.id === mismatchProductId);
      expect(listItem.units[0]).toMatchObject({ id: baseUnitId, factor_to_base: 1 });
      expect(listItem.units[0].name).not.toBe(legacyUnit!.name);
    } finally {
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Product).delete(mismatchProductId),
      );
      await dataSource.getRepository(Unit).delete(legacyUnitId);
    }
  });
});


/**
 * POS-04 (ACCEPTANCE.md, E-bo'lim) — MXIK/IKPU kodi va QQS. Alohida
 * `describe` (o'z `app`/fixture'lari bilan) — yuqoridagi SEC-02 bloklariga
 * tegilmaydi.
 */
describe('POS-04 — MXIK/IKPU kodi va QQS (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  let categoryId: number;
  let unitId: number;
  let mainStoreId: number;

  const SUFFIX_POS04 = `pos04-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const productIds: number[] = [];

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX_POS04);
    const adminToken = sessions[UserRole.ADMIN].token;
    categoryId = await createCategory(app, adminToken, SUFFIX_POS04);
    unitId = await createUnit(dataSource, SUFFIX_POS04);
  });

  afterAll(async () => {
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      if (productIds.length > 0) await dataSource.getRepository(Product).delete(productIds);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function baseProductBody(suffix: string) {
    return {
      sku: `E2E-POS04-${suffix}`,
      name: `E2E POS-04 mahsulot ${suffix}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 40_000,
      sale_price: 50_000,
      min_stock: 5,
    };
  }

  it("mxik_code noto'g'ri formatda (16 raqam) bo'lsa — 400", async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ ...baseProductBody(`BAD1-${SUFFIX_POS04}`), mxik_code: '1234567890123456' })
      .expect(400);
    expect(JSON.stringify(res.body.message)).toContain('17 raqam');
  });

  it("mxik_code harflar bilan bo'lsa — 400", async () => {
    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ ...baseProductBody(`BAD2-${SUFFIX_POS04}`), mxik_code: '1234567890ABCDEFG' })
      .expect(400);
  });

  it("mxik_code aniq 17 raqam bo'lsa — 201, qiymat saqlanadi", async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ ...baseProductBody(`OK-${SUFFIX_POS04}`), mxik_code: '06601001001000000' })
      .expect(201);
    productIds.push(res.body.data.id);
    expect(res.body.data.mxik_code).toBe('06601001001000000');
  });

  it("mxik_code berilmasa — null ('to'ldirilmagan'), vat_percent standart qiymatga (12) tushadi", async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send(baseProductBody(`DEF-${SUFFIX_POS04}`))
      .expect(201);
    productIds.push(res.body.data.id);
    expect(res.body.data.mxik_code).toBeNull();
    expect(res.body.data.vat_percent).toBe(12);
    expect(res.body.data.price_includes_vat).toBe(true);
  });

  it("vat_percent=0 ('ozod' tovar) qabul qilinadi", async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ ...baseProductBody(`ZERO-${SUFFIX_POS04}`), vat_percent: 0 })
      .expect(201);
    productIds.push(res.body.data.id);
    expect(res.body.data.vat_percent).toBe(0);
  });

  it('vat_percent 100 dan oshsa — 400', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ ...baseProductBody(`OVER-${SUFFIX_POS04}`), vat_percent: 101 })
      .expect(400);
  });

  it('PATCH orqali mxik_code/vat_percent/price_includes_vat yangilanadi', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send(baseProductBody(`PATCH-${SUFFIX_POS04}`))
      .expect(201);
    const id = createRes.body.data.id;
    productIds.push(id);

    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/products/${id}`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ mxik_code: '12345678901234567', vat_percent: 6, price_includes_vat: false })
      .expect(200);
    expect(patchRes.body.data.mxik_code).toBe('12345678901234567');
    expect(patchRes.body.data.vat_percent).toBe(6);
    expect(patchRes.body.data.price_includes_vat).toBe(false);
  });

  it.each([UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI])(
    'MXIK/QQS maydonlari PII emas — %s roli ham GET /products/:id da to\'liq ko\'radi',
    async (role) => {
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
        .send({ ...baseProductBody(`R${role.slice(0,3)}-${Date.now().toString(36)}`), mxik_code: '98765432109876543' })
        .expect(201);
      const id = createRes.body.data.id;
      productIds.push(id);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/products/${id}`)
        .set('Authorization', `Bearer ${sessions[role].token}`)
        .expect(200);
      expect(res.body.data.mxik_code).toBe('98765432109876543');
      expect(res.body.data.vat_percent).toBe(12);
    },
  );
});
