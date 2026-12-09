/**
 * SEC-02 (ACCEPTANCE.md, B-bo'lim) — `GET`/`POST /stock-movements` javobidagi
 * ichma-ich `product` obyektida `purchase_price` HECH QACHON (ADMIN uchun
 * ham) bo'lmasligi kerak — bu endpoint tannarxni ko'rsatish uchun mo'ljallanmagan
 * va avval `movement.product` to'liq entity sifatida qaytarilib, tannarxni
 * BARCHA rolga (OMBORCHI/SOTUVCHI ham shu endpointdan foydalanadi)
 * oshkor qilib yuborardi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Category, Product, Stock, StockMovement, Unit, UserRole, Warehouse } from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import {
  createCategory, createUnit, createWarehouse, resolveMainStoreId, setWarehouseManager,
} from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const ALL_ROLES = [UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI];

describe('SEC-02 — stock-movements.product tannarxni oshkor qilmaydi (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let foreignWarehouseId: number;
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
    foreignWarehouseId = await createWarehouse(dataSource, `${SUFFIX}-foreign`);
    // ADR-12 — the OMBORCHI of this suite manages `warehouseId` only.
    await setWarehouseManager(dataSource, warehouseId, sessions[UserRole.OMBORCHI].id);

    const productRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `E2E-MOVPRICE-${SUFFIX}`,
        name: `E2E ombor-harakati mahsuloti ${SUFFIX}`,
        category_id: categoryId,
        unit_id: unitId,
        purchase_price: 33000,
        sale_price: 55000,
        min_stock: 1,
      })
      .expect(201);
    productId = productRes.body.data.id;
  }, 60_000);

  afterAll(async () => {
    // MT-06 — `stock_movements`/`products`/`warehouses`/`categories` RLS
    // ostida: tozalash ANIQ `mainStoreId` kontekstida (`units` RLS ostida EMAS).
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Stock).delete({ product_id: productId });
      await dataSource.getRepository(Warehouse).delete([warehouseId, foreignWarehouseId]);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function tokenFor(role: UserRole) {
    return sessions[role].token;
  }

  describe('POST /stock-movements', () => {
    it("ADMIN javobida ham product.purchase_price yo'q", async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
        .send({
          product_id: productId, warehouse_id: warehouseId, type: 'KIRIM', quantity: 10,
          unit_price: 33000, reference_type: 'MANUAL',
        })
        .expect(201);
      expect(res.body.data.product).toBeDefined();
      expect(res.body.data.product).toHaveProperty('name');
      expect(res.body.data.product).not.toHaveProperty('purchase_price');
    });

    it("OMBORCHI javobida ham product.purchase_price yo'q", async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .send({
          product_id: productId, warehouse_id: warehouseId, type: 'KIRIM', quantity: 5,
          unit_price: 33000, reference_type: 'MANUAL',
        })
        .expect(201);
      expect(res.body.data.product).not.toHaveProperty('purchase_price');
    });
  });

  describe('GET /stock-movements', () => {
    for (const role of ALL_ROLES) {
      it(`${role} uchun product.purchase_price butunlay yo'q (sku/name/unit esa bor)`, async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/stock-movements?productId=${productId}`)
          .set('Authorization', `Bearer ${tokenFor(role)}`)
          .expect(200);
        expect(res.body.data.length).toBeGreaterThan(0);
        for (const row of res.body.data) {
          expect(row.product).toBeDefined();
          expect(row.product).toHaveProperty('sku');
          expect(row.product).toHaveProperty('name');
          expect(row.product).not.toHaveProperty('purchase_price');
        }
      });
    }
  });

  /**
   * ADR-12 — an OMBORCHI reads and writes the movements of the warehouses he
   * manages only (a foreign warehouse is 403 on write), and sees no price.
   */
  describe('ADR-12 — OMBORCHI own-warehouse scope and no unit_price', () => {
    const post = (role: UserRole, warehouse: number) =>
      request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set('Authorization', `Bearer ${tokenFor(role)}`)
        .send({
          product_id: productId, warehouse_id: warehouse, type: 'KIRIM', quantity: 1,
          unit_price: 33000, reference_type: 'MANUAL',
        });

    it('POST to a foreign warehouse -> 403 for the keeper, nothing is written; the same call is 201 for an ADMIN', async () => {
      const before = await dataSource.getRepository(StockMovement).count({ where: { warehouse_id: foreignWarehouseId } });
      const res = await post(UserRole.OMBORCHI, foreignWarehouseId).expect(403);
      expect(res.body.message).toContain('ombor');
      expect(await dataSource.getRepository(StockMovement).count({ where: { warehouse_id: foreignWarehouseId } })).toBe(before);
      await post(UserRole.ADMIN, foreignWarehouseId).expect(201);
    });

    it('POST to his own warehouse -> 201 and the response has no unit_price (ADMIN keeps it)', async () => {
      const keeper = await post(UserRole.OMBORCHI, warehouseId).expect(201);
      expect(keeper.body.data).not.toHaveProperty('unit_price');
      const admin = await post(UserRole.ADMIN, warehouseId).expect(201);
      expect(admin.body.data.unit_price).toBe(33000);
    });

    it('GET /stock-movements — the keeper sees only own-warehouse rows and no unit_price; ADMIN sees both warehouses', async () => {
      const keeper = await request(app.getHttpServer())
        .get(`/api/v1/stock-movements?productId=${productId}&limit=100`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);
      expect(keeper.body.data.length).toBeGreaterThan(0);
      for (const row of keeper.body.data) {
        expect(row.warehouse_id).toBe(warehouseId);
        expect(row).not.toHaveProperty('unit_price');
      }
      const admin = await request(app.getHttpServer())
        .get(`/api/v1/stock-movements?productId=${productId}&limit=100`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.ADMIN)}`)
        .expect(200);
      const warehouses = new Set(admin.body.data.map((row: { warehouse_id: number }) => row.warehouse_id));
      expect(warehouses).toEqual(new Set([warehouseId, foreignWarehouseId]));
      for (const row of admin.body.data) expect(row).toHaveProperty('unit_price');
    });

    it('GET ?warehouseId=<foreign> — an explicit foreign filter returns nothing for the keeper', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/stock-movements?warehouseId=${foreignWarehouseId}`)
        .set('Authorization', `Bearer ${tokenFor(UserRole.OMBORCHI)}`)
        .expect(200);
      expect(res.body.data).toEqual([]);
    });
  });
});
