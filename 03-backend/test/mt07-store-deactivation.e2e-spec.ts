/**
 * MT-07 (ACCEPTANCE-2.md) — do'kon bloklanishi (`is_active=false`):
 * jismoniy o'chirish o'rniga soft-disable, bog'liq ma'lumotga TEGILMAYDI,
 * lekin do'konning BARCHA xodimlari login qila olmay qoladi
 * (`JwtStrategy.validate()` + A.4/SA-05 bilan bir xil uslubdagi aniq xabar).
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Store, User, UserRole, UserStore } from '../src/database/entities/index.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `mt07-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = 'Parol123!';

describe("MT-07 — do'kon bloklanishi (is_active=false) e2e", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let storeId: number;
  let userId: number;
  const email = `mt07-${SUFFIX}@binokor.uz`;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    const store = await dataSource.getRepository(Store).save(
      dataSource.getRepository(Store).create({ name: `MT07 do'kon ${SUFFIX}` }),
    );
    storeId = store.id;

    const user = await dataSource.getRepository(User).save(
      dataSource.getRepository(User).create({
        full_name: `MT07 xodim ${SUFFIX}`,
        email,
        password_hash: await bcrypt.hash(PASSWORD, 10),
        role: UserRole.ADMIN,
        is_active: true,
      }),
    );
    userId = user.id;
    // MT-06 — `user_stores` RLS ostida, ANIQ ushbu yangi do'kon kontekstida.
    await runWithTenantContext({ storeId, bypass: false }, () =>
      dataSource.getRepository(UserStore).save(
        dataSource.getRepository(UserStore).create({ user_id: userId, store_id: storeId }),
      ),
    );
  }, 60_000);

  afterAll(async () => {
    await runWithTenantContext({ storeId, bypass: false }, () =>
      dataSource.getRepository(UserStore).delete({ store_id: storeId }),
    );
    await dataSource.getRepository(User).delete(userId);
    await dataSource.getRepository(Store).delete(storeId);
    await app.close();
  });

  it("do'kon faol bo'lganda login muvaffaqiyatli va himoyalangan endpointga kirish ishlaydi", async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const token = res.body.data.access_token as string;
    await request(app.getHttpServer())
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it("PATCH orqali do'kon is_active=false qilinganidan keyin — login OLADI, lekin himoyalangan endpointga kirish 401 (\"faoliyati to'xtatilgan\")", async () => {
    await dataSource.getRepository(Store).update(storeId, { is_active: false });

    // Login o'zi (parol tekshiruvi) hali ham muvaffaqiyatli — tokenni
    // AuthService.login() bevosita bermaydi (storeId tekshiruvi JwtStrategy
    // ichida, HAR so'rovda) demak token olinadi, lekin keyingi HAR qanday
    // himoyalangan so'rov darhol 401 bilan rad etiladi.
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const token = res.body.data.access_token as string;

    const protectedRes = await request(app.getHttpServer())
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
    expect(JSON.stringify(protectedRes.body)).toContain("to'xtatilgan");
  });

  it("do'kon qayta is_active=true qilinsa — xodim yana ishlay oladi (regress emas)", async () => {
    await dataSource.getRepository(Store).update(storeId, { is_active: true });
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const token = res.body.data.access_token as string;
    await request(app.getHttpServer())
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });
});
