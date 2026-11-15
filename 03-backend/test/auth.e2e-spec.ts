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
import { AppModule } from '../src/app.module.js';
import { User, UserRole } from '../src/database/entities/index.js';
import { createRoleSession, deleteRoleSessions, type RoleSession } from './helpers/roles.js';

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
});
