/**
 * SEC-01 (ACCEPTANCE.md, B-bo'lim) — `NODE_ENV=production` holatida ochiq
 * `POST /auth/register` orqali yaratilgan hisob DARHOL faol bo'lmasligi va
 * token qaytarmasligi kerak (ADMIN tasdiqlashini kutadi).
 *
 * Alohida faylda — `production-config.e2e-spec.ts` namunasidagi kabi, bitta
 * faylda butun umri davomida `NODE_ENV=production` bilan ishlaydigan YAGONA
 * `AppModule` nusxasi quriladi (vitest har bir `*.e2e-spec.ts` faylni alohida
 * worker'da ishga tushiradi, shuning uchun process-ichidagi `.env`/Joi
 * keshlanishi boshqa fayllarga ta'sir qilmaydi).
 */
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { User, UserRole } from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';

const SUFFIX = `${Date.now()}`;
const TEST_EMAIL = `e2e-auth-prod-${SUFFIX}@binokor.uz`;
const TEST_PASSWORD = 'Parol123!';

describe('SEC-01 — production rejimida ochiq ro\'yxatdan o\'tish (e2e)', () => {
  let app: INestApplication;
  let config: ConfigService;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalJwtRefreshSecret = process.env.JWT_REFRESH_SECRET;
  const originalAutoActivate = process.env.AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE;

  beforeAll(async () => {
    // Joi (`config/validation.ts`) production uchun kuchli, standart bo'lmagan
    // sirlarni talab qiladi — `production-config.e2e-spec.ts` bilan bir xil.
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'r'.repeat(40);
    process.env.JWT_REFRESH_SECRET = 's'.repeat(40);
    delete process.env.AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE;

    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();

    config = app.get(ConfigService);
    dataSource = app.get(DataSource);

    sessions = await createAllRoleSessions(app, dataSource, `prod-${SUFFIX}`);
  }, 60_000);

  afterAll(async () => {
    await dataSource.getRepository(User).delete({ email: TEST_EMAIL });
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
    process.env.NODE_ENV = originalNodeEnv;
    process.env.JWT_SECRET = originalJwtSecret;
    process.env.JWT_REFRESH_SECRET = originalJwtRefreshSecret;
    if (originalAutoActivate === undefined) delete process.env.AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE;
    else process.env.AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE = originalAutoActivate;
  });

  it("config.auth.publicRegisterAutoActivate production'da sukut bo'yicha false", () => {
    expect(config.get<boolean>('auth.publicRegisterAutoActivate')).toBe(false);
  });

  it('POST /auth/register — hisob is_active=false bilan yaratiladi, token QAYTARILMAYDI', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ full_name: 'Prod E2E Foydalanuvchi', email: TEST_EMAIL, password: TEST_PASSWORD })
      .expect(201);

    expect(res.body.data).not.toHaveProperty('access_token');
    expect(res.body.data).not.toHaveProperty('refresh_token');
    expect(res.body.data.pending).toBe(true);
    expect(res.body.data.message).toContain('tasdiqlashini kuting');
    expect(res.body.data.user.email).toBe(TEST_EMAIL);

    const saved = await dataSource.getRepository(User).findOne({ where: { email: TEST_EMAIL } });
    expect(saved?.is_active).toBe(false);
  });

  it('faollashtirilmagan hisob bilan login 401 qaytaradi', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: TEST_EMAIL, password: TEST_PASSWORD })
      .expect(401);

    expect(res.body.message).toContain('bloklangan');
  });

  it('ADMIN PATCH /users/:id {is_active:true} orqali faollashtirgandan keyin login muvaffaqiyatli', async () => {
    const pending = await dataSource.getRepository(User).findOneOrFail({ where: { email: TEST_EMAIL } });

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${pending.id}`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ is_active: true })
      .expect(200);

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: TEST_EMAIL, password: TEST_PASSWORD })
      .expect(200);

    expect(res.body.data).toHaveProperty('access_token');
  });

  it("takroriy email hamon 409 qoladi (pending hisobda ham)", async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ full_name: 'Yana Bir', email: TEST_EMAIL, password: TEST_PASSWORD })
      .expect(409);

    expect(res.body.error).toBe('Conflict');
  });

  describe("GET /auth/me/export — har bir rol uchun", () => {
    for (const role of [UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI]) {
      it(`${role}: 200 va password_hash yo'q`, async () => {
        const res = await request(app.getHttpServer())
          .get('/api/v1/auth/me/export')
          .set('Authorization', `Bearer ${sessions[role].token}`)
          .expect(200);

        expect(res.body.data).toMatchObject({ email: sessions[role].email, role });
        expect(res.body.data).not.toHaveProperty('password_hash');
        expect(JSON.stringify(res.body)).not.toContain('$2b$');
      });
    }
  });
});
