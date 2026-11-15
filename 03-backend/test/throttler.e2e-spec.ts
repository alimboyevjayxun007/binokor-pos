/**
 * SYS-01 — rate limiting (`@nestjs/throttler`) uchidan-uchiga testi.
 *
 * `/auth/login` uchun qattiqroq limit (`AUTH_THROTTLE_LIMIT`/`AUTH_THROTTLE_TTL`)
 * shu test ichida JUDA past qiymatga o'rnatiladi (3 so'rov/60s) — shunda
 * limitdan oshgan so'rov 429 qaytarishini DETERMINISTIK tekshirish mumkin,
 * boshqa e2e fayllarga (`auth.e2e-spec.ts`, `audit-log.e2e-spec.ts`) esa
 * ta'sir qilmaydi: bu qiymatlar faqat shu test FAYLI uchun process.env da
 * o'rnatiladi, vitest esa har bir `*.e2e-spec.ts` faylini alohida worker
 * ichida ishga tushiradi (process.env mutatsiyasi boshqa faylga sizmaydi).
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { AuditLog } from '../src/database/entities/index.js';

describe('Rate limiting (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    // `AuthController`dagi `@Throttle` qiymatlari funksiya sifatida berilgan
    // (`auth.controller.ts`), ya'ni har bir so'rovda shu `process.env` dan
    // o'qiladi — shuning uchun qiymatni app yaratishdan OLDIN o'rnatish kifoya.
    process.env.AUTH_THROTTLE_LIMIT = '3';
    process.env.AUTH_THROTTLE_TTL = '60';

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);
  }, 60_000);

  afterAll(async () => {
    await app.close();
    delete process.env.AUTH_THROTTLE_LIMIT;
    delete process.env.AUTH_THROTTLE_TTL;
  });

  it("limit (3 so'rov/60s) dan oshgach /auth/login 429 va o'zbekcha xabar qaytaradi", async () => {
    const payload = { email: 'rate-limit-test@binokor.uz', password: 'ButunlayXato1' };

    // Birinchi 3 ta so'rov — limit ichida, 401 (parol xato) bo'lishi kerak, 429 EMAS
    for (let i = 0; i < 3; i += 1) {
      const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send(payload);
      expect(res.status).toBe(401);
    }

    // 4-so'rov — limitdan oshdi, 429 kutiladi
    const blocked = await request(app.getHttpServer()).post('/api/v1/auth/login').send(payload);
    expect(blocked.status).toBe(429);
    expect(blocked.body.statusCode).toBe(429);
    expect(blocked.body.message).toContain("so'rov");
    expect(blocked.body.path).toBe('/api/v1/auth/login');
    expect(blocked.body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("limitdan oshgan so'rov ham brief 6-bo'limidagi xato shaklida qaytadi", async () => {
    const payload = { email: 'rate-limit-test-2@binokor.uz', password: 'ButunlayXato1' };
    for (let i = 0; i < 3; i += 1) {
      await request(app.getHttpServer()).post('/api/v1/auth/login').send(payload);
    }
    const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send(payload);
    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({ statusCode: 429, error: 'Too Many Requests' });
  });

  it("limitdan oshish SYS-02 audit jurnaliga RATE_LIMITED sifatida yoziladi (ACCEPTANCE.md SYS-01)", async () => {
    const payload = { email: 'rate-limit-test-3@binokor.uz', password: 'ButunlayXato1' };
    for (let i = 0; i < 3; i += 1) {
      await request(app.getHttpServer()).post('/api/v1/auth/login').send(payload);
    }
    await request(app.getHttpServer()).post('/api/v1/auth/login').send(payload).expect(429);

    const row = await dataSource.getRepository(AuditLog).findOne({
      where: { action: 'RATE_LIMITED', path: '/api/v1/auth/login' },
      order: { id: 'DESC' },
    });
    expect(row).not.toBeNull();
    expect(row!.status_code).toBe(429);
    expect(row!.method).toBe('POST');
  });
});
