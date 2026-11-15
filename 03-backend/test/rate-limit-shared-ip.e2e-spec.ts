/**
 * SYS-01 — soha mutaxassisi auditi (A++ 3-band): bitta Wi-Fi/IP ortida bir
 * necha kassir ishlaydigan real do'kon stsenariysi.
 *
 * `throttler.e2e-spec.ts` o'zining 3 so'rov/60s sun'iy past limitini sinaydi
 * (shu FAYL ichida `process.env.AUTH_THROTTLE_LIMIT` ni o'rnatadi). BU faylda
 * esa HAQIQIY standart qiymat (`AUTH_THROTTLE_LIMIT` — o'rnatilmagan, demak
 * koddagi standart `30`) ishlatiladi — "bitta IP dan bir necha xodim
 * ketma-ket kirsa, hech biri 429 bilan bloklanmasligi" tasdiqlanadi.
 *
 * Supertest barcha so'rovlarni bitta (loopback) "IP" dan yuboradi — bu aynan
 * "bitta Wi-Fi ortidagi bir necha kassir" holatini simulyatsiya qiladi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { User, UserRole } from '../src/database/entities/index.js';

const PASSWORD = 'Parol123!';
const EMPLOYEES = [0, 1, 2, 3].map((i) => `e2e-shared-ip-${i}-${Date.now()}@binokor.uz`);

describe("Rate limiting — bitta IP ortida bir necha kassir (e2e)", () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    // Diqqat: bu faylda AUTH_THROTTLE_LIMIT/TTL ATAYLAB o'rnatilMAYDI — maqsad
    // aynan koddagi HAQIQIY standart qiymatni (30/60s) sinash.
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
    const users = dataSource.getRepository(User);
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    for (const email of EMPLOYEES) {
      await users.save(
        users.create({
          full_name: `E2E Kassir ${email}`,
          email,
          password_hash: passwordHash,
          role: UserRole.SOTUVCHI,
          is_active: true,
        }),
      );
    }
  }, 60_000);

  afterAll(async () => {
    const users = dataSource.getRepository(User);
    for (const email of EMPLOYEES) await users.delete({ email });
    await app.close();
  });

  it("bitta IP dan 4 xil xodim ketma-ket muvaffaqiyatli login qilsa — hech biri 429 bilan bloklanmaydi", async () => {
    for (const email of EMPLOYEES) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: PASSWORD });
      expect(res.status).toBe(200);
    }
  });

  it("bir-ikki marta parol xato bo'lsa ham (keyin to'g'ri parol bilan), 429 kelmaydi — faqat 401/200", async () => {
    const [first, second] = EMPLOYEES;

    const wrong1 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: first, password: 'ButunlayXatoParol1' });
    expect(wrong1.status).toBe(401);

    const wrong2 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: second, password: 'ButunlayXatoParol2' });
    expect(wrong2.status).toBe(401);

    const ok1 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: first, password: PASSWORD });
    expect(ok1.status).toBe(200);

    const ok2 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: second, password: PASSWORD });
    expect(ok2.status).toBe(200);
  });
});
