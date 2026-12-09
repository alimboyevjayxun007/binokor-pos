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
import {
  AuditLog, CashShift, Category, Product, StockMovement, Store, Unit, User, UserPermission, UserRole,
  UserStore, Warehouse,
} from '../src/database/entities/index.js';
import {
  createAllRoleSessions, createRoleSession, createSuperadminSession, deleteRoleSessions, deleteSuperadminSession,
  TEST_PASSWORD, type RoleSession,
} from './helpers/roles.js';
import {
  addStock, createCategory, createProduct, createUnit, createWarehouse, resolveMainStoreId, setWarehouseManager,
} from './helpers/fixtures.js';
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

    it("AUD-03 — biriktirishdan keyin USER_ASSIGNED_TO_STORE audit yozuvi bor", async () => {
      const user = await createPlainUser('assign-audit');
      await request(app.getHttpServer())
        .post(`/api/v1/superadmin/users/${user.id}/stores`)
        .set(auth(superadmin.token))
        .send({ store_id: mainStoreId })
        .expect(201);

      const auditRow = await dataSource.getRepository(AuditLog).findOne({
        where: { entity: 'superadmin/users', action: 'USER_ASSIGNED_TO_STORE' },
        order: { id: 'DESC' },
      });
      expect(auditRow).not.toBeNull();
      expect(auditRow!.method).toBe('POST');
    });

    it('takror biriktirish -> 409', async () => {
      const user = await createPlainUser('dupassign', { store_id: mainStoreId });
      await request(app.getHttpServer())
        .post(`/api/v1/superadmin/users/${user.id}/stores`)
        .set(auth(superadmin.token))
        .send({ store_id: mainStoreId })
        .expect(409);
    });

    /**
     * AUD ishchisi (ACCEPTANCE-2.md B-bo'lim xavf jadvali, C.1 3-qator) —
     * SA ishchisi "vaqt tanqisligi" bilan yozmay qoldirgan MAJBURIY
     * poyga-holati testi. `assignStore()` (`superadmin-users.service.ts:87-109`)
     * avval `existsBy()` bilan tekshiradi, keyin `save()` qiladi — bu
     * klassik check-then-act, YAGONA haqiqiy himoya DB darajasidagi
     * `uq_user_stores_user_store` UNIQUE cheklovi (`26-stores-and-tenancy.sql`).
     * `cash-shifts.e2e-spec.ts`dagi "10 TA PARALLEL" naqshi bilan BIR XIL:
     * `Promise.all` — ketma-ket EMAS, HAQIQIY bir vaqtda N so'rov.
     */
    it('10 TA PARALLEL POST .../stores — bir xil user+store uchun AYNAN BITTASI 201 oladi, qolgani 409, bazada bitta qator', async () => {
      const user = await createPlainUser('race');
      const attempts = 10;
      const results = await Promise.all(
        Array.from({ length: attempts }, () =>
          request(app.getHttpServer())
            .post(`/api/v1/superadmin/users/${user.id}/stores`)
            .set(auth(superadmin.token))
            .send({ store_id: otherStoreId }),
        ),
      );
      const succeeded = results.filter((r) => r.status === 201);
      const conflicted = results.filter((r) => r.status === 409);
      expect(succeeded.length).toBe(1);
      expect(conflicted.length).toBe(attempts - 1);

      // Bazada ham AYNAN bitta qator qolgani tasdiqlanadi (RLS bypass —
      // `user_stores` store-skopli, SUPERADMIN ko'rinishidagi tekshiruv).
      const rows = await runWithTenantContext({ storeId: null, bypass: true }, () =>
        dataSource.getRepository(UserStore).find({ where: { user_id: user.id, store_id: otherStoreId } }),
      );
      expect(rows).toHaveLength(1);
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

      // AUD-03 — USER_REMOVED_FROM_STORE audit yozuvi.
      const auditRow = await dataSource.getRepository(AuditLog).findOne({
        where: { entity: 'superadmin/users', action: 'USER_REMOVED_FROM_STORE' },
        order: { id: 'DESC' },
      });
      expect(auditRow).not.toBeNull();
      expect(auditRow!.method).toBe('DELETE');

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

  /**
   * B.3/B.4 (SA-PANEL-SPEC.md) — SA ishchisi topshiriqda ko'rsatilmagan
   * (manager topshirig'i kamchiligi) ikki endpointni yopadi:
   * `GET /superadmin/users` (ro'yxat) va `GET /superadmin/users/:id`
   * (bitta foydalanuvchi) — `SuperadminUsersPage`/`SuperadminUserDetailPage`/
   * `SuperadminStoreDetailPage`dagi "Xodim biriktirish" tanlov ro'yxati
   * shularga tayanadi (`superadmin.api.ts` izohi).
   */
  describe('B.3/B.4 — GET /superadmin/users (ro\'yxat) va GET /superadmin/users/:id', () => {
    it("ro'yxat — sahifalash/qidiruv ishlaydi, parol hash javobga tushmaydi", async () => {
      const user = await createPlainUser('list-search');
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users?search=${encodeURIComponent(user.email)}&limit=10`)
        .set(auth(superadmin.token))
        .expect(200);

      expect(res.body.meta).toMatchObject({ page: 1, limit: 10 });
      const row = res.body.data.find((u: { id: number }) => u.id === user.id);
      expect(row).toBeDefined();
      expect(JSON.stringify(res.body)).not.toContain('password_hash');
      expect(JSON.stringify(res.body)).not.toMatch(/\$2b\$/);
    });

    it("ro'yxatdagi har bir qatorda foydalanuvchining do'konlari bor (N+1 yo'q, batch)", async () => {
      const user = await createPlainUser('list-stores', { store_id: mainStoreId });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users?search=${encodeURIComponent(user.email)}`)
        .set(auth(superadmin.token))
        .expect(200);

      const row = res.body.data.find((u: { id: number }) => u.id === user.id);
      expect(row.stores).toHaveLength(1);
      expect(row.stores[0]).toMatchObject({ id: mainStoreId });
    });

    it("unassigned=true filtri — hech qanday do'konga biriktirilmagan foydalanuvchini topadi, biriktirilganini chiqarib tashlaydi", async () => {
      const unassigned = await createPlainUser('unassigned-a');
      const assigned = await createPlainUser('unassigned-b', { store_id: mainStoreId });

      const res = await request(app.getHttpServer())
        .get('/api/v1/superadmin/users?unassigned=true&limit=200')
        .set(auth(superadmin.token))
        .expect(200);

      const ids = res.body.data.map((u: { id: number }) => u.id);
      expect(ids).toContain(unassigned.id);
      expect(ids).not.toContain(assigned.id);
    });

    it("role filtri — faqat mos rol qaytadi", async () => {
      const user = await createPlainUser('role-filter', { role: UserRole.OMBORCHI });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users?role=OMBORCHI&search=${encodeURIComponent(user.email)}`)
        .set(auth(superadmin.token))
        .expect(200);

      expect(res.body.data.every((u: { role: string }) => u.role === 'OMBORCHI')).toBe(true);
      expect(res.body.data.map((u: { id: number }) => u.id)).toContain(user.id);
    });

    it("isActive=false filtri — nofaol foydalanuvchini topadi", async () => {
      const user = await createPlainUser('inactive-filter', { is_active: false });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users?isActive=false&search=${encodeURIComponent(user.email)}`)
        .set(auth(superadmin.token))
        .expect(200);

      expect(res.body.data.map((u: { id: number }) => u.id)).toContain(user.id);
    });

    it("GET /superadmin/users/:id — bitta foydalanuvchi + do'konlari, parol hash yo'q", async () => {
      const user = await createPlainUser('detail', { store_id: mainStoreId });
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users/${user.id}`)
        .set(auth(superadmin.token))
        .expect(200);

      expect(res.body.data).toMatchObject({ id: user.id, email: user.email });
      expect(res.body.data.stores).toHaveLength(1);
      expect(res.body.data.stores[0]).toMatchObject({ id: mainStoreId });
      expect(JSON.stringify(res.body)).not.toContain('password_hash');
      expect(JSON.stringify(res.body)).not.toMatch(/\$2b\$/);
    });

    it("GET /superadmin/users/:id — mavjud bo'lmagan id -> 404", async () => {
      await request(app.getHttpServer())
        .get('/api/v1/superadmin/users/999999999')
        .set(auth(superadmin.token))
        .expect(404);
    });

    it.each([UserRole.ADMIN, UserRole.MENEJER])('%s tokeni bilan GET /superadmin/users -> 403', async (role) => {
      await request(app.getHttpServer())
        .get('/api/v1/superadmin/users')
        .set(auth(roles[role].token))
        .expect(403);
    });

    it.each([UserRole.ADMIN, UserRole.MENEJER])('%s tokeni bilan GET /superadmin/users/:id -> 403', async (role) => {
      const user = await createPlainUser(`detail-forbidden-${role}`);
      await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users/${user.id}`)
        .set(auth(roles[role].token))
        .expect(403);
    });
  });

  /**
   * SA-USERS-CRUD ishchi agenti — manager topgan bo'shliq: `SuperadminUsersPage.
   * tsx` "Tahrirlash"/"Faollashtirish"/"O'chirish" tugmalari (`useUpdatePlatformUser`/
   * `useDeletePlatformUser`) chaqiradigan `PATCH`/`DELETE /superadmin/users/:id`
   * ILGARI backendda UMUMAN YO'Q edi (haqiqiy ishlatishda 404).
   */
  describe('PATCH /superadmin/users/:id', () => {
    it("maydonlarni yangilaydi (full_name/phone/role), parol hash javobga tushmaydi", async () => {
      const user = await createPlainUser('patch-fields');
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${user.id}`)
        .set(auth(superadmin.token))
        .send({ full_name: "Yangilangan F.I.Sh.", phone: '+998909998877', role: UserRole.OMBORCHI })
        .expect(200);

      expect(res.body.data).toMatchObject({
        id: user.id, full_name: "Yangilangan F.I.Sh.", phone: '+998909998877', role: UserRole.OMBORCHI,
      });
      expect(JSON.stringify(res.body)).not.toContain('password_hash');
      expect(JSON.stringify(res.body)).not.toMatch(/\$2b\$/);
    });

    it("{ is_active: false } — FAQAT shu maydon (tezkor \"Faollashtirish\"/bloklash amali, qolgan maydonlar o'zgarmaydi)", async () => {
      const user = await createPlainUser('patch-partial');
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${user.id}`)
        .set(auth(superadmin.token))
        .send({ is_active: false })
        .expect(200);

      expect(res.body.data).toMatchObject({ id: user.id, is_active: false, email: user.email });
    });

    it("parol berilsa qayta hashlanadi — yangi parol bilan login qila oladi", async () => {
      const user = await createPlainUser('patch-password', { store_id: mainStoreId });
      const newPassword = 'YangiParol456!';
      await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${user.id}`)
        .set(auth(superadmin.token))
        .send({ password: newPassword })
        .expect(200);

      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: newPassword })
        .expect(200);
      expect(login.body.data).toHaveProperty('access_token');
    });

    it('email boshqa foydalanuvchiga tegishli bo\'lsa -> 409', async () => {
      const user1 = await createPlainUser('patch-dup-1');
      const user2 = await createPlainUser('patch-dup-2');
      await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${user1.id}`)
        .set(auth(superadmin.token))
        .send({ email: user2.email })
        .expect(409);
    });

    it("mavjud bo'lmagan foydalanuvchi -> 404", async () => {
      await request(app.getHttpServer())
        .patch('/api/v1/superadmin/users/999999999')
        .set(auth(superadmin.token))
        .send({ full_name: 'Mavjud emas' })
        .expect(404);
    });

    it.each([UserRole.ADMIN, UserRole.MENEJER])('%s tokeni bilan PATCH -> 403', async (role) => {
      const user = await createPlainUser(`patch-forbidden-${role}`);
      await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${user.id}`)
        .set(auth(roles[role].token))
        .send({ full_name: 'x' })
        .expect(403);
    });
  });

  describe('DELETE /superadmin/users/:id', () => {
    it("muvaffaqiyatli o'chiradi — user_stores VA user_permissions ham o'chadi (BITTA tranzaksiya)", async () => {
      const user = await createPlainUser('delete-success', { store_id: mainStoreId });

      // Ruxsat override beramiz — DELETE shuni ham tozalashi kerak.
      await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${user.id}/permissions`)
        .set(auth(superadmin.token))
        .send({ permission_code: 'reports.sales', granted: true, store_id: mainStoreId })
        .expect(200);

      const res = await request(app.getHttpServer())
        .delete(`/api/v1/superadmin/users/${user.id}`)
        .set(auth(superadmin.token))
        .expect(200);
      expect(res.body.data).toMatchObject({ success: true });

      const stillThere = await dataSource.getRepository(User).findOneBy({ id: user.id });
      expect(stillThere).toBeNull();

      await runWithTenantContext({ storeId: null, bypass: true }, async () => {
        const stores = await dataSource.getRepository(UserStore).find({ where: { user_id: user.id } });
        const perms = await dataSource.getRepository(UserPermission).find({ where: { user_id: user.id } });
        expect(stores).toHaveLength(0);
        expect(perms).toHaveLength(0);
      });
    });

    it("o'zini o'chirishga urinish -> 400 (platformani boshqarib bo'lmas holga keltiradi)", async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/superadmin/users/${superadmin.id}`)
        .set(auth(superadmin.token))
        .expect(400);
      expect(res.body.message).toContain("O'z hisobingizni o'chira olmaysiz");
    });

    it("mavjud bo'lmagan foydalanuvchi -> 404", async () => {
      await request(app.getHttpServer())
        .delete('/api/v1/superadmin/users/999999999')
        .set(auth(superadmin.token))
        .expect(404);
    });

    it.each([UserRole.ADMIN, UserRole.MENEJER])('%s tokeni bilan DELETE -> 403', async (role) => {
      const user = await createPlainUser(`delete-forbidden-${role}`);
      await request(app.getHttpServer())
        .delete(`/api/v1/superadmin/users/${user.id}`)
        .set(auth(roles[role].token))
        .expect(403);
    });

    /**
     * `modules/users/users.service.ts#remove` BILAN BIR XIL xavf sinfi —
     * FK `ON DELETE RESTRICT` oldindan tekshirilmasa 500 bilan qulaydi.
     * `fk-delete-conflict.e2e-spec.ts`dagi "Foydalanuvchi — stock_movements
     * bilan bog'langan" BILAN BIR XIL naqsh, lekin `/superadmin/users/:id`
     * (SUPERADMIN yo'li) orqali.
     */
    describe("bog'liq yozuvlar bor — 409 (500 emas)", () => {
      let categoryId: number;
      let unitId: number;

      beforeAll(async () => {
        categoryId = await createCategory(app, roles[UserRole.ADMIN].token, `sadel-${SUFFIX}`);
        unitId = await createUnit(dataSource, `sadel-${SUFFIX}`);
      }, 30_000);

      afterAll(async () => {
        await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
          dataSource.getRepository(Category).delete(categoryId),
        );
        await dataSource.getRepository(Unit).delete(unitId);
      });

      it("ombor harakati tarixida ishtirok etgan -> 409", async () => {
        const movementUser = await createRoleSession(app, dataSource, UserRole.OMBORCHI, `sadel-mv-${SUFFIX}`);
        const warehouseId = await createWarehouse(dataSource, `sadel-mv-${SUFFIX}`);
        // ADR-12 — an OMBORCHI moves stock only in a warehouse he manages.
        await setWarehouseManager(dataSource, warehouseId, movementUser.id);
        const product = await createProduct(app, roles[UserRole.ADMIN].token, {
          suffix: `SADEL-MV-${SUFFIX}`, categoryId, unitId, purchasePrice: 1000, salePrice: 2000,
        });
        await addStock(app, movementUser.token, { productId: product.id, warehouseId, quantity: 3 });

        try {
          const res = await request(app.getHttpServer())
            .delete(`/api/v1/superadmin/users/${movementUser.id}`)
            .set(auth(superadmin.token))
            .expect(409);
          expect(res.body.message).toContain('harakat');
        } finally {
          await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
            await dataSource.getRepository(StockMovement).delete({ product_id: product.id });
            await dataSource.getRepository(Product).delete(product.id);
            await dataSource.getRepository(Warehouse).delete(warehouseId);
          });
          await dataSource.getRepository(User).delete(movementUser.id);
        }
      }, 30_000);

      /**
       * `cash_shifts.opened_by` — `modules/users/users.service.ts#remove`
       * UMUMAN TEKSHIRMAYDIGAN jadval (manager topshirig'ida ANIQ
       * ko'rsatilgan "va h.k." misoli) — SUPERADMIN yo'lida ALOHIDA
       * qo'shilgan himoya shuni tasdiqlaydi.
       */
      it("kassa smenasini ochgan -> 409", async () => {
        const cashierUser = await createRoleSession(app, dataSource, UserRole.SOTUVCHI, `sadel-cs-${SUFFIX}`);
        const warehouseId = await createWarehouse(dataSource, `sadel-cs-${SUFFIX}`);

        await request(app.getHttpServer())
          .post('/api/v1/cash-shifts')
          .set(auth(cashierUser.token))
          .send({ warehouse_id: warehouseId, starting_cash: 100000 })
          .expect(201);

        try {
          const res = await request(app.getHttpServer())
            .delete(`/api/v1/superadmin/users/${cashierUser.id}`)
            .set(auth(superadmin.token))
            .expect(409);
          expect(res.body.message).toContain('kassa smenalarini');
        } finally {
          // `cash_shifts`/`warehouses` RLS ostida (`rls_tables`, 01-schema.sql)
          // — bypass'siz to'g'ridan-to'g'ri `dataSource` orqali o'chirish
          // "muvaffaqiyatli" ko'rinadi, lekin AFFECTED 0 (jim ketadi), qator
          // qoladi — keyingi `User`ni o'chirish HAMON FK bilan qulaydi.
          await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
            await dataSource.getRepository(CashShift).delete({ warehouse_id: warehouseId });
            await dataSource.getRepository(Warehouse).delete(warehouseId);
          });
          await dataSource.getRepository(User).delete(cashierUser.id);
        }
      }, 30_000);
    });
  });
});
