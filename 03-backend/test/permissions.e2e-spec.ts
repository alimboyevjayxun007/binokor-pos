/**
 * PRM-02/04/05/06/07 (ACCEPTANCE-2.md, A.4/A.5) — ruxsatlar (permission)
 * modeli uchidan-uchiga testi.
 *
 * MUHIM, HALOL OCHIQ ESLATMA (deviation PRM-02ning ACCEPTANCE-2.md'dagi
 * ILLUSTRATIV misolidan): hujjat "SOTUVCHIga `reports.financial` GRANT
 * qilinadi → `GET /reports/sales`ga kira oladi (avval 403)" deb yozgan,
 * LEKIN bu `PRM-03`/`docs/ishlar/PRM-RUXSATLAR.md` C.1'dagi ANIQ qarorga
 * ZID: mavjud 78 endpoint (shu jumladan `/reports/sales`) FAQAT `@Roles()`
 * bilan himoyalangan qoladi, `PermissionsGuard`/`user_permissions`
 * UMUMAN tegmaydi (parallel tizim, PRM-08 backlog). Shuning uchun bu test
 * effektiv ruxsat FORMULASINING O'ZINI (A.5, `JwtStrategy.validate()` →
 * `GET /auth/me` javobidagi `permissions` ro'yxati) va YANGI SA
 * endpointlarini (`@RequirePermission`) tekshiradi — mavjud `/reports/sales`
 * yoki `POST /users`ga EMAS (ular ATAYLAB tegilmagan, regressiya xavfi).
 * Haqiqiy ruxsat kodi ham `reports.financial` (hujjatda ILLUSTRATIV, 49/50
 * kodlik haqiqiy katalogda YO'Q) o'rniga `reports.sales` (haqiqiy B.1 kodi).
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
import { resolveMainStoreId } from './helpers/fixtures.js';
import { createStore } from './fixtures/two-store.fixture.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

describe('PRM — ruxsatlar (permission) modeli (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let mainStoreId: number;
  let otherStoreId: number;
  let superadmin: RoleSession;
  let roles: Record<UserRole, RoleSession>;
  const suffix = `${Date.now()}`;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();

    dataSource = app.get(DataSource);
    mainStoreId = await resolveMainStoreId(dataSource);
    otherStoreId = await createStore(dataSource, `PRM boshqa do'kon ${suffix}`);

    superadmin = await createSuperadminSession(app, dataSource, suffix);
    roles = await createAllRoleSessions(app, dataSource, suffix);
  }, 60_000);

  afterAll(async () => {
    await deleteRoleSessions(dataSource, roles);
    await deleteSuperadminSession(dataSource, superadmin);
    await dataSource.getRepository(Store).delete(otherStoreId);
    await app.close();
  });

  function auth(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  async function me(token: string) {
    const res = await request(app.getHttpServer()).get('/api/v1/auth/me').set(auth(token)).expect(200);
    return res.body.data as { permissions: string[] };
  }

  describe('PRM-01 — GET /superadmin/permissions', () => {
    it('SUPERADMIN uchun 200, kamida 49 kod', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/superadmin/permissions')
        .set(auth(superadmin.token))
        .expect(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(49);
      expect(res.body.data.map((p: { code: string }) => p.code)).toContain('platform.permissions.manage');
    });

    it("do'kon ADMINi uchun 403 (PRM-06)", async () => {
      await request(app.getHttpServer())
        .get('/api/v1/superadmin/permissions')
        .set(auth(roles[UserRole.ADMIN].token))
        .expect(403);
    });

    it('tokensiz 401', async () => {
      await request(app.getHttpServer()).get('/api/v1/superadmin/permissions').expect(401);
    });
  });

  describe('PRM-06 — PATCH/GET /superadmin/users/:id/permissions faqat SUPERADMIN', () => {
    it("do'kon ADMINi PATCH qilishga urinsa — 403 (SUPERADMIN emas)", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${roles[UserRole.SOTUVCHI].id}/permissions`)
        .set(auth(roles[UserRole.ADMIN].token))
        .send({ permission_code: 'reports.sales', granted: true, store_id: mainStoreId })
        .expect(403);
    });

    it("MENEJER GET qilishga urinsa — 403", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users/${roles[UserRole.SOTUVCHI].id}/permissions`)
        .set(auth(roles[UserRole.MENEJER].token))
        .expect(403);
    });
  });

  describe('PRM-07 — ruxsat faqat foydalanuvchi biriktirilgan do\'kon doirasida beriladi', () => {
    it("SOTUVCHI boshqa (biriktirilmagan) do'kon uchun ruxsat berilsa — 400", async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${roles[UserRole.SOTUVCHI].id}/permissions`)
        .set(auth(superadmin.token))
        .send({ permission_code: 'reports.sales', granted: true, store_id: otherStoreId })
        .expect(400);
      expect(res.body.message).toContain("biriktirilmagan");
    });

    it("mavjud bo'lmagan foydalanuvchi uchun — 404", async () => {
      await request(app.getHttpServer())
        .patch('/api/v1/superadmin/users/999999999/permissions')
        .set(auth(superadmin.token))
        .send({ permission_code: 'reports.sales', granted: true, store_id: mainStoreId })
        .expect(404);
    });

    it("mavjud bo'lmagan ruxsat kodi — 404", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${roles[UserRole.SOTUVCHI].id}/permissions`)
        .set(auth(superadmin.token))
        .send({ permission_code: 'this.code.does.not.exist', granted: true, store_id: mainStoreId })
        .expect(404);
    });
  });

  describe('PRM-02/05 — GRANT effektiv ruxsatga DARHOL (keshlanmagan) ta\'sir qiladi, eski token bilan ham', () => {
    it("standart holatda SOTUVCHI'da 'reports.sales' YO'Q, lekin 'orders.create' BOR (rol standarti)", async () => {
      const body = await me(roles[UserRole.SOTUVCHI].token);
      expect(body.permissions).not.toContain('reports.sales');
      expect(body.permissions).toContain('orders.create');
    });

    it("SUPERADMIN SOTUVCHIga 'reports.sales'ni GRANT qiladi (200) → ESKI token bilan GET /auth/me DARHOL ko'rsatadi", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${roles[UserRole.SOTUVCHI].id}/permissions`)
        .set(auth(superadmin.token))
        .send({ permission_code: 'reports.sales', granted: true, store_id: mainStoreId })
        .expect(200);

      // PRM-05 — token QAYTA CHIQARILMAGAN, shu ESKI tokenning o'zi bilan.
      const body = await me(roles[UserRole.SOTUVCHI].token);
      expect(body.permissions).toContain('reports.sales');
    });

    it('GET /superadmin/users/:id/permissions — rol standarti VA override ALOHIDA ko\'rsatiladi', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/superadmin/users/${roles[UserRole.SOTUVCHI].id}/permissions`)
        .set(auth(superadmin.token))
        .expect(200);

      expect(res.body.data.role).toBe(UserRole.SOTUVCHI);
      expect(res.body.data.role_permissions).not.toContain('reports.sales');
      expect(
        res.body.data.overrides.some(
          (o: { permission_code: string; granted: boolean; store_id: number }) =>
            o.permission_code === 'reports.sales' && o.granted === true && o.store_id === mainStoreId,
        ),
      ).toBe(true);
    });

    it('bir xil (user, store, code) uchun ikkinchi PATCH — UPSERT (yangi qator qo\'shilmaydi)', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${roles[UserRole.SOTUVCHI].id}/permissions`)
        .set(auth(superadmin.token))
        .send({ permission_code: 'reports.sales', granted: true, store_id: mainStoreId })
        .expect(200);

      // MT-06 — `user_permissions` RLS ostida: to'g'ridan-to'g'ri `dataSource`
      // so'rovi kontekstsiz 0 qator ko'rsatardi (himoya ishlayotganining o'zi
      // isboti) — shuning uchun bu TASDIQ so'rovi ANIQ do'kon konteksti
      // bilan (`runWithTenantContext`, boshqa test fayllari bilan BIR XIL
      // naqsh).
      const rows = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.query(
          'SELECT count(*)::int AS c FROM user_permissions WHERE user_id = $1 AND store_id = $2 AND permission_code = $3',
          [roles[UserRole.SOTUVCHI].id, mainStoreId, 'reports.sales'],
        ),
      );
      expect(rows[0].c).toBe(1);
    });

    it("DELETE override → rol standart holatiga qaytadi (eski token bilan ham DARHOL)", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/superadmin/users/${roles[UserRole.SOTUVCHI].id}/permissions/reports.sales`)
        .query({ store_id: mainStoreId })
        .set(auth(superadmin.token))
        .expect(200);

      const body = await me(roles[UserRole.SOTUVCHI].token);
      expect(body.permissions).not.toContain('reports.sales');
    });

    it("mavjud bo'lmagan override'ni DELETE qilish — 404", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/superadmin/users/${roles[UserRole.SOTUVCHI].id}/permissions/reports.sales`)
        .query({ store_id: mainStoreId })
        .set(auth(superadmin.token))
        .expect(404);
    });

    it("aniq REVOKE (granted=false) standart GRANTdan USTUN — ADMINdan 'users.manage' olib tashlansa, effektiv ro'yxatda YO'QOLADI", async () => {
      const before = await me(roles[UserRole.ADMIN].token);
      expect(before.permissions).toContain('users.manage');

      await request(app.getHttpServer())
        .patch(`/api/v1/superadmin/users/${roles[UserRole.ADMIN].id}/permissions`)
        .set(auth(superadmin.token))
        .send({ permission_code: 'users.manage', granted: false, store_id: mainStoreId })
        .expect(200);

      const after = await me(roles[UserRole.ADMIN].token);
      expect(after.permissions).not.toContain('users.manage');

      // Tozalash — keyingi testlar ADMIN sessiyasidan foydalanishi mumkin.
      await request(app.getHttpServer())
        .delete(`/api/v1/superadmin/users/${roles[UserRole.ADMIN].id}/permissions/users.manage`)
        .query({ store_id: mainStoreId })
        .set(auth(superadmin.token))
        .expect(200);
    });
  });

  describe('PRM-04 — audit: GRANT/REVOKE/RESET audit_logs ga to\'g\'ridan-to\'g\'ri bazadan tasdiqlanadi', () => {
    it("PERMISSION_GRANTED/PERMISSION_RESET yozuvlari mavjud (SOTUVCHI), old_value/new_value'da password_hash YO'Q", async () => {
      const rows: { action: string; old_value: unknown; new_value: unknown; entity: string }[] =
        await dataSource.query(
          `SELECT action, old_value, new_value, entity FROM audit_logs
           WHERE entity = 'permissions' AND entity_id = $1
           ORDER BY id DESC LIMIT 20`,
          [String(roles[UserRole.SOTUVCHI].id)],
        );

      expect(rows.length).toBeGreaterThan(0);
      expect(rows.some((r) => r.action === 'PERMISSION_GRANTED')).toBe(true);
      // Nachalnik ko'rigi (2026-11-25) — SOTUVCHIga qilingan yagona DELETE
      // ('reports.sales' override'ini o'chirish) bir GRANT'ni olib tashlagan
      // (standart holatga qaytarish), ANIQ DENY EMAS — shuning uchun endi
      // ALOHIDA `PERMISSION_RESET` yoziladi, `PERMISSION_REVOKED` BILAN
      // aralashmaydi (pastdagi ADMIN testi aniq REVOKE holatini tekshiradi).
      expect(rows.some((r) => r.action === 'PERMISSION_RESET')).toBe(true);
      expect(rows.some((r) => r.action === 'PERMISSION_REVOKED')).toBe(false);

      for (const row of rows) {
        const serialized = JSON.stringify([row.old_value, row.new_value]);
        expect(serialized).not.toContain('password_hash');
      }
    });

    it("PERMISSION_REVOKED (aniq DENY, PATCH granted=false) PERMISSION_RESET (DELETE)dan ALOHIDA yoziladi (ADMIN)", async () => {
      const rows: { action: string }[] = await dataSource.query(
        `SELECT action FROM audit_logs WHERE entity = 'permissions' AND entity_id = $1 ORDER BY id DESC LIMIT 20`,
        [String(roles[UserRole.ADMIN].id)],
      );

      // ADMIN uchidagi stsenariy: avval aniq DENY (PATCH granted=false —
      // 'users.manage'ni olib tashlash), so'ng tozalash uchun DELETE
      // (standart holatga qaytarish) — ikkisi IKKI XIL action.
      expect(rows.some((r) => r.action === 'PERMISSION_REVOKED')).toBe(true);
      expect(rows.some((r) => r.action === 'PERMISSION_RESET')).toBe(true);
    });
  });

  describe("PRM-03 — @RequirePermission haqiqiy SUPERADMIN endpointida ishlaydi (AND bilan @Roles)", () => {
    it("SUPERADMIN token'ida 'platform.permissions.manage' BOR (rol standarti) — superadmin endpointlariga kira oladi", async () => {
      const body = await me(superadmin.token);
      expect(body.permissions).toContain('platform.permissions.manage');
    });
  });
});
