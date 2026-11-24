/**
 * SEC-03 (ACCEPTANCE.md, B-bo'lim) — `GET /suppliers`, `/:id` endpointlari
 * faqat ADMIN/MENEJER uchun ochiq bo'lishi kerak (OMBORCHI/SOTUVCHI -> 403).
 * Shuningdek `GET /products/:id` javobidagi `supplier` obyektida `{id,name}`
 * dan tashqari hech qanday PII (`phone`/`inn`/`email`/`address`) BO'LMASLIGI
 * kerak — bu allaqachon to'g'ri ishlagan, mana shu regress testi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Category, Product, Supplier, Unit, UserRole } from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import { createCategory, createSupplier, createUnit, resolveMainStoreId } from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const ALLOWED_ROLES = [UserRole.ADMIN, UserRole.MENEJER];
const DENIED_ROLES = [UserRole.OMBORCHI, UserRole.SOTUVCHI];

describe('SEC-03 — ta\'minotchilar himoyasi (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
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
    supplierId = await createSupplier(app, adminToken, SUFFIX);

    const productRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `E2E-SEC03-${SUFFIX}`,
        name: `E2E SEC-03 mahsulot ${SUFFIX}`,
        category_id: categoryId,
        unit_id: unitId,
        supplier_id: supplierId,
        purchase_price: 10000,
        sale_price: 20000,
        min_stock: 1,
      })
      .expect(201);
    productId = productRes.body.data.id;
  }, 60_000);

  afterAll(async () => {
    // MT-06 — `products`/`suppliers`/`categories` RLS ostida: tozalash
    // ANIQ `mainStoreId` kontekstida (`units` RLS ostida EMAS).
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Supplier).delete(supplierId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function authed(method: 'get', path: string, role: UserRole) {
    return request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${sessions[role].token}`);
  }

  describe('GET /suppliers', () => {
    for (const role of ALLOWED_ROLES) {
      it(`${role} -> 200`, async () => {
        await authed('get', '/api/v1/suppliers', role).expect(200);
      });
    }
    for (const role of DENIED_ROLES) {
      it(`${role} -> 403`, async () => {
        const res = await authed('get', '/api/v1/suppliers', role).expect(403);
        expect(res.body.message).toContain('huquqingiz');
      });
    }
  });

  describe('GET /suppliers/:id', () => {
    for (const role of ALLOWED_ROLES) {
      it(`${role} -> 200`, async () => {
        await authed('get', `/api/v1/suppliers/${supplierId}`, role).expect(200);
      });
    }
    for (const role of DENIED_ROLES) {
      it(`${role} -> 403`, async () => {
        await authed('get', `/api/v1/suppliers/${supplierId}`, role).expect(403);
      });
    }
  });

  describe('Mahsulot kartasidagi supplier regressi', () => {
    for (const role of [...ALLOWED_ROLES, ...DENIED_ROLES]) {
      it(`${role} uchun ham product.supplier faqat {id,name}`, async () => {
        const res = await authed('get', `/api/v1/products/${productId}`, role).expect(200);
        const supplier = res.body.data.supplier;
        expect(supplier).toMatchObject({ id: supplierId });
        expect(supplier).toHaveProperty('name');
        expect(supplier).not.toHaveProperty('phone');
        expect(supplier).not.toHaveProperty('inn');
        expect(supplier).not.toHaveProperty('email');
        expect(supplier).not.toHaveProperty('address');
      });
    }
  });
});
