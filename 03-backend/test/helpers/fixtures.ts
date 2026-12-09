/**
 * B-bo'lim e2e testlari uchun real fixture'lar — ADMIN tokeni orqali
 * haqiqiy API chaqiruvlari bilan yaratiladi ("real rejim", BRIEF.md 6-band:
 * qattiq kodlangan soxta ma'lumot yo'q). `units` uchun POST endpoint yo'q
 * (`units.controller.ts` faqat `GET`), shuning uchun u DataSource orqali
 * to'g'ridan-to'g'ri yaratiladi — bu ham haqiqiy baza yozuvi, soxtalashtirish
 * emas.
 */
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { Store, Unit, Warehouse } from '../../src/database/entities/index.js';
import { runWithTenantContext } from '../../src/common/tenancy/tenant-context.js';

/** MT-01/MT-08 — "Asosiy do'kon"ning ID'si QATTIQ KODLANMAYDI, nom orqali qidiriladi. */
export async function resolveMainStoreId(dataSource: DataSource): Promise<number> {
  const store = await dataSource.getRepository(Store).findOneBy({ name: "Asosiy do'kon" });
  if (!store) throw new Error("\"Asosiy do'kon\" topilmadi — 26-stores-and-tenancy.sql binokor_test'ga qo'llanganmi?");
  return store.id;
}

async function post(app: INestApplication, token: string, path: string, body: object) {
  const res = await request(app.getHttpServer())
    .post(`/api/v1${path}`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);
  if (res.status >= 400) {
    throw new Error(`POST ${path} -> ${res.status}: ${JSON.stringify(res.body)}`);
  }
  return res.body.data;
}

/**
 * `POST /orders` — oddiy wrapper.
 *
 * ESLATMA (DAT-03 tuzatilgandan keyin, 2026-11-11): ilgari bu yerda
 * `createOrderWithRetry` bo'lib, bo'sh jadvalga/yangi yilga birinchi sotuv
 * raqamini olishda `pessimistic_write` qulf hech narsani qamab turmasligi
 * sababli paralel test fayllari orasida vaqti-vaqti bilan `409` (unique
 * `order_number`) kelib, qayta urinish bilan chetlab o'tilardi. DAT-03
 * `order_number_counters` jadvali + atomik UPSERT bilan tuzatilgandan keyin
 * bu poyga holati umuman yo'q — retry endi kerak emas, shuning uchun olib
 * tashlandi (asl sabab tuzatilgan, workaround yashiringan emas).
 */
export async function createOrder(
  app: INestApplication,
  token: string,
  body: object,
): Promise<{ id: number } & Record<string, unknown>> {
  return post(app, token, '/orders', body);
}

export async function createUnit(dataSource: DataSource, suffix: string): Promise<number> {
  const unitsRepo = dataSource.getRepository(Unit);
  const unit = await unitsRepo.save(unitsRepo.create({ name: `Dona-${suffix}`, short_name: `d${suffix}`.slice(0, 12) }));
  return unit.id;
}

export async function createCategory(app: INestApplication, adminToken: string, suffix: string): Promise<number> {
  const data = await post(app, adminToken, '/categories', { name: `E2E kategoriya ${suffix}` });
  return data.id;
}

/**
 * `WarehousesService.create()` yangi ombor uchun BARCHA mavjud mahsulotlarga
 * 0-qoldiqli qator ochadi (brief 4.7) — bu paralel ishlayotgan boshqa test
 * fayllari bilan poyga holatiga olib kelishi mumkin (ular aynan shu paytda
 * o'z mahsulotini o'chirsa, FK xatosi chiqadi). Test fixture sifatida bu
 * yon ta'sir keraksiz, shuning uchun ombor to'g'ridan-to'g'ri DataSource
 * orqali yaratiladi — baribir haqiqiy baza yozuvi, soxtalashtirish emas.
 */
export async function createWarehouse(dataSource: DataSource, suffix: string): Promise<number> {
  const warehouseRepo = dataSource.getRepository(Warehouse);
  const storeId = await resolveMainStoreId(dataSource);
  // MT-06 — to'g'ridan-to'g'ri `dataSource` orqali (HTTP'siz) yozuv, RLS
  // konteksti ANIQ, maqsadli do'kon bilan o'rnatiladi (`roles.ts`/
  // `two-store.fixture.ts` bilan BIR XIL naqsh).
  const warehouse = await runWithTenantContext({ storeId, bypass: false }, () =>
    warehouseRepo.save(warehouseRepo.create({ store_id: storeId, name: `E2E ombor ${suffix}` })),
  );
  return warehouse.id;
}

/**
 * ADR-12 — an OMBORCHI sees and moves only the warehouses he manages
 * (`warehouses.manager_id`). Tests that act as a keeper call this first;
 * `null` clears the manager.
 */
export async function setWarehouseManager(
  dataSource: DataSource,
  warehouseId: number,
  userId: number | null,
): Promise<void> {
  const storeId = await resolveMainStoreId(dataSource);
  await runWithTenantContext({ storeId, bypass: false }, () =>
    dataSource.getRepository(Warehouse).update(warehouseId, { manager_id: userId }),
  );
}

export async function createSupplier(app: INestApplication, adminToken: string, suffix: string): Promise<number> {
  const data = await post(app, adminToken, '/suppliers', {
    name: `E2E ta'minotchi ${suffix}`,
    phone: '+998901112233',
    email: `supplier-${suffix}@binokor.uz`,
    address: 'Maxfiy manzil',
    inn: '123456789',
  });
  return data.id;
}

export interface TestProduct {
  id: number;
  sku: string;
  purchase_price: number;
  sale_price: number;
}

export async function createProduct(
  app: INestApplication,
  adminToken: string,
  opts: { suffix: string; categoryId: number; unitId: number; supplierId?: number; purchasePrice: number; salePrice: number },
): Promise<TestProduct> {
  const data = await post(app, adminToken, '/products', {
    sku: `E2E-${opts.suffix}`,
    name: `E2E mahsulot ${opts.suffix}`,
    category_id: opts.categoryId,
    unit_id: opts.unitId,
    supplier_id: opts.supplierId,
    purchase_price: opts.purchasePrice,
    sale_price: opts.salePrice,
    min_stock: 5,
  });
  return { id: data.id, sku: data.sku, purchase_price: opts.purchasePrice, sale_price: opts.salePrice };
}

export async function addStock(
  app: INestApplication,
  adminToken: string,
  opts: { productId: number; warehouseId: number; quantity: number },
): Promise<void> {
  await post(app, adminToken, '/stock-movements', {
    product_id: opts.productId,
    warehouse_id: opts.warehouseId,
    type: 'KIRIM',
    quantity: opts.quantity,
    reference_type: 'MANUAL',
  });
}

export async function createCustomer(
  app: INestApplication,
  adminToken: string,
  suffix: string,
  extra: Record<string, unknown> = {},
): Promise<number> {
  const data = await post(app, adminToken, '/customers', {
    full_name: `E2E mijoz ${suffix}`,
    phone: '+998907776655',
    email: `customer-${suffix}@binokor.uz`,
    address: 'Maxfiy mijoz manzili',
    ...extra,
  });
  return data.id;
}
