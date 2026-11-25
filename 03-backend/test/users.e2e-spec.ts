/**
 * SEC-01 amaliy qism (ACCEPTANCE.md, B-bo'lim): ADMIN tasdiqlashini kutayotgan
 * (`is_active=false`) hisoblarni `GET /users?isActive=false` orqali topa
 * olishi kerak — aks holda UI jarayoni ishlamaydi (xodim kutib qolib ketadi).
 * Bu fayl ikkitasini tekshiradi:
 *  1. `GET /users?isActive=false/true` SQL darajasida filtr beradi
 *     (`QueryUserDto.isActive` + `UsersService.findAll` allaqachon mavjud —
 *     regress testi).
 *  2. `/users` butunlay ADMIN-only ekanligi (`@Roles(UserRole.ADMIN)` sinf
 *     darajasida) — boshqa 3 rol uchun 403.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { AuditLog, User, UserRole, UserStore } from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import { resolveMainStoreId } from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe("SEC-01 — foydalanuvchilar ro'yxati, isActive filtri va RBAC (e2e)", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let pendingUserId: number;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);

    // ADMIN tasdiqlashini kutayotgan (is_active=false) xodim — to'g'ridan-
    // to'g'ri repozitoriy orqali, haqiqiy register oqimi (SEC-01) prod
    // rejimida qiladigan narsani soddalashtirib.
    const usersRepo = dataSource.getRepository(User);
    const pending = await usersRepo.save(usersRepo.create({
      full_name: `E2E Kutayotgan ${SUFFIX}`,
      email: `e2e-pending-${SUFFIX}@binokor.uz`,
      password_hash: '$2b$10$invalidHashForPendingUserTestOnly0000000000000000000',
      role: UserRole.SOTUVCHI,
      is_active: false,
    }));
    pendingUserId = pending.id;

    // MT-01/A.6 — to'g'ridan-to'g'ri repozitoriy orqali yaratilgan foydalanuvchi
    // avtomatik `user_stores` olmaydi — ADMIN uning do'koniga tegishli
    // bo'lmasa `UsersService.findAll`/`findOne` endi uni UMUMAN ko'rmaydi
    // (MT-03 — boshqa do'kon xodimini "taxmin qilib" ko'rish mumkin emas).
    // Shu testda ADMIN BILAN BIR XIL do'konga biriktiriladi.
    const mainStoreId = await resolveMainStoreId(dataSource);
    // MT-06 — `user_stores` RLS ostida: to'g'ridan-to'g'ri (HTTP'siz) yozuv
    // ANIQ do'kon kontekstida bajariladi, aks holda policy yozuvni rad etadi
    // (`helpers/roles.ts` bilan BIR XIL naqsh).
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(UserStore).save(
        dataSource.getRepository(UserStore).create({ user_id: pendingUserId, store_id: mainStoreId }),
      ),
    );
  }, 60_000);

  afterAll(async () => {
    await dataSource.getRepository(User).delete(pendingUserId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function authed(role: UserRole) {
    return {
      get: (path: string) =>
        request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${sessions[role].token}`),
      patch: (path: string) =>
        request(app.getHttpServer()).patch(path).set('Authorization', `Bearer ${sessions[role].token}`),
    };
  }

  describe('RBAC — /users ADMIN-only (regress)', () => {
    for (const role of [UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI]) {
      it(`GET /users — ${role} uchun 403`, async () => {
        await authed(role).get('/api/v1/users').expect(403);
      });
    }

    it('GET /users — ADMIN uchun 200', async () => {
      await authed(UserRole.ADMIN).get('/api/v1/users').expect(200);
    });
  });

  describe('GET /users?isActive — SQL darajasida filtr', () => {
    it('isActive=false — faqat kutayotgan (nofaol) hisoblar qaytadi', async () => {
      const res = await authed(UserRole.ADMIN)
        .get(`/api/v1/users?isActive=false&search=${encodeURIComponent(SUFFIX)}`)
        .expect(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      for (const u of res.body.data as { id: number; is_active: boolean }[]) {
        expect(u.is_active).toBe(false);
      }
      expect(res.body.data.some((u: { id: number }) => u.id === pendingUserId)).toBe(true);
    });

    it('isActive=true — kutayotgan hisob ro\'yxatda chiqmaydi', async () => {
      const res = await authed(UserRole.ADMIN)
        .get(`/api/v1/users?isActive=true&search=${encodeURIComponent(SUFFIX)}`)
        .expect(200);
      expect(res.body.data.some((u: { id: number }) => u.id === pendingUserId)).toBe(false);
      for (const u of res.body.data as { id: number; is_active: boolean }[]) {
        expect(u.is_active).toBe(true);
      }
    });

    it("isActive berilmasa — ikkisi ham (faol va kutayotgan) ro'yxatda", async () => {
      const res = await authed(UserRole.ADMIN)
        .get(`/api/v1/users?search=${encodeURIComponent(SUFFIX)}`)
        .expect(200);
      const ids = (res.body.data as { id: number }[]).map((u) => u.id);
      expect(ids).toContain(pendingUserId);
      expect(ids).toContain(sessions[UserRole.ADMIN].id);
    });
  });

  describe('PATCH /users/:id — kutayotgan hisobni bir bosishda faollashtirish', () => {
    it("is_active:true — ADMIN faollashtirgandan keyin kutayotganlar ro'yxatidan chiqadi", async () => {
      const res = await authed(UserRole.ADMIN)
        .patch(`/api/v1/users/${pendingUserId}`)
        .send({ is_active: true })
        .expect(200);
      expect(res.body.data.is_active).toBe(true);

      const check = await authed(UserRole.ADMIN)
        .get(`/api/v1/users?isActive=false&search=${encodeURIComponent(SUFFIX)}`)
        .expect(200);
      expect(check.body.data.some((u: { id: number }) => u.id === pendingUserId)).toBe(false);

      // Keyingi testlar (va isActive=true tekshiruvi) uchun yana nofaol holatga qaytaramiz.
      await authed(UserRole.ADMIN).patch(`/api/v1/users/${pendingUserId}`).send({ is_active: false }).expect(200);
    });

    // Qabul auditi (nachalnik ko'rigi, 5-band) — "kim kimni tizimga kiritdi"
    // kuzatilishi SHART (SYS-02): faollashtirish global `AuditInterceptor`
    // orqali `UPDATE /users/:id` sifatida yoziladi, qo'lda chaqirilgan yangi
    // endpoint shart emas — shu yozuv haqiqatan bazaga tushganini tasdiqlaymiz.
    it("faollashtirish PATCH /users/:id — audit jurnaliga UPDATE yozuvi tushadi (SYS-02)", async () => {
      await authed(UserRole.ADMIN).patch(`/api/v1/users/${pendingUserId}`).send({ is_active: true }).expect(200);

      const row = await dataSource.getRepository(AuditLog).findOne({
        where: { entity: 'users', entity_id: String(pendingUserId), action: 'UPDATE' },
        order: { id: 'DESC' },
      });
      expect(row).not.toBeNull();
      expect(row!.method).toBe('PATCH');
      expect(row!.status_code).toBe(200);
      expect(row!.user_id).toBe(sessions[UserRole.ADMIN].id);
      expect(row!.new_value).not.toBeNull();
      expect(row!.new_value).toHaveProperty('is_active', true);

      // Keyingi testlarga ta'sir qilmasligi uchun yana nofaol holatga qaytaramiz.
      await authed(UserRole.ADMIN).patch(`/api/v1/users/${pendingUserId}`).send({ is_active: false }).expect(200);
    });
  });

  /**
   * PRM/A.4 (nachalnik ko'rigi, 2026-11-25) — ishchi agent `ASSIGNABLE_USER_ROLES`
   * + `@IsIn` bilan `UserRole`ga `SUPERADMIN` qo'shilishi ochgan huquq
   * kengaytirish teshigini (do'kon ADMINi o'ziga/xodimiga platforma rolini
   * tayinlab olishi) yopganini da'vo qildi (`assignable-roles.ts`), lekin
   * bu aniq stsenariy uchun HECH QANDAY e2e test yo'q edi — faqat DTO
   * darajasida "ishonib qoldirilgan". Shu band qo'shiladi.
   */
  describe('PRM — platforma rolini ADMIN token bilan tayinlash urinishi (huquq kengaytirish regressiyasi)', () => {
    it("PATCH /users/:id {role:'SUPERADMIN'} — ADMIN tokeni bilan 400 (DTO validatsiyasi, rol o'zgarmaydi)", async () => {
      const target = sessions[UserRole.SOTUVCHI];

      await authed(UserRole.ADMIN)
        .patch(`/api/v1/users/${target.id}`)
        .send({ role: 'SUPERADMIN' })
        .expect(400);

      const row = await dataSource.getRepository(User).findOneBy({ id: target.id });
      expect(row!.role).toBe(UserRole.SOTUVCHI);
    });
  });
});
