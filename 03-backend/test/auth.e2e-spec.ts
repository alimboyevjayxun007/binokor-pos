/**
 * Autentifikatsiya uchidan-uchiga testlari.
 *
 * Bu testlar HAQIQIY ma'lumotlar bazasiga ulanadi (`.env` dagi `DB_NAME`),
 * ya'ni TypeORM, validatsiya, guard va xato filtri — hammasi birga tekshiriladi.
 * Har bir test o'zi yaratgan foydalanuvchini oxirida o'chiradi, shuning uchun
 * bazada axlat qolmaydi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcrypt';
import { AppModule } from '../src/app.module.js';
import { AuditLog, Store, User, UserRole, UserStore } from '../src/database/entities/index.js';
import { createRoleSession, deleteRoleSessions, TEST_PASSWORD as ROLE_TEST_PASSWORD, type RoleSession } from './helpers/roles.js';
import { createStore } from './fixtures/two-store.fixture.js';
import { resolveMainStoreId } from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

/** Test foydalanuvchisi — har safar noyob email, parallel ishga tushishga chidamli. */
const TEST_EMAIL = `e2e-auth-${Date.now()}@binokor.uz`;
const TEST_PASSWORD = 'Parol123!';

describe('Autentifikatsiya (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let accessToken: string;
  let refreshToken: string;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    // main.ts dagi sozlamalarni takrorlaymiz — aks holda test haqiqiy
    // serverdan farq qiladigan muhitda ishlaydi
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();

    dataSource = app.get(DataSource);
  }, 60_000);

  afterAll(async () => {
    await dataSource.getRepository(User).delete({ email: TEST_EMAIL });
    await app.close();
  });

  describe('POST /auth/register', () => {
    it("yangi foydalanuvchi yaratadi va tokenlar qaytaradi", async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          full_name: 'E2E Test Foydalanuvchi',
          email: TEST_EMAIL,
          password: TEST_PASSWORD,
          phone: '+998901112233',
        })
        .expect(201);

      expect(res.body.data).toHaveProperty('access_token');
      expect(res.body.data).toHaveProperty('refresh_token');
      expect(res.body.data.user.email).toBe(TEST_EMAIL);
      // Standart rol — brief 4.1 ga ko'ra SOTUVCHI
      expect(res.body.data.user.role).toBe('SOTUVCHI');
    });

    it('parol hash ini javobga qaytarmaydi', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: TEST_EMAIL, password: TEST_PASSWORD })
        .expect(200);

      expect(res.body.data.user).not.toHaveProperty('password_hash');
      expect(JSON.stringify(res.body)).not.toContain('$2b$');
    });

    it('takroriy email uchun 409 qaytaradi', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ full_name: 'Yana Bir', email: TEST_EMAIL, password: TEST_PASSWORD })
        .expect(409);

      expect(res.body.message).toContain("ro'yxatdan o'tgan");
      expect(res.body.error).toBe('Conflict');
    });

    it("role parametrini qabul qilmaydi (privilege escalation rad etiladi)", async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          full_name: 'Hacker User',
          email: 'hacker@binokor.uz',
          password: TEST_PASSWORD,
          role: 'ADMIN',
        })
        .expect(400);
    });

    it("noto'g'ri ma'lumotda o'zbekcha validatsiya xatolarini qaytaradi", async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ full_name: 'A', email: 'email-emas', password: '123' })
        .expect(400);

      expect(Array.isArray(res.body.message)).toBe(true);
      expect(res.body.message.join(' ')).toContain("noto'g'ri");
    });
  });

  describe('POST /auth/login', () => {
    it('tizimga kiritadi', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: TEST_EMAIL, password: TEST_PASSWORD })
        .expect(200);

      accessToken = res.body.data.access_token;
      refreshToken = res.body.data.refresh_token;
      expect(accessToken).toBeTruthy();
    });

    it("noto'g'ri parolda 401 qaytaradi", async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: TEST_EMAIL, password: 'ButunlayBoshqa1' })
        .expect(401);

      expect(res.body.message).toContain("noto'g'ri");
    });

    it("mavjud bo'lmagan email uchun ham AYNAN shu xabarni qaytaradi", async () => {
      // Foydalanuvchi bor-yo'qligini tashqaridan bilib bo'lmasligi kerak
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'umuman-yoq@binokor.uz', password: 'ButunlayBoshqa1' })
        .expect(401);

      expect(res.body.message).toContain("noto'g'ri");
    });
  });

  describe('Himoyalangan endpointlar', () => {
    it('tokensiz 401 va o‘zbekcha xabar qaytaradi', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
      expect(res.body.message).toContain('Avtorizatsiya');
    });

    it("yaroqsiz token bilan 401 qaytaradi", async () => {
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer yaroqsiz.token.qiymati')
        .expect(401);
    });

    it('token bilan joriy foydalanuvchini qaytaradi', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.data.email).toBe(TEST_EMAIL);
      expect(res.body.data).not.toHaveProperty('password_hash');
    });
  });

  describe('POST /auth/refresh', () => {
    it('yangi tokenlar beradi', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refresh_token: refreshToken })
        .expect(200);

      expect(res.body.data).toHaveProperty('access_token');
    });

    it("yaroqsiz refresh token uchun 401 qaytaradi", async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refresh_token: 'yaroqsiz' })
        .expect(401);
    });
  });

  // SEC-01 qabul auditi — "muhim" band: ADMIN xodimni bloklaganda (is_active:
  // false) uning OLDINDAN olingan refresh token'i ham ishdan chiqishi SHART,
  // aks holda bloklash samarasiz bo'ladi (foydalanuvchi eski refresh token
  // bilan yangi access token olib tizimda qolib ketadi).
  describe('Hisob bloklanganda eski refresh token ishlamasligi', () => {
    let admin: RoleSession;

    beforeAll(async () => {
      admin = await createRoleSession(app, dataSource, UserRole.ADMIN, `block-${Date.now()}`);
    });

    afterAll(async () => {
      await deleteRoleSessions(dataSource, { [UserRole.ADMIN]: admin } as Record<UserRole, RoleSession>);
    });

    it('ADMIN hisobni bloklagandan keyin eski refresh token 401 qaytaradi', async () => {
      // Oldin olingan `refreshToken` hali ham amal qiladi (hisob hali faol edi).
      const beforeBlock = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refresh_token: refreshToken })
        .expect(200);
      expect(beforeBlock.body.data).toHaveProperty('access_token');

      await request(app.getHttpServer())
        .patch(`/api/v1/users/${(await dataSource.getRepository(User).findOneOrFail({ where: { email: TEST_EMAIL } })).id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ is_active: false })
        .expect(200);

      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refresh_token: refreshToken })
        .expect(401);
      expect(res.body.message).toContain('topilmadi');

      // Keyingi testlar (export, rolli ruxsat) uchun hisobni qayta faollashtiramiz.
      const blocked = await dataSource.getRepository(User).findOneOrFail({ where: { email: TEST_EMAIL } });
      await request(app.getHttpServer())
        .patch(`/api/v1/users/${blocked.id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ is_active: true })
        .expect(200);
    });
  });

  describe('GET /auth/me/export (O\'RQ-547)', () => {
    it("o'z ma'lumotlarini qaytaradi, password_hash hech qachon", async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me/export')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.data).toMatchObject({
        email: TEST_EMAIL,
        role: 'SOTUVCHI',
      });
      expect(res.body.data).toHaveProperty('full_name');
      expect(res.body.data).toHaveProperty('created_at');
      expect(res.body.data).not.toHaveProperty('password_hash');
      expect(JSON.stringify(res.body)).not.toContain('$2b$');
    });

    it('tokensiz 401 qaytaradi', async () => {
      await request(app.getHttpServer()).get('/api/v1/auth/me/export').expect(401);
    });
  });

  describe('Rolli ruxsat', () => {
    it("SOTUVCHI foydalanuvchilar ro'yxatiga kira olmaydi", async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/users')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);

      expect(res.body.message).toContain('huquqingiz');
    });
  });

  describe('Xato javob formati', () => {
    it('brief 6-bo‘limidagi shaklga mos keladi', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);

      expect(res.body).toMatchObject({
        statusCode: 401,
        error: expect.any(String),
        path: '/api/v1/auth/me',
      });
      expect(res.body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });

  describe("SA-05 — do'konsiz, FAOL foydalanuvchi login qilsa", () => {
    const email = `e2e-sa05-${Date.now()}@binokor.uz`;
    let userId: number | undefined;

    afterAll(async () => {
      if (userId !== undefined) await dataSource.getRepository(User).delete(userId).catch(() => undefined);
    });

    it("is_active=true, parol to'g'ri, user_stores NOLTA qator -> token YO'Q, aniq `blocked:true` xabar", async () => {
      const usersRepo = dataSource.getRepository(User);
      const saved = await usersRepo.save(usersRepo.create({
        full_name: "SA-05 do'konsiz xodim",
        email,
        password_hash: await bcrypt.hash(ROLE_TEST_PASSWORD, 10),
        role: UserRole.SOTUVCHI,
        is_active: true,
      }));
      userId = saved.id;

      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: ROLE_TEST_PASSWORD })
        .expect(200);

      expect(res.body.data).toMatchObject({ blocked: true });
      expect(res.body.data).not.toHaveProperty('access_token');
      expect(res.body.data.message).toContain("hali hech qanday do'kon biriktirilmagan");
    });

    it("endi bitta do'konga biriktirilgandan keyin — muvaffaqiyatli login (oddiy AuthResult)", async () => {
      const mainStoreId = await resolveMainStoreId(dataSource);
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(UserStore).save(
          dataSource.getRepository(UserStore).create({ user_id: userId!, store_id: mainStoreId }),
        ),
      );

      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: ROLE_TEST_PASSWORD })
        .expect(200);

      expect(res.body.data).toHaveProperty('access_token');
      expect(res.body.data).not.toHaveProperty('blocked');

      await runWithTenantContext({ storeId: null, bypass: true }, () =>
        dataSource.getRepository(UserStore).delete({ user_id: userId! }),
      );
    });
  });

  describe("SA-06 — ko'p-do'konli foydalanuvchi uchun login/do'kon tanlash", () => {
    const email = `e2e-sa06-${Date.now()}@binokor.uz`;
    let userId: number;
    let storeA: number;
    let storeB: number;

    beforeAll(async () => {
      storeA = await createStore(dataSource, `SA-06 A ${Date.now()}`);
      storeB = await createStore(dataSource, `SA-06 B ${Date.now()}`);

      // ADMIN — keyingi testlarda `POST /categories` orqali "qaysi do'kon
      // kontekstida ishlayapman" tasdiqlanadi (`categories.controller.ts`
      // POST uchun `@Roles(ADMIN, MENEJER)`; SOTUVCHI 403 olardi — bu
      // testning rolga aloqasi yo'q, faqat storeId pin tasdiqlanadi).
      const usersRepo = dataSource.getRepository(User);
      const saved = await usersRepo.save(usersRepo.create({
        full_name: "SA-06 ko'p-do'konli xodim",
        email,
        password_hash: await bcrypt.hash(ROLE_TEST_PASSWORD, 10),
        role: UserRole.ADMIN,
        is_active: true,
      }));
      userId = saved.id;

      await runWithTenantContext({ storeId: storeA, bypass: false }, () =>
        dataSource.getRepository(UserStore).save(
          dataSource.getRepository(UserStore).create({ user_id: userId, store_id: storeA }),
        ),
      );
      await runWithTenantContext({ storeId: storeB, bypass: false }, () =>
        dataSource.getRepository(UserStore).save(
          dataSource.getRepository(UserStore).create({ user_id: userId, store_id: storeB }),
        ),
      );
    }, 30_000);

    afterAll(async () => {
      await runWithTenantContext({ storeId: null, bypass: true }, () =>
        dataSource.getRepository(UserStore).delete({ user_id: userId }),
      );
      await dataSource.getRepository(User).delete(userId);
      await dataSource.getRepository(Store).delete(storeA);
      await dataSource.getRepository(Store).delete(storeB);
    });

    async function login() {
      return request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: ROLE_TEST_PASSWORD })
        .expect(200);
    }

    it("login -> token YO'Q, `pending_store_selection:true`, 2 ta do'kon, qisqa muddatli preauth_token", async () => {
      const res = await login();
      expect(res.body.data).toMatchObject({ pending_store_selection: true });
      expect(res.body.data.stores).toHaveLength(2);
      const numericSort = (a: number, b: number) => a - b;
      expect(res.body.data.stores.map((s: { id: number }) => s.id).sort(numericSort)).toEqual([storeA, storeB].sort(numericSort));
      expect(res.body.data).toHaveProperty('preauth_token');
      expect(res.body.data).not.toHaveProperty('access_token');
    });

    it("POST /auth/select-store — foydalanuvchiga biriktirilmagan store_id -> 403", async () => {
      const res = await login();
      const foreignStoreId = await createStore(dataSource, `SA-06 begona ${Date.now()}`);
      await request(app.getHttpServer())
        .post('/api/v1/auth/select-store')
        .send({ preauth_token: res.body.data.preauth_token, store_id: foreignStoreId })
        .expect(403);
      await dataSource.getRepository(Store).delete(foreignStoreId);
    });

    it('POST /auth/select-store — yaroqsiz/soxta preauth_token -> 401', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/select-store')
        .send({ preauth_token: 'bu-yaroqsiz-token', store_id: storeA })
        .expect(401);
    });

    it("POST /auth/select-store — to'g'ri store_id -> YAKUNIY token, KEYINGI so'rovlar AYNAN shu do'kon kontekstida ishlaydi", async () => {
      const res = await login();
      const selected = await request(app.getHttpServer())
        .post('/api/v1/auth/select-store')
        .send({ preauth_token: res.body.data.preauth_token, store_id: storeA })
        .expect(200);
      expect(selected.body.data).toHaveProperty('access_token');

      const category = await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set('Authorization', `Bearer ${selected.body.data.access_token}`)
        .send({ name: `SA-06 kategoriya ${Date.now()}` })
        .expect(201);

      // `storeA` TANLANGANI uchun yangi kategoriya AYNAN shu do'konga tushishi
      // SHART (JwtStrategy.validate() ichida payload.storeId hurmat qilingani
      // — eng ilk biriktirilgan do'konga "sirpanib" ketmaganining isboti).
      const row = await runWithTenantContext({ storeId: storeA, bypass: false }, () =>
        dataSource.query('SELECT store_id FROM categories WHERE id = $1', [category.body.data.id]),
      );
      expect(row).toHaveLength(1);
      expect(Number(row[0].store_id)).toBe(storeA);

      await runWithTenantContext({ storeId: storeA, bypass: false }, () =>
        dataSource.query('DELETE FROM categories WHERE id = $1', [category.body.data.id]),
      );
    });

    it("AUD-04 — select-store muvaffaqiyatli bo'lganda STORE_SELECTED audit yozuvi (tanlangan store_id bilan)", async () => {
      const res = await login();
      await request(app.getHttpServer())
        .post('/api/v1/auth/select-store')
        .send({ preauth_token: res.body.data.preauth_token, store_id: storeB })
        .expect(200);

      const row = await dataSource.getRepository(AuditLog).findOne({
        where: { entity: 'auth', action: 'STORE_SELECTED', user_id: userId },
        order: { id: 'DESC' },
      });
      expect(row).not.toBeNull();
      expect(row!.store_id).toBe(storeB);
      expect(row!.method).toBe('POST');
      expect(row!.status_code).toBe(200);
    });

    it("1-do'konli foydalanuvchi uchun oddiy login — LOGIN_SUCCESS o'zgarishsiz qoladi (AUD-04 chekka holati)", async () => {
      // SOTUVCHI (createRoleSession) — BITTA do'konga biriktirilgan, select-store
      // UMUMAN chaqirilmaydi, shuning uchun STORE_SELECTED yozuvi YARATILMAYDI.
      const session = await createRoleSession(app, dataSource, UserRole.SOTUVCHI, `aud04-${Date.now()}`);
      const row = await dataSource.getRepository(AuditLog).findOne({
        where: { entity: 'auth', action: 'LOGIN_SUCCESS', user_id: session.id },
        order: { id: 'DESC' },
      });
      expect(row).not.toBeNull();
      await deleteRoleSessions(dataSource, { [UserRole.SOTUVCHI]: session } as Record<UserRole, RoleSession>);
    });

    it("select-store'dan keyin REFRESH ham tanlangan do'konni saqlab qoladi (regressiya himoyasi)", async () => {
      const res = await login();
      const selected = await request(app.getHttpServer())
        .post('/api/v1/auth/select-store')
        .send({ preauth_token: res.body.data.preauth_token, store_id: storeB })
        .expect(200);

      const refreshed = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refresh_token: selected.body.data.refresh_token })
        .expect(200);

      const category = await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set('Authorization', `Bearer ${refreshed.body.data.access_token}`)
        .send({ name: `SA-06 refresh kategoriya ${Date.now()}` })
        .expect(201);

      const row = await runWithTenantContext({ storeId: storeB, bypass: false }, () =>
        dataSource.query('SELECT store_id FROM categories WHERE id = $1', [category.body.data.id]),
      );
      expect(Number(row[0].store_id)).toBe(storeB);

      await runWithTenantContext({ storeId: storeB, bypass: false }, () =>
        dataSource.query('DELETE FROM categories WHERE id = $1', [category.body.data.id]),
      );
    });

    it("1 do'konli foydalanuvchi uchun login OLDINGIDEK ishlaydi (REGRESSIYA yo'q)", async () => {
      const session = await createRoleSession(app, dataSource, UserRole.SOTUVCHI, `sa06-regress-${Date.now()}`);
      expect(session.token).toBeTruthy();
      await deleteRoleSessions(dataSource, { [UserRole.SOTUVCHI]: session } as Record<UserRole, RoleSession>);
    });
  });
});
