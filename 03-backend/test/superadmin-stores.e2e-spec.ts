/**
 * SA-01/SA-02 (ACCEPTANCE-2.md) — SUPERADMIN do'kon provisioning/ko'rish.
 *
 * `createSessionForStore`/`buildStoreFixture` (`two-store.fixture.ts`) va
 * `createSuperadminSession` (`helpers/roles.ts`) — mavjud naqshlar, HAQIQIY
 * API chaqiruvlari orqali (brief 6-band: soxta ma'lumot yo'q).
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Store, UserRole } from '../src/database/entities/index.js';
import {
  createAllRoleSessions, createSuperadminSession, deleteRoleSessions, deleteSuperadminSession,
  type RoleSession,
} from './helpers/roles.js';
import { addStock, createOrder, createUnit } from './helpers/fixtures.js';
import {
  buildStoreFixture, createSessionForStore, createStore, type StoreFixtureIds,
} from './fixtures/two-store.fixture.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe("SA-01/SA-02 — Superadmin do'kon provisioning (e2e)", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let superadmin: RoleSession;
  let roles: Record<UserRole, RoleSession>;
  const createdStoreIds: number[] = [];

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();

    dataSource = app.get(DataSource);
    superadmin = await createSuperadminSession(app, dataSource, SUFFIX);
    roles = await createAllRoleSessions(app, dataSource, SUFFIX);
  }, 120_000);

  afterAll(async () => {
    await deleteRoleSessions(dataSource, roles);
    await deleteSuperadminSession(dataSource, superadmin);
    for (const id of createdStoreIds) {
      await dataSource.getRepository(Store).delete(id).catch(() => undefined);
    }
    await app.close();
  }, 120_000);

  function auth(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  describe('SA-01 — POST /superadmin/stores', () => {
    it("SUPERADMIN yangi, BO'SH do'kon yaratadi", async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/superadmin/stores')
        .set(auth(superadmin.token))
        .send({ name: `SA-01 do'kon ${SUFFIX}`, inn: '123456789' })
        .expect(201);

      expect(res.body.data).toMatchObject({ name: `SA-01 do'kon ${SUFFIX}`, inn: '123456789', is_active: true });
      createdStoreIds.push(res.body.data.id);

      const detail = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/stores/${res.body.data.id}`)
        .set(auth(superadmin.token))
        .expect(200);
      // SA-02 chekka holati — yangi do'kon bo'sh: 0 xodim, 0 faol ombor, hali sotuv yo'q.
      expect(detail.body.data).toMatchObject({ employee_count: 0, active_warehouse_count: 0, last_sale_at: null, staff: [] });
    });

    it("bir xil nomli IKKINCHI do'kon RUXSAT ETILADI (MT-01 chekka holati, UNIQUE emas)", async () => {
      const name = `SA-01 takror nom ${SUFFIX}`;
      const first = await request(app.getHttpServer())
        .post('/api/v1/superadmin/stores')
        .set(auth(superadmin.token))
        .send({ name })
        .expect(201);
      const second = await request(app.getHttpServer())
        .post('/api/v1/superadmin/stores')
        .set(auth(superadmin.token))
        .send({ name })
        .expect(201);
      createdStoreIds.push(first.body.data.id, second.body.data.id);
      expect(first.body.data.id).not.toBe(second.body.data.id);
    });

    it("bo'sh name -> 400", async () => {
      await request(app.getHttpServer())
        .post('/api/v1/superadmin/stores')
        .set(auth(superadmin.token))
        .send({ name: '' })
        .expect(400);
    });

    it.each([UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI])(
      '%s tokeni bilan -> 403',
      async (role) => {
        await request(app.getHttpServer())
          .post('/api/v1/superadmin/stores')
          .set(auth(roles[role].token))
          .send({ name: `rad etilgan ${SUFFIX}` })
          .expect(403);
      },
    );

    it('tokensiz -> 401', async () => {
      await request(app.getHttpServer()).post('/api/v1/superadmin/stores').send({ name: 'x' }).expect(401);
    });
  });

  describe('SA-02 — GET /superadmin/stores (ro\'yxat, N+1 yo\'q batch agregat)', () => {
    let fixtureA: StoreFixtureIds;
    let fixtureB: StoreFixtureIds;

    beforeAll(async () => {
      const unitId = await createUnit(dataSource, `sa02-${SUFFIX}`);
      fixtureA = await buildStoreFixture(app, dataSource, `SA-02-A-${SUFFIX}`, unitId, SUFFIX);
      fixtureB = await buildStoreFixture(app, dataSource, `SA-02-B-${SUFFIX}`, unitId, `${SUFFIX}-b`);
      createdStoreIds.push(fixtureA.storeId, fixtureB.storeId);

      // fixtureA — 2-xodim, faol ombor, BITTA sotuv (last_sale_at != null).
      await createSessionForStore(app, dataSource, fixtureA.storeId, UserRole.SOTUVCHI, `${SUFFIX}-a2`);
      await addStock(app, fixtureA.admin.token, { productId: fixtureA.productId, warehouseId: fixtureA.warehouseId, quantity: 50 });
      await createOrder(app, fixtureA.admin.token, {
        customer_id: fixtureA.customerId,
        warehouse_id: fixtureA.warehouseId,
        items: [{ product_id: fixtureA.productId, quantity: 1 }],
      });
      // fixtureB — faqat 1 xodim (ADMIN), hech qanday sotuv yo'q.
    }, 60_000);

    it('fixtureA uchun employee_count=2, active_warehouse_count=1, last_sale_at != null', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/stores/${fixtureA.storeId}`)
        .set(auth(superadmin.token))
        .expect(200);
      expect(res.body.data.employee_count).toBe(2);
      expect(res.body.data.active_warehouse_count).toBe(1);
      expect(res.body.data.last_sale_at).not.toBeNull();
      expect(res.body.data.staff).toHaveLength(2);
    });

    it("fixtureB uchun employee_count=1, last_sale_at=null (hali sotuv yo'q)", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/stores/${fixtureB.storeId}`)
        .set(auth(superadmin.token))
        .expect(200);
      expect(res.body.data.employee_count).toBe(1);
      expect(res.body.data.last_sale_at).toBeNull();
    });

    it("BITTA ro'yxat chaqiruvida ikkala do'kon ham o'z agregatini TO'G'RI oladi (batch, N+1 emas)", async () => {
      // `SUFFIX` ikkala nomning HAM ohirida bor ("SA-02-A-<SUFFIX>",
      // "SA-02-B-<SUFFIX>") — bevosita shu bilan qidiramiz (`SA-02-<SUFFIX>`
      // ikkalasida ham qism-satr EMAS, chunki orada "A-"/"B-" bor).
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/stores?search=${SUFFIX}&limit=50`)
        .set(auth(superadmin.token))
        .expect(200);
      const rows = res.body.data as Array<{ id: number; employee_count: number; active_warehouse_count: number }>;
      const a = rows.find((r) => r.id === fixtureA.storeId);
      const b = rows.find((r) => r.id === fixtureB.storeId);
      expect(a).toMatchObject({ employee_count: 2, active_warehouse_count: 1 });
      expect(b).toMatchObject({ employee_count: 1 });
    });

    it('search bo\'yicha filtr — faqat mos nom qaytadi', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/stores?search=SA-02-A-${SUFFIX}`)
        .set(auth(superadmin.token))
        .expect(200);
      const ids = (res.body.data as { id: number }[]).map((r) => r.id);
      expect(ids).toContain(fixtureA.storeId);
      expect(ids).not.toContain(fixtureB.storeId);
    });

    it('isActive=false filtri — to\'g\'ridan-to\'g\'ri nofaol qilingan do\'konni topadi', async () => {
      const inactiveId = await createStore(dataSource, `SA-02 nofaol ${SUFFIX}`);
      createdStoreIds.push(inactiveId);
      await dataSource.getRepository(Store).update(inactiveId, { is_active: false });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/stores?isActive=false&limit=200`)
        .set(auth(superadmin.token))
        .expect(200);
      const ids = (res.body.data as { id: number }[]).map((r) => r.id);
      expect(ids).toContain(inactiveId);
    });

    it("GET /superadmin/stores/:id — mavjud bo'lmagan id -> 404", async () => {
      await request(app.getHttpServer())
        .get('/api/v1/superadmin/stores/999999999')
        .set(auth(superadmin.token))
        .expect(404);
    });

    it.each([UserRole.ADMIN, UserRole.MENEJER])('%s tokeni bilan GET /superadmin/stores -> 403', async (role) => {
      await request(app.getHttpServer())
        .get('/api/v1/superadmin/stores')
        .set(auth(roles[role].token))
        .expect(403);
    });
  });
});
