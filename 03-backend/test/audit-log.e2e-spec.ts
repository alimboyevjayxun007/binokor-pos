/**
 * SYS-02 — audit jurnali uchidan-uchiga testi.
 *
 * Tekshiradi: (1) o'zgartiruvchi so'rov (bu yerda — login) yozuv yaratadi,
 * (2) `GET /audit-logs` ADMIN bo'lmagan rolga 403 qaytaradi, (3) ADMIN uchun
 * 200 va sahifalash/filtr ishlaydi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  AuditLog, Category, Product, Store, Unit, User, UserRole, UserStore,
} from '../src/database/entities/index.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';
import { createSuperadminSession, deleteSuperadminSession, type RoleSession } from './helpers/roles.js';
import { createSessionForStore, createStore } from './fixtures/two-store.fixture.js';

const TEST_EMAIL = `e2e-audit-${Date.now()}@binokor.uz`;
const TEST_PASSWORD = 'Parol123!';
// `binokor_test` seed qilinmagan (faqat sxema) — shuning uchun admin@binokor.uz
// kabi seed foydalanuvchilarga tayanib bo'lmaydi, test o'ziga ADMIN yaratadi.
const TEST_ADMIN_EMAIL = `e2e-audit-admin-${Date.now()}@binokor.uz`;

describe('Audit jurnali (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sotuvchiToken: string;
  let adminToken: string;
  let mainStoreId: number;

  beforeAll(async () => {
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
    const adminUser = await users.save(
      users.create({
        full_name: 'Audit E2E Admin',
        email: TEST_ADMIN_EMAIL,
        password_hash: await bcrypt.hash(TEST_PASSWORD, 10),
        role: UserRole.ADMIN,
        is_active: true,
      }),
    );

    // MT-01/A.6 — to'g'ridan-to'g'ri repozitoriy orqali yaratilgan foydalanuvchi
    // avtomatik `user_stores` olmaydi (`UsersService.create()`/`AuthService.register()`
    // ORQALI EMAS) — qo'lda biriktiriladi, aks holda keyingi har qanday
    // himoyalangan so'rov `JwtStrategy.validate()`da 401 oladi.
    const mainStore = await dataSource.getRepository(Store).findOneBy({ name: "Asosiy do'kon" });
    if (!mainStore) throw new Error("\"Asosiy do'kon\" topilmadi — 26-stores-and-tenancy.sql qo'llanganmi?");
    mainStoreId = mainStore.id;
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(UserStore).save(
        dataSource.getRepository(UserStore).create({ user_id: adminUser.id, store_id: mainStoreId }),
      ),
    );

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: TEST_ADMIN_EMAIL, password: TEST_PASSWORD })
      .expect(200);
    adminToken = adminLogin.body.data.access_token;
  }, 60_000);

  afterAll(async () => {
    await dataSource.getRepository(User).delete({ email: TEST_EMAIL });
    await dataSource.getRepository(User).delete({ email: TEST_ADMIN_EMAIL });
    await app.close();
  });

  it('POST /auth/register (SOTUVCHI yaratiladi) — keyingi testlar uchun token olinadi', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ full_name: 'Audit Test Foydalanuvchi', email: TEST_EMAIL, password: TEST_PASSWORD })
      .expect(201);
    sotuvchiToken = res.body.data.access_token;
  });

  it("o'zgartiruvchi so'rov (register) uchun audit yozuvi yaratiladi", async () => {
    const row = await dataSource.getRepository(AuditLog).findOne({
      where: { entity: 'auth', action: 'REGISTER' },
      order: { id: 'DESC' },
    });
    expect(row).not.toBeNull();
    expect(row!.method).toBe('POST');
    expect(row!.status_code).toBe(201);
    expect(row!.path).toBe('/api/v1/auth/register');
    // Parol summary ga TUSHMASLIGI shart
    expect(row!.summary ?? '').not.toContain(TEST_PASSWORD);
    expect(row!.summary ?? '').not.toContain('password');
  });

  it('muvaffaqiyatsiz login uchun LOGIN_FAILED yozuvi yaratiladi', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: TEST_EMAIL, password: 'ButunlayXatoParol1' })
      .expect(401);

    const row = await dataSource.getRepository(AuditLog).findOne({
      where: { entity: 'auth', action: 'LOGIN_FAILED' },
      order: { id: 'DESC' },
    });
    expect(row).not.toBeNull();
    expect(row!.status_code).toBe(401);
  });

  it('SOTUVCHI (ADMIN emas) uchun GET /audit-logs 403 qaytaradi', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${sotuvchiToken}`)
      .expect(403);
    expect(res.body.message).toContain('huquqingiz');
  });

  it('tokensiz GET /audit-logs 401 qaytaradi', async () => {
    await request(app.getHttpServer()).get('/api/v1/audit-logs').expect(401);
  });

  it('ADMIN uchun GET /audit-logs sahifalangan ro\'yxat qaytaradi', async () => {
    // AUD-01 — `GET /audit-logs` ADMIN uchun MAJBURIY ravishda o'z do'koniga
    // filtrlanadi (`store_id = :storeId`). `register`/`login(-failed)` kabi
    // autentifikatsiyasiz hodisalar atayin `store_id = null` bilan yoziladi
    // (`audit.interceptor.ts` izohi — "platforma darajasidagi yozuv"), shuning
    // uchun ular bu filtrdan o'tolmaydi. Haqiqiy, toza (tarixsiz) bazada
    // yuqoridagi REGISTER/LOGIN_FAILED yozuvlari shu sabab ko'rinmaydi — shu
    // bilan bog'liq holda bu test ADMINning O'ZI autentifikatsiyalangan holda
    // bajargan `entity: 'auth'` amalga (profilni tahrirlash) tayanadi, aks holda
    // faqat eskirgan/tarixiy (binokor_test'da to'plangan) qatorlarga tayanib,
    // haqiqiy toza bazada (clean-install sinovi) yolg'ondan muvaffaqiyatsiz
    // bo'lardi.
    await request(app.getHttpServer())
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ full_name: 'Audit E2E Admin (tahrirlangan)' })
      .expect(200);

    const res = await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .query({ limit: 5, entity: 'auth' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.meta).toHaveProperty('total');
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data.length).toBeLessThanOrEqual(5);
    for (const row of res.body.data) {
      expect(row.entity).toBe('auth');
    }
  });

  it('filtrlanmagan GET /audit-logs da parol/token maydonlari hech qayerda ko\'rinmaydi', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .query({ limit: 50 })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain(TEST_PASSWORD);
    expect(raw).not.toContain('"password"');
    expect(raw).not.toContain('"access_token"');
    expect(raw).not.toContain('"refresh_token"');
  });

  it("narx o'zgarishi (PATCH /products/:id) uchun to'g'ri audit yozuvi yaratiladi (ACCEPTANCE.md SYS-02)", async () => {
    // `binokor_test` seed qilinmagan — mahsulot uchun kerakli minimal FK
    // (kategoriya, o'lchov birligi) to'g'ridan-to'g'ri repozitoriy orqali yaratiladi.
    // MT-06 — `categories`/`products` RLS ostida, shuning uchun ANIQ
    // `mainStoreId` kontekstida (bypass EMAS).
    const categories = dataSource.getRepository(Category);
    const units = dataSource.getRepository(Unit);
    const products = dataSource.getRepository(Product);

    const category = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      categories.save(
        categories.create({ store_id: mainStoreId, name: `Audit-test kategoriya ${Date.now()}`, slug: `audit-test-kat-${Date.now()}` }),
      ),
    );
    const unit = await units.save(units.create({ name: `Audit-test birlik ${Date.now()}`, short_name: 'dona' }));
    const product = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      products.save(
        products.create({
          store_id: mainStoreId,
          sku: `AUDIT-TEST-${Date.now()}`,
          name: 'Audit test mahsuloti',
          category_id: category.id,
          unit_id: unit.id,
          base_unit_id: unit.id,
          purchase_price: 10_000,
          sale_price: 15_000,
        }),
      ),
    );

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/products/${product.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ sale_price: 18_500 });
    expect(res.status).toBe(200);
    // `numericTransformer` qiymatni ba'zan satr sifatida qaytarishi mumkin — shu sababli `Number()`.
    expect(Number(res.body.data.sale_price)).toBe(18_500);

    const row = await dataSource.getRepository(AuditLog).findOne({
      where: { entity: 'products', entity_id: String(product.id), action: 'UPDATE' },
      order: { id: 'DESC' },
    });
    expect(row).not.toBeNull();
    expect(row!.method).toBe('PATCH');
    expect(row!.status_code).toBe(200);
    expect(row!.user_id).toBe(await adminUserId());
    expect(row!.summary ?? '').toContain('18500');

    // ACCEPTANCE.md SYS-02 — "narx X dan Y ga o'zgartirildi": faqat o'zgargan
    // maydon (`sale_price`), eski (15000) va yangi (18500) qiymat bilan.
    expect(row!.old_value).not.toBeNull();
    expect(row!.new_value).not.toBeNull();
    expect(Number(row!.old_value!.sale_price)).toBe(15_000);
    expect(Number(row!.new_value!.sale_price)).toBe(18_500);
    // Faqat o'zgargan maydon — o'zgarmagan `name` kabi maydonlar yo'q.
    expect(row!.old_value).not.toHaveProperty('name');
    expect(row!.new_value).not.toHaveProperty('name');

    // Tozalash — keyingi test(lar)ga ta'sir qilmasligi uchun.
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await products.delete({ id: product.id });
      await categories.delete({ id: category.id });
    });
    await units.delete({ id: unit.id });
  });

  it("yangi mahsulot POST qilinganda old_value null, new_value to'ldirilgan (ACCEPTANCE.md SYS-02)", async () => {
    const categories = dataSource.getRepository(Category);
    const units = dataSource.getRepository(Unit);
    const products = dataSource.getRepository(Product);

    const category = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      categories.save(
        categories.create({ store_id: mainStoreId, name: `Audit-create kategoriya ${Date.now()}`, slug: `audit-create-kat-${Date.now()}` }),
      ),
    );
    const unit = await units.save(units.create({ name: `Audit-create birlik ${Date.now()}`, short_name: 'dona' }));

    const sku = `AUDIT-CREATE-${Date.now()}`;
    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku, name: 'Audit create mahsuloti', category_id: category.id, unit_id: unit.id,
        purchase_price: 5_000, sale_price: 8_000, min_stock: 10,
      });
    expect(res.status).toBe(201);
    const createdId = res.body.data.id as number;

    const row = await dataSource.getRepository(AuditLog).findOne({
      where: { entity: 'products', entity_id: String(createdId), action: 'CREATE' },
      order: { id: 'DESC' },
    });
    expect(row).not.toBeNull();
    expect(row!.old_value).toBeNull();
    expect(row!.new_value).not.toBeNull();
    expect(row!.new_value!.sku).toBe(sku);
    expect(Number(row!.new_value!.sale_price)).toBe(8_000);

    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await products.delete({ id: createdId });
      await categories.delete({ id: category.id });
    });
    await units.delete({ id: unit.id });
  });

  it("DELETE /products/:id da old_value to'ldirilgan, new_value null (ACCEPTANCE.md SYS-02)", async () => {
    const categories = dataSource.getRepository(Category);
    const units = dataSource.getRepository(Unit);
    const products = dataSource.getRepository(Product);

    const category = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      categories.save(
        categories.create({ store_id: mainStoreId, name: `Audit-delete kategoriya ${Date.now()}`, slug: `audit-delete-kat-${Date.now()}` }),
      ),
    );
    const unit = await units.save(units.create({ name: `Audit-delete birlik ${Date.now()}`, short_name: 'dona' }));
    const product = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      products.save(
        products.create({
          store_id: mainStoreId,
          sku: `AUDIT-DELETE-${Date.now()}`,
          name: 'Audit delete mahsuloti',
          category_id: category.id,
          unit_id: unit.id,
          base_unit_id: unit.id,
          purchase_price: 1_000,
          sale_price: 2_000,
        }),
      ),
    );

    const res = await request(app.getHttpServer())
      .delete(`/api/v1/products/${product.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);

    const row = await dataSource.getRepository(AuditLog).findOne({
      where: { entity: 'products', entity_id: String(product.id), action: 'DELETE' },
      order: { id: 'DESC' },
    });
    expect(row).not.toBeNull();
    expect(row!.old_value).not.toBeNull();
    expect(row!.old_value!.sku).toBe(product.sku);
    expect(row!.new_value).toBeNull();

    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () => categories.delete({ id: category.id }));
    await units.delete({ id: unit.id });
  });

  it("validatsiyadan o'tmagan (400) PATCH /products/:id uchun new_value null yoziladi — xato 'muvaffaqiyatli o'zgarish' sifatida ko'rinmasin (nachalnik ko'rigi, A++)", async () => {
    const categories = dataSource.getRepository(Category);
    const units = dataSource.getRepository(Unit);
    const products = dataSource.getRepository(Product);

    const category = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      categories.save(
        categories.create({ store_id: mainStoreId, name: `Audit-400 kategoriya ${Date.now()}`, slug: `audit-400-kat-${Date.now()}` }),
      ),
    );
    const unit = await units.save(units.create({ name: `Audit-400 birlik ${Date.now()}`, short_name: 'dona' }));
    const product = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      products.save(
        products.create({
          store_id: mainStoreId,
          sku: `AUDIT-400-${Date.now()}`,
          name: 'Audit 400 mahsuloti',
          category_id: category.id,
          unit_id: unit.id,
          base_unit_id: unit.id,
          purchase_price: 1_000,
          sale_price: 2_000,
        }),
      ),
    );

    // `sale_price: -1` — DTO'dagi `@Min(0)` qoidasini buzadi, 400 kutiladi.
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/products/${product.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ sale_price: -1 });
    expect(res.status).toBe(400);

    const row = await dataSource.getRepository(AuditLog).findOne({
      where: { entity: 'products', entity_id: String(product.id) },
      order: { id: 'DESC' },
    });
    expect(row).not.toBeNull();
    expect(row!.status_code).toBe(400);
    // Amal haqiqatan bajarilmadi — `new_value` HECH QACHON to'ldirilmasligi
    // kerak, aks holda audit jurnali "muvaffaqiyatli o'zgarish" deb yolg'on
    // ko'rsatadi (bazadagi qiymat haqiqatan o'zgarmagan).
    expect(row!.new_value).toBeNull();

    const unchanged = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      products.findOne({ where: { id: product.id } }),
    );
    expect(Number(unchanged!.sale_price)).toBe(2_000);

    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await products.delete({ id: product.id });
      await categories.delete({ id: category.id });
    });
    await units.delete({ id: unit.id });
  });

  it("parol o'zgartirishda old_value/new_value/summary da HECH QANDAY parol qiymati bo'lmaydi (ACCEPTANCE.md SYS-02)", async () => {
    const newPassword = 'YangiParol456!';
    const res = await request(app.getHttpServer())
      .patch('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${sotuvchiToken}`)
      .send({ current_password: TEST_PASSWORD, new_password: newPassword });
    expect(res.status).toBe(200);

    const row = await dataSource.getRepository(AuditLog).findOne({
      where: { entity: 'auth', action: 'CHANGE_PASSWORD' },
      order: { id: 'DESC' },
    });
    expect(row).not.toBeNull();
    const raw = JSON.stringify(row);
    expect(raw).not.toContain(TEST_PASSWORD);
    expect(raw).not.toContain(newPassword);
    expect(raw).not.toContain('"current_password"');
    expect(raw).not.toContain('"new_password"');
    expect(row!.old_value).toBeNull();
    expect(row!.new_value).toBeNull();

    // Keyingi testlar eski parolga tayanmasin — parolni qaytarib qo'yamiz.
    await request(app.getHttpServer())
      .patch('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${sotuvchiToken}`)
      .send({ current_password: newPassword, new_password: TEST_PASSWORD });
  });

  it("hech narsa o'zgarmagan PATCH da old_value/new_value null bo'ladi (ACCEPTANCE.md SYS-02)", async () => {
    const categories = dataSource.getRepository(Category);
    const units = dataSource.getRepository(Unit);
    const products = dataSource.getRepository(Product);

    const category = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      categories.save(
        categories.create({ store_id: mainStoreId, name: `Audit-noop kategoriya ${Date.now()}`, slug: `audit-noop-kat-${Date.now()}` }),
      ),
    );
    const unit = await units.save(units.create({ name: `Audit-noop birlik ${Date.now()}`, short_name: 'dona' }));
    const product = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      products.save(
        products.create({
          store_id: mainStoreId,
          sku: `AUDIT-NOOP-${Date.now()}`,
          name: 'Audit noop mahsuloti',
          category_id: category.id,
          unit_id: unit.id,
          base_unit_id: unit.id,
          purchase_price: 3_000,
          sale_price: 7_000,
        }),
      ),
    );

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/products/${product.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ sale_price: 7_000 }); // xuddi shu qiymat — o'zgarish yo'q
    expect(res.status).toBe(200);

    const row = await dataSource.getRepository(AuditLog).findOne({
      where: { entity: 'products', entity_id: String(product.id), action: 'UPDATE' },
      order: { id: 'DESC' },
    });
    expect(row).not.toBeNull();
    expect(row!.old_value).toBeNull();
    expect(row!.new_value).toBeNull();

    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await products.delete({ id: product.id });
      await categories.delete({ id: category.id });
    });
    await units.delete({ id: unit.id });
  });

  /** Audit yozuvidagi `user_id` ADMIN tokenidan (haqiqiy amal qiluvchidan) kelganini tasdiqlaydi. */
  async function adminUserId(): Promise<number> {
    const admin = await dataSource.getRepository(User).findOne({ where: { email: TEST_ADMIN_EMAIL } });
    return admin!.id;
  }

  describe('AUD-02 — SUPERADMIN: barcha do\'konlar auditi, bitta ro\'yxatda', () => {
    const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let superadmin: RoleSession;
    let storeAId: number;
    let storeBId: number;
    let adminA: { token: string };
    let adminB: { token: string };

    beforeAll(async () => {
      superadmin = await createSuperadminSession(app, dataSource, SUFFIX);
      storeAId = await createStore(dataSource, `AUD-02-A-${SUFFIX}`);
      storeBId = await createStore(dataSource, `AUD-02-B-${SUFFIX}`);
      adminA = await createSessionForStore(app, dataSource, storeAId, UserRole.ADMIN, `${SUFFIX}-a`);
      adminB = await createSessionForStore(app, dataSource, storeBId, UserRole.ADMIN, `${SUFFIX}-b`);

      // Har bir do'konda ANIQ bitta aniqlab bo'ladigan amal (profilni
      // tahrirlash — `entity: 'auth'`, registrsiz yo'l, mavjud testdagi
      // "toza bazada ishonchli belgi" naqshi bilan BIR XIL).
      await request(app.getHttpServer())
        .patch('/api/v1/auth/me')
        .set('Authorization', `Bearer ${adminA.token}`)
        .send({ full_name: `AUD-02 A admin ${SUFFIX}` })
        .expect(200);
      await request(app.getHttpServer())
        .patch('/api/v1/auth/me')
        .set('Authorization', `Bearer ${adminB.token}`)
        .send({ full_name: `AUD-02 B admin ${SUFFIX}` })
        .expect(200);
    }, 60_000);

    afterAll(async () => {
      await deleteSuperadminSession(dataSource, superadmin);
      await dataSource.getRepository(Store).delete([storeAId, storeBId]).catch(() => undefined);
    });

    it("SUPERADMIN filtrsiz -> IKKI do'konning HAM yozuvlari bitta ro'yxatda bor", async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/audit-logs')
        .query({ limit: 200, entity: 'auth', action: 'UPDATE_PROFILE' })
        .set('Authorization', `Bearer ${superadmin.token}`)
        .expect(200);
      const storeIds = (res.body.data as { store_id: number | null }[]).map((r) => r.store_id);
      expect(storeIds).toContain(storeAId);
      expect(storeIds).toContain(storeBId);
    });

    it('SUPERADMIN + ?storeId=A -> faqat A-do\'konining yozuvlari', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/audit-logs')
        .query({ limit: 200, entity: 'auth', action: 'UPDATE_PROFILE', storeId: storeAId })
        .set('Authorization', `Bearer ${superadmin.token}`)
        .expect(200);
      const storeIds = (res.body.data as { store_id: number | null }[]).map((r) => r.store_id);
      expect(storeIds.every((id) => id === storeAId)).toBe(true);
      expect(storeIds.length).toBeGreaterThan(0);
    });

    it("javobda store_name ko'rsatiladi (SUPERADMIN uchun)", async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/audit-logs')
        .query({ limit: 200, entity: 'auth', action: 'UPDATE_PROFILE', storeId: storeAId })
        .set('Authorization', `Bearer ${superadmin.token}`)
        .expect(200);
      const row = (res.body.data as { store: { id: number; name: string } | null }[])[0];
      expect(row.store).toMatchObject({ id: storeAId });
      expect(typeof row.store!.name).toBe('string');
    });

    it("ADMIN (A) token bilan ?storeId=B yuborish — AUD-01 bo'yicha BARIBIR e'tiborsiz qoldiriladi (MT-02)", async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/audit-logs')
        .query({ limit: 200, storeId: storeBId })
        .set('Authorization', `Bearer ${adminA.token}`)
        .expect(200);
      const storeIds = (res.body.data as { store_id: number | null }[]).map((r) => r.store_id);
      expect(storeIds.every((id) => id === storeAId)).toBe(true);
    });
  });
});
