/**
 * SA-03/SA-04/SA-07 (ACCEPTANCE-2.md) — SUPERADMIN platforma darajasida
 * xodim yaratish va do'konga biriktirish.
 *
 * SA-07ning "do'kon ADMINi `SUPERADMIN` rolini bera olmaydi" yarmi
 * ALLAQACHON mavjud (`users.e2e-spec.ts` — "PRM — platforma rolini ADMIN
 * token bilan tayinlash urinishi", PRM bosqichida `ASSIGNABLE_USER_ROLES`
 * bilan 400 qaytaradi) — bu yerda qolgan yarmi: SUPERADMIN-only
 * `POST /superadmin/users` orqali `role: SUPERADMIN` berish ISHLASHI
 * tasdiqlanadi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Store, User, UserPermission, UserRole, UserStore } from '../src/database/entities/index.js';
import {
  createAllRoleSessions, createSuperadminSession, deleteRoleSessions, deleteSuperadminSession,
  TEST_PASSWORD, type RoleSession,
} from './helpers/roles.js';
import { resolveMainStoreId } from './helpers/fixtures.js';
import { createStore } from './fixtures/two-store.fixture.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe("SA-03/SA-04/SA-07 — Superadmin foydalanuvchi provisioning (e2e)", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let superadmin: RoleSession;
  let roles: Record<UserRole, RoleSession>;
  let mainStoreId: number;
  let otherStoreId: number;
  const createdUserIds: number[] = [];

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();

    dataSource = app.get(DataSource);
    mainStoreId = await resolveMainStoreId(dataSource);
    otherStoreId = await createStore(dataSource, `SA-04 boshqa do'kon ${SUFFIX}`);
    superadmin = await createSuperadminSession(app, dataSource, SUFFIX);
    roles = await createAllRoleSessions(app, dataSource, SUFFIX);
  }, 120_000);

  afterAll(async () => {
    // MT-06 — `user_stores`/`user_permissions` RLS ostida: tozalashning
    // o'zi ham "do'konga tegishli amal" (A.3), ANIQ bypass bilan (SUPERADMIN
    // ko'rinishidagi operatsiyalarning davomi).
    await runWithTenantContext({ storeId: null, bypass: true }, async () => {
      if (createdUserIds.length > 0) {
        await dataSource.getRepository(UserPermission).delete({ user_id: In(createdUserIds) }).catch(() => undefined);
        await dataSource.getRepository(UserStore).delete({ user_id: In(createdUserIds) }).catch(() => undefined);
      }
    });
    if (createdUserIds.length > 0) {
      await dataSource.getRepository(User).delete(createdUserIds);
    }
    await deleteRoleSessions(dataSource, roles);
    await deleteSuperadminSession(dataSource, superadmin);
    await dataSource.getRepository(Store).delete(otherStoreId).catch(() => undefined);
    await app.close();
  }, 120_000);

  function auth(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  async function createPlainUser(emailSuffix: string, extra: Record<string, unknown> = {}) {
    const res = await request(app.getHttpServer())
      .post('/api/v1/superadmin/users')
      .set(auth(superadmin.token))
      .send({
        full_name: `SA-03 xodim ${emailSuffix}`,
        email: `sa03-${emailSuffix}-${SUFFIX}@binokor.uz`,
        password: TEST_PASSWORD,
        role: UserRole.SOTUVCHI,
        ...extra,
      })
      .expect(201);
    createdUserIds.push(res.body.data.id);
    return res.body.data as { id: number; email: string };
  }

  describe('SA-03 — POST /superadmin/users', () => {
    it("platforma darajasida xodim yaratadi, parol hash javobga tushmaydi", async () => {
      const user = await createPlainUser('plain');
      expect(user).toHaveProperty('id');
      expect(JSON.stringify(user)).not.toContain('password_hash');
      expect(JSON.stringify(user)).not.toMatch(/\$2b\$/);
    });

    it("store_id BERILMASA — foydalanuvchi do'konsiz yaratiladi (SA-03 — MAJBURIY emas)", async () => {
      const user = await createPlainUser('nostore');
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users/${user.id}/stores`)
        .set(auth(superadmin.token))
        .expect(200);
      expect(res.body.data).toEqual([]);
    });

    it('store_id BERILSA — darhol biriktiriladi', async () => {
      const user = await createPlainUser('withstore', { store_id: mainStoreId });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users/${user.id}/stores`)
        .set(auth(superadmin.token))
        .expect(200);
      expect(res.body.data.map((s: { id: number }) => s.id)).toEqual([mainStoreId]);
    });

    it('email takrori -> 409', async () => {
      const user = await createPlainUser('dup');
      await request(app.getHttpServer())
        .post('/api/v1/superadmin/users')
        .set(auth(superadmin.token))
        .send({ full_name: 'Ikkinchi', email: user.email, password: TEST_PASSWORD, role: UserRole.SOTUVCHI })
        .expect(409);
    });

    it.each([UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI])(
      '%s tokeni bilan -> 403',
      async (role) => {
        await request(app.getHttpServer())
          .post('/api/v1/superadmin/users')
          .set(auth(roles[role].token))
          .send({
            full_name: 'Rad etilgan', email: `rad-${role}-${SUFFIX}@binokor.uz`, password: TEST_PASSWORD, role: UserRole.SOTUVCHI,
          })
          .expect(403);
      },
    );
  });

  describe('SA-07 — SUPERADMIN rolini FAQAT SUPERADMIN bera oladi (SA-03 orqali)', () => {
    it("POST /superadmin/users {role: 'SUPERADMIN'} — SUPERADMIN tokeni bilan 201, yangi SUPERADMIN login qila oladi", async () => {
      const email = `sa07-newsuperadmin-${SUFFIX}@binokor.uz`;
      const res = await request(app.getHttpServer())
        .post('/api/v1/superadmin/users')
        .set(auth(superadmin.token))
        .send({ full_name: 'Yangi SUPERADMIN', email, password: TEST_PASSWORD, role: UserRole.SUPERADMIN })
        .expect(201);
      createdUserIds.push(res.body.data.id);
      expect(res.body.data.role).toBe('SUPERADMIN');

      // A.4 — SUPERADMIN `user_stores`da NOLTA qator bilan yaratiladi, lekin
      // SHUNGA QARAMASDAN login qila oladi (SA-05 unga QO'LLANMAYDI).
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: TEST_PASSWORD })
        .expect(200);
      expect(login.body.data).toHaveProperty('access_token');
    });

    it("do'kon ADMINi UMUMAN bu endpointga yeta olmaydi (403 — allaqachon SA-03 blokida tasdiqlangan; shu bilan birga PRM ADMIN yo'li, users.e2e-spec.ts, HAMON 400 qaytaradi)", async () => {
      await request(app.getHttpServer())
        .post('/api/v1/superadmin/users')
        .set(auth(roles[UserRole.ADMIN].token))
        .send({ full_name: 'x', email: `sa07-admin-urinish-${SUFFIX}@binokor.uz`, password: TEST_PASSWORD, role: UserRole.SUPERADMIN })
        .expect(403);
    });
  });

  describe("SA-04 — foydalanuvchini do'konga biriktirish", () => {
    it("POST /superadmin/users/:id/stores — biriktiradi", async () => {
      const user = await createPlainUser('assign');
      const res = await request(app.getHttpServer())
        .post(`/api/v1/superadmin/users/${user.id}/stores`)
        .set(auth(superadmin.token))
        .send({ store_id: mainStoreId })
        .expect(201);
      expect(res.body.data).toMatchObject({ id: mainStoreId });

      const row = await runWithTenantContext({ storeId: null, bypass: true }, () =>
        dataSource.getRepository(UserStore).findOneBy({ user_id: user.id, store_id: mainStoreId }),
      );
      expect(row).not.toBeNull();
    });

    it('takror biriktirish -> 409', async () => {
      const user = await createPlainUser('dupassign', { store_id: mainStoreId });
      await request(app.getHttpServer())
        .post(`/api/v1/superadmin/users/${user.id}/stores`)
        .set(auth(superadmin.token))
        .send({ store_id: mainStoreId })
        .expect(409);
    });

    it("SUPERADMINni do'konga biriktirish urinishi -> 400", async () => {
      const email = `sa04-superadmin-target-${SUFFIX}@binokor.uz`;
      const created = await request(app.getHttpServer())
        .post('/api/v1/superadmin/users')
        .set(auth(superadmin.token))
        .send({ full_name: 'SA-04 SUPERADMIN', email, password: TEST_PASSWORD, role: UserRole.SUPERADMIN })
        .expect(201);
      createdUserIds.push(created.body.data.id);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/superadmin/users/${created.body.data.id}/stores`)
        .set(auth(superadmin.token))
        .send({ store_id: mainStoreId })
        .expect(400);
      expect(JSON.stringify(res.body)).toContain("do'konga biriktirilmaydi");
    });

    it("mavjud bo'lmagan foydalanuvchi -> 404", async () => {
      await request(app.getHttpServer())
        .post('/api/v1/superadmin/users/999999999/stores')
        .set(auth(superadmin.token))
        .send({ store_id: mainStoreId })
        .expect(404);
    });

    it("mavjud bo'lmagan do'kon -> 404", async () => {
      const user = await createPlainUser('nostoretarget');
      await request(app.getHttpServer())
        .post(`/api/v1/superadmin/users/${user.id}/stores`)
        .set(auth(superadmin.token))
        .send({ store_id: 999999999 })
        .expect(404);
    });

    it("DELETE .../stores/:storeId — olib tashlaydi; override'lar HAM o'chadi; keyin YAGONA do'koni bo'lgan foydalanuvchi login qilolmaydi (SA-05)", async () => {
      const user = await createPlainUser('removeassign', { store_id: otherStoreId });

      // Avval shu (user, otherStoreId) doirasida ruxsat override beramiz.
      await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${user.id}/permissions`)
        .set(auth(superadmin.token))
        .send({ permission_code: 'reports.sales', granted: true, store_id: otherStoreId })
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/api/v1/superadmin/users/${user.id}/stores/${otherStoreId}`)
        .set(auth(superadmin.token))
        .expect(200);

      const stores = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users/${user.id}/stores`)
        .set(auth(superadmin.token))
        .expect(200);
      expect(stores.body.data).toEqual([]);

      const permissions = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users/${user.id}/permissions`)
        .set(auth(superadmin.token))
        .expect(200);
      expect(permissions.body.data.overrides).toEqual([]);

      // SA-05 — endi do'konsiz, login -> token YO'Q, blocked:true.
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: TEST_PASSWORD })
        .expect(200);
      expect(login.body.data).toMatchObject({ blocked: true });
      expect(login.body.data).not.toHaveProperty('access_token');
    });

    it("DELETE — mavjud bo'lmagan biriktirish -> 404", async () => {
      const user = await createPlainUser('nobind');
      await request(app.getHttpServer())
        .delete(`/api/v1/superadmin/users/${user.id}/stores/${mainStoreId}`)
        .set(auth(superadmin.token))
        .expect(404);
    });
  });
});
