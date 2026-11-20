/**
 * MT-03 (ACCEPTANCE-2.md) — ikki-do'konli izolyatsiya test matritsasi uchun
 * umumiy fixture. Ikki MUSTAQIL do'kon (A, B), har birida ADMIN va bir
 * nechta mahsulot/mijoz/ta'minotchi/ombor yaratadi — barchasi HAQIQIY API
 * chaqiruvlari orqali (ADMIN tokeni bilan), faqat `units` (global, A.1)
 * va `stores`/`user_stores` to'g'ridan-to'g'ri DataSource orqali
 * (bularga mos POST endpoint yo'q yoki M:N ko'prik, `fixtures.ts`dagi
 * `createUnit` bilan bir xil "haqiqiy baza yozuvi" mantig'i).
 *
 * `stores.id`/`users.id` HECH QACHON qattiq kodlanmaydi (MT-08) — har doim
 * shu funksiyalar qaytargan qiymatlardan foydalaniladi.
 */
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { Store, User, UserRole, UserStore } from '../../src/database/entities/index.js';
import { runWithTenantContext } from '../../src/common/tenancy/tenant-context.js';

export const TEST_PASSWORD = 'Parol123!';

export interface StoreSession {
  id: number;
  email: string;
  role: UserRole;
  token: string;
}

/** Yangi, mustaqil do'kon yaratadi (SA-01 hali yo'q — MT bosqichida to'g'ridan-to'g'ri SQL/repozitoriy orqali, ACCEPTANCE-2.md 2-qadam). */
export async function createStore(dataSource: DataSource, name: string): Promise<number> {
  const store = await dataSource.getRepository(Store).save(
    dataSource.getRepository(Store).create({ name }),
  );
  return store.id;
}

/** Berilgan do'konga biriktirilgan, berilgan rolidagi foydalanuvchi yaratadi va HAQIQIY tokenini qaytaradi. */
export async function createSessionForStore(
  app: INestApplication,
  dataSource: DataSource,
  storeId: number,
  role: UserRole,
  uniqueSuffix: string,
): Promise<StoreSession> {
  const email = `e2e-mt-${storeId}-${role.toLowerCase()}-${uniqueSuffix}@binokor.uz`;
  const usersRepo = dataSource.getRepository(User);
  const user = await usersRepo.save(usersRepo.create({
    full_name: `MT E2E ${role} (store ${storeId})`,
    email,
    password_hash: await bcrypt.hash(TEST_PASSWORD, 10),
    role,
    is_active: true,
  }));

  // MT-06 — to'g'ridan-to'g'ri `dataSource` orqali (HTTP'siz) yozuv, shuning
  // uchun RLS konteksti ANIQ, maqsadli do'kon bilan o'rnatiladi (`roles.ts`da
  // BIR XIL naqsh).
  await runWithTenantContext({ storeId, bypass: false }, () =>
    dataSource.getRepository(UserStore).save(
      dataSource.getRepository(UserStore).create({ user_id: user.id, store_id: storeId }),
    ),
  );

  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password: TEST_PASSWORD })
    .expect(200);

  return { id: user.id, email, role, token: res.body.data.access_token as string };
}

async function post(app: INestApplication, token: string, path: string, body: object): Promise<Record<string, unknown>> {
  const res = await request(app.getHttpServer())
    .post(`/api/v1${path}`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);
  if (res.status >= 400) {
    throw new Error(`POST ${path} -> ${res.status}: ${JSON.stringify(res.body)}`);
  }
  return res.body.data as Record<string, unknown>;
}

export interface StoreFixtureIds {
  storeId: number;
  admin: StoreSession;
  categoryId: number;
  warehouseId: number;
  supplierId: number;
  customerId: number;
  productId: number;
  unitId: number;
}

/**
 * Bitta do'kon uchun to'liq fixture to'plami: ADMIN sessiyasi + kategoriya +
 * ombor + ta'minotchi + mijoz + mahsulot. `unitId` — GLOBAL (A.1dagi yagona
 * global jadval), ikki do'kon orasida BAHAM KO'RILADI (chaqiruvchi birinchi
 * do'kon uchun yaratgan `unitId`ni ikkinchisiga ham uzatishi mumkin).
 */
export async function buildStoreFixture(
  app: INestApplication,
  dataSource: DataSource,
  storeName: string,
  unitId: number,
  uniqueSuffix: string,
): Promise<StoreFixtureIds> {
  const storeId = await createStore(dataSource, storeName);
  const admin = await createSessionForStore(app, dataSource, storeId, UserRole.ADMIN, uniqueSuffix);

  const category = await post(app, admin.token, '/categories', { name: `MT kategoriya ${storeName}` });
  const warehouse = await post(app, admin.token, '/warehouses', { name: `MT ombor ${storeName}` });
  const supplier = await post(app, admin.token, '/suppliers', {
    name: `MT ta'minotchi ${storeName}`,
    phone: '+998901112233',
    email: `mt-supplier-${uniqueSuffix}-${storeId}@binokor.uz`,
  });
  const customer = await post(app, admin.token, '/customers', {
    full_name: `MT mijoz ${storeName}`,
    phone: '+998907776655',
  });
  const product = await post(app, admin.token, '/products', {
    sku: `MT-${storeId}-${uniqueSuffix}`,
    name: `MT mahsulot ${storeName}`,
    category_id: category.id,
    unit_id: unitId,
    supplier_id: supplier.id,
    purchase_price: 1000,
    sale_price: 2000,
    min_stock: 1,
  });

  return {
    storeId,
    admin,
    categoryId: category.id as number,
    warehouseId: warehouse.id as number,
    supplierId: supplier.id as number,
    customerId: customer.id as number,
    productId: product.id as number,
    unitId,
  };
}
