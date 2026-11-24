/**
 * POS-01 (ACCEPTANCE.md, E-bo'lim) — shtrix-kod bo'yicha tez qidiruv
 * (`GET /products/barcode/:code`). Alohida fayl — `products.e2e-spec.ts`ga
 * (SEC-02 tannarx niqoblash) tegilmaydi, `fiscal.e2e-spec.ts` bilan BIR XIL
 * izolyatsiya uslubi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Category, Product, StockMovement, UserRole } from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import { addStock, createCategory, createUnit, createWarehouse, resolveMainStoreId } from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `bc${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
let skuCounter = 0;

describe('POS-01 — shtrix-kod bo\'yicha tez qidiruv (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let mainStoreId: number;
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
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);
    const adminToken = sessions[UserRole.ADMIN].token;
    categoryId = await createCategory(app, adminToken, SUFFIX);
    unitId = await createUnit(dataSource, SUFFIX);
    warehouseId = await createWarehouse(dataSource, SUFFIX);
  });

  afterAll(async () => {
    // MT-06 — `stock_movements`/`products`/`categories` RLS ostida, tozalash
    // ANIQ `mainStoreId` kontekstida (aks holda DELETE 0 qatorga tegadi).
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      if (productIds.length > 0) {
        await dataSource.getRepository(StockMovement).delete({ product_id: In(productIds) });
        await dataSource.getRepository(Product).delete(productIds);
      }
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  async function createProductWithBarcode(barcode: string | undefined): Promise<number> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({
        sku: `E2E-BC${SUFFIX}-${skuCounter++}`,
        name: `E2E shtrix-kod ${SUFFIX}`,
        category_id: categoryId,
        unit_id: unitId,
        purchase_price: 10_000,
        sale_price: 20_000,
        min_stock: 0,
        ...(barcode ? { barcode } : {}),
      })
      .expect(201);
    return res.body.data.id;
  }

  it('GET /products/barcode/:code — mavjud shtrix-kod bilan mahsulotni topadi', async () => {
    const barcode = `4780${Date.now()}`;
    const productId = await createProductWithBarcode(barcode);
    productIds.push(productId);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId, warehouseId, quantity: 15 });

    const res = await request(app.getHttpServer())
      .get(`/api/v1/products/barcode/${barcode}`)
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .expect(200);
    expect(res.body.data.id).toBe(productId);
    expect(res.body.data.barcode).toBe(barcode);
  });

  /**
   * NACHALNIK KO'RIGI — "ENG MUHIM" band: shtrix-kod endpointi BARCHA
   * autentifikatsiyalangan rolga ochiq (`@Roles` yo'q, `findByBarcode`
   * kontrollerda), shuning uchun agar `purchase_price` (tannarx, SEC-02)
   * niqoblanmasa — kassir skaner orqali HAR BIR mahsulot tannarxini
   * o'qiy olardi (SEC-02'ni butunlay aylanib o'tish yo'li). Kod
   * `fetchRows`/`mapToListItem` (`products.service.ts`) orqali bir xil
   * `canSeePurchasePrice` qoidasidan foydalanadi — bu test ANIQ shu
   * yo'lni (`GET /products/barcode/:code`) e2e darajada tasdiqlaydi,
   * `products.e2e-spec.ts`dagi SEC-02 testlari `GET /products`/`GET
   * /products/:id`ni tekshiradi, shtrix-kod yo'lini EMAS.
   */
  it('GET /products/barcode/:code — SOTUVCHI/OMBORCHI uchun purchase_price butunlay yo\'q (SEC-02)', async () => {
    const barcode = `7001${Date.now()}`;
    const productId = await createProductWithBarcode(barcode);
    productIds.push(productId);

    for (const role of [UserRole.SOTUVCHI, UserRole.OMBORCHI]) {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/products/barcode/${barcode}`)
        .set('Authorization', `Bearer ${sessions[role].token}`)
        .expect(200);
      expect(res.body.data).not.toHaveProperty('purchase_price');
    }

    for (const role of [UserRole.ADMIN, UserRole.MENEJER]) {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/products/barcode/${barcode}`)
        .set('Authorization', `Bearer ${sessions[role].token}`)
        .expect(200);
      expect(res.body.data).toHaveProperty('purchase_price', 10_000);
    }
  });

  it("GET /products/barcode/:code — warehouseId berilsa shu ombordagi qoldiqni (warehouse_stock) qaytaradi", async () => {
    const barcode = `9900${Date.now()}`;
    const productId = await createProductWithBarcode(barcode);
    productIds.push(productId);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId, warehouseId, quantity: 7 });

    const res = await request(app.getHttpServer())
      .get(`/api/v1/products/barcode/${barcode}`)
      .query({ warehouseId })
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .expect(200);
    expect(res.body.data.warehouse_stock).toBe(7);
  });

  it("GET /products/barcode/:code — topilmagan kod uchun ANIQ xabar bilan 404", async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/products/barcode/0000000000000')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .expect(404);
    expect(res.body.message).toBe('Bu shtrix-kodli mahsulot topilmadi');
  });

  it('POST /products — takrorlangan shtrix-kod bilan 409', async () => {
    const barcode = `1111${Date.now()}`;
    const productId = await createProductWithBarcode(barcode);
    productIds.push(productId);

    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({
        sku: `E2E-BCD${SUFFIX}-${skuCounter++}`,
        name: `E2E shtrix-kod dublikat ${SUFFIX}`,
        category_id: categoryId,
        unit_id: unitId,
        purchase_price: 10_000,
        sale_price: 20_000,
        min_stock: 0,
        barcode,
      })
      .expect(409);
    expect(res.body.message).toContain('allaqachon mavjud');
  });

  it("barcode majburiy EMAS — bermasdan mahsulot yaratish 201 bilan davom etadi (regress yo'q)", async () => {
    const productId = await createProductWithBarcode(undefined);
    productIds.push(productId);
    const res = await request(app.getHttpServer())
      .get(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .expect(200);
    expect(res.body.data.barcode).toBeNull();
  });
});
