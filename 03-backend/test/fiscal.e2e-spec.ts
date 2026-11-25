/**
 * POS-04/POS-05 (ACCEPTANCE.md, E-bo'lim) — sotuvda QQS muhrlanishi va
 * fiskal (onlayn-NKM) holat-mashinasi, haqiqiy `POST /orders` orqali
 * end-to-end tekshiriladi (D3 `orders.controller.ts`/`orders.module.ts`ni
 * band qilmaslik uchun, ALOHIDA fayl — `test/orders.e2e-spec.ts`ga
 * tegilmagan).
 *
 * BRIEF.md 6-qoida: `FISCAL_OPERATOR_API_KEY`/`FISCAL_OPERATOR_BASE_URL`
 * `.env`da BO'SH — shuning uchun bu testlar DOIM `NullFiscalAdapter`
 * orqali ishlaydi, tashqi tarmoqqa HECH QACHON so'rov yuborilmaydi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  AuditLog, Category, Customer, FiscalReceipt, Order, OrderItem, Payment, Product, StockMovement,
  UserRole,
} from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import {
  addStock, createCategory, createCustomer, createOrder, createUnit, createWarehouse,
  resolveMainStoreId,
} from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `fiscal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

async function createProductRaw(
  app: INestApplication,
  adminToken: string,
  body: Record<string, unknown>,
): Promise<{ id: number }> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/products')
    .set('Authorization', `Bearer ${adminToken}`)
    .send(body)
    .expect(201);
  return res.body.data;
}

describe('POS-04/POS-05 — QQS snapshot va fiskal holat-mashinasi (e2e, kalitsiz = NullFiscalAdapter)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let customerId: number;
  let mainStoreId: number;

  const productIds: number[] = [];
  const orderIds: number[] = [];
  // DE-FIX band 2 — ULGURJI mijoz uchun yaratilgan qo'shimcha testlik mijoz(lar).
  const extraCustomerIds: number[] = [];

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);
    const adminToken = sessions[UserRole.ADMIN].token;
    categoryId = await createCategory(app, adminToken, SUFFIX);
    unitId = await createUnit(dataSource, SUFFIX);
    warehouseId = await createWarehouse(dataSource, SUFFIX);
    customerId = await createCustomer(app, adminToken, SUFFIX);
  });

  afterAll(async () => {
    // RESTRICT FK tartibi: fiscal_receipts -> payments -> order_items -> orders
    // -> stock_movements -> products/customers/categories (`test/orders.e2e-spec.ts`
    // dagi tozalash naqshi bilan BIR XIL). MT-06 — RLS ostidagi jadvallarga
    // (payments/order_items bundan mustasno — store_id ustuni yo'q) ANIQ
    // `mainStoreId` kontekstida.
    if (orderIds.length > 0) {
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(FiscalReceipt).delete({ order_id: In(orderIds) }),
      );
      await dataSource.getRepository(Payment).delete({ order_id: In(orderIds) });
      await dataSource.getRepository(OrderItem).delete({ order_id: In(orderIds) });
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Order).delete(orderIds),
      );
    }
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      if (productIds.length > 0) {
        await dataSource.getRepository(StockMovement).delete({ product_id: In(productIds) });
        await dataSource.getRepository(Product).delete(productIds);
      }
      await dataSource.getRepository(Customer).delete(customerId);
      if (extraCustomerIds.length > 0) await dataSource.getRepository(Customer).delete(extraCustomerIds);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  /** Fiskal fon-vazifa fire-and-forget (tranzaksiyadan tashqarida) — natija yozilguncha kutish. */
  async function waitForFiscalStatus(orderId: number, timeoutMs = 2000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const count = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(FiscalReceipt).count({ where: { order_id: orderId } }),
      );
      if (count > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  /**
   * NUQSON (2026-11-25) — bu test VAQTI-VAQTI bilan yiqilardi ("1 yiqildi",
   * keyingi progonda toza). Sabab: `waitForFiscalStatus()` FAQAT
   * `fiscal_receipts` qatorini kutadi, audit yozuvi esa fon-vazifada
   * UNDAN KEYIN, alohida yoziladi — ya'ni chek tayyor bo'lganda audit
   * hali commit qilinmagan bo'lishi mumkin. Natijada `find()` 0 qator
   * qaytarib, tasdiq yiqilardi.
   *
   * Yechim — kutishni AYNAN tekshiriladigan narsaga (audit qatoriga)
   * qaratish, `waitForFiscalStatus` bilan bir xil naqshda. Testni
   * `retry`/`skip` bilan yashirish EMAS: kutish shartining o'zi noto'g'ri
   * joyga qaratilgan edi.
   */
  async function waitForAuditRow(orderId: number, action: string, timeoutMs = 2000) {
    const deadline = Date.now() + timeoutMs;
    let rows: AuditLog[] = [];
    while (Date.now() < deadline) {
      rows = await dataSource.getRepository(AuditLog).find({
        where: { entity: 'orders', entity_id: String(orderId), action },
      });
      if (rows.length > 0) return rows;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return rows;
  }

  it("QQS 'ichidan' (standart, price_includes_vat=true): total_price o'zgarmaydi, vat_amount/vat_percent MUHRLANADI", async () => {
    const product = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-VATIN-${SUFFIX}`,
      name: `E2E QQS ichidan ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 40_000,
      sale_price: 112_000,
      min_stock: 0,
      vat_percent: 12,
      price_includes_vat: true,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 10 });

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 2, unit_price: 112_000 }],
    });
    orderIds.push(order.id as number);

    const items = order.items as { vat_percent: number; vat_amount: number; total_price: number }[];
    expect(items[0]!.vat_percent).toBe(12);
    // 2 * 112 000 = 224 000 (QQS bilan); QQSsiz qism 224000/1.12 = 200000; vat = 24000
    expect(items[0]!.total_price).toBe(224_000);
    expect(items[0]!.vat_amount).toBe(24_000);
    expect(order.vat_total).toBe(24_000);
    expect(order.total_amount).toBe(224_000);
  });

  it("QQS 'ustidan' (price_includes_vat=false): QQS narxga QO'SHILADI, total_amount oshadi", async () => {
    const product = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-VATOUT-${SUFFIX}`,
      name: `E2E QQS ustidan ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 40_000,
      sale_price: 100_000,
      min_stock: 0,
      vat_percent: 12,
      price_includes_vat: false,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 10 });

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 100_000 }],
    });
    orderIds.push(order.id as number);

    const items = order.items as { vat_percent: number; vat_amount: number; total_price: number }[];
    expect(items[0]!.vat_amount).toBe(12_000);
    expect(items[0]!.total_price).toBe(112_000);
    expect(order.vat_total).toBe(12_000);
    expect(order.total_amount).toBe(112_000);
  });

  /**
   * DE-FIX band 2 (D/E-bo'lim soha mutaxassisi qabul auditi, RET-02) —
   * B2B/ulgurji mijozga QQSsiz narx mexanizmi. Mahsulot `price_includes_vat:
   * true` (chakana "ichidan" rejimi) bo'lsa HAM, mijoz `price_type=ULGURJI`
   * bo'lgani uchun QQS narxga USTIDAN qo'shiladi — mijoz TOIFASI mahsulot
   * sozlamasidan USTUN (`resolvePriceIncludesVat` qarori).
   */
  it("DE-FIX band 2 — ULGURJI mijoz uchun QQS NARX USTIDAN qo'shiladi, mahsulot price_includes_vat=true bo'lsa ham", async () => {
    const ulgurjiCustomerId = await createCustomer(app, sessions[UserRole.ADMIN].token, `${SUFFIX}-ulgurji`, {
      price_type: 'ULGURJI',
    });
    extraCustomerIds.push(ulgurjiCustomerId);

    const product = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-VATB2-${SUFFIX}`,
      name: `E2E ULGURJI QQS ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 40_000,
      sale_price: 100_000,
      min_stock: 0,
      vat_percent: 12,
      price_includes_vat: true,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 5 });

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: ulgurjiCustomerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 100_000 }],
    });
    orderIds.push(order.id as number);

    const items = order.items as { vat_amount: number; total_price: number }[];
    // "ustidan": 100_000 + 12% = 112_000 (agar "ichidan" bo'lsa total_price 100_000 bo'lardi).
    expect(items[0]!.vat_amount).toBe(12_000);
    expect(items[0]!.total_price).toBe(112_000);
    expect(order.vat_total).toBe(12_000);
    expect(order.total_amount).toBe(112_000);
  });

  it("DE-FIX band 2 — CHAKANA mijoz uchun xatti-harakat O'ZGARMAYDI (regress yo'q): bir xil mahsulot QQS ICHIDAN hisoblanadi", async () => {
    const product = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-VB2C-${SUFFIX}`,
      name: `E2E CHAKANA QQS ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 40_000,
      sale_price: 100_000,
      min_stock: 0,
      vat_percent: 12,
      price_includes_vat: true,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 5 });

    // `customerId` — standart CHAKANA (default price_type).
    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 100_000 }],
    });
    orderIds.push(order.id as number);

    const items = order.items as { vat_amount: number; total_price: number }[];
    // "ichidan": total_price O'ZGARMAYDI (100_000), vat_amount narx ICHIDAN ajratiladi.
    expect(items[0]!.total_price).toBe(100_000);
    expect(items[0]!.vat_amount).toBeCloseTo(10_714.29, 1);
    expect(order.total_amount).toBe(100_000);
  });

  it('vat_percent=0 ("ozod" tovar) — vat_amount=0, total_price narxga teng', async () => {
    const product = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-VATZERO-${SUFFIX}`,
      name: `E2E QQSsiz ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 10_000,
      sale_price: 20_000,
      min_stock: 0,
      vat_percent: 0,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 5 });

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 20_000 }],
    });
    orderIds.push(order.id as number);

    const items = order.items as { vat_amount: number; total_price: number }[];
    expect(items[0]!.vat_amount).toBe(0);
    expect(items[0]!.total_price).toBe(20_000);
    expect(order.vat_total).toBe(0);
  });

  /**
   * NACHALNIK KO'RIGI — "Yaxlitlash: 3 xil stavka va kasrli miqdor bilan
   * Sigma qator QQS va orders.vat_total bir-biriga mos keladimi (tiyin
   * darajasida)?" 3 xil `vat_percent` (12/6/0) va KASRLI miqdor (2.5)
   * bitta sotuvda birlashtiriladi — oldin bunday ko'p qatorli/aralash
   * stavkali holat HECH qayerda sinalmagan edi (barcha mavjud testlar
   * bitta qatordan iborat).
   */
  it("3 xil QQS stavkasi + kasrli miqdor bitta sotuvda — Sigma(qator vat_amount) = orders.vat_total (tiyin darajasida)", async () => {
    const p12 = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-MULTI12-${SUFFIX}`, name: `E2E 12% ${SUFFIX}`, category_id: categoryId, unit_id: unitId,
      purchase_price: 1000, sale_price: 11_235, min_stock: 0, vat_percent: 12, price_includes_vat: true,
    });
    const p6 = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-MULTI6-${SUFFIX}`, name: `E2E 6% ${SUFFIX}`, category_id: categoryId, unit_id: unitId,
      purchase_price: 1000, sale_price: 7_777, min_stock: 0, vat_percent: 6, price_includes_vat: true,
    });
    const p0 = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-MULTI0-${SUFFIX}`, name: `E2E 0% ${SUFFIX}`, category_id: categoryId, unit_id: unitId,
      purchase_price: 1000, sale_price: 5_555, min_stock: 0, vat_percent: 0,
    });
    productIds.push(p12.id, p6.id, p0.id);
    for (const p of [p12, p6, p0]) {
      await addStock(app, sessions[UserRole.ADMIN].token, { productId: p.id, warehouseId, quantity: 20 });
    }

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [
        { product_id: p12.id, quantity: 2.5, unit_price: 11_235 },
        { product_id: p6.id, quantity: 3, unit_price: 7_777 },
        { product_id: p0.id, quantity: 1, unit_price: 5_555 },
      ],
    });
    orderIds.push(order.id as number);

    const items = order.items as { vat_amount: number }[];
    const sumItemVat = Math.round(items.reduce((sum, it) => sum + it.vat_amount, 0) * 100) / 100;
    // Chegirma yo'q — qatorlar yig'indisi orders.vat_total bilan TIYIN
    // darajasida (yaxlitlash xatosiz) mos kelishi SHART.
    expect(sumItemVat).toBe(order.vat_total);
  });

  /**
   * NACHALNIK KO'RIGI — nuqson tuzatildi: "Chegirma berilganda QQS qanday
   * hisoblanadi — chegirmadan OLDIN yoki KEYIN?" ESKI kod `vat_total`ni
   * chegirmasiz (qatorlar yig'indisi) to'g'ridan-to'g'ri yozardi — mijoz
   * CHEGIRMALANGAN summani to'laganda, fiskal chekka HAQIQIY to'langan
   * summadan KO'PROQ QQS ko'rsatilardi (soliq hisobotida xato, o'zbek
   * amaliyotida chegirma QQS bazasini ham kamaytiradi). Endi `vat_total`
   * chegirma nisbatiga (`total_amount / subtotal`) teng ulushda
   * kamaytiriladi — bu test ANIQ shu tuzatishni tasdiqlaydi.
   */
  it("chegirma berilganda QQS CHEGIRMADAN KEYINGI (haqiqiy to'langan) summaga mos proratsiya qilinadi", async () => {
    const product = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-VATDISC-${SUFFIX}`,
      name: `E2E QQS+chegirma ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 40_000,
      sale_price: 112_000,
      min_stock: 0,
      vat_percent: 12,
      price_includes_vat: true,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 10 });

    // subtotal = 2 * 112 000 = 224 000 (QQSsiz: 24 000). 10% chegirma = 22 400.
    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 2, unit_price: 112_000 }],
      discount: 22_400,
    });
    orderIds.push(order.id as number);

    expect(order.subtotal).toBe(224_000);
    expect(order.discount).toBe(22_400);
    expect(order.total_amount).toBe(201_600); // 224000 - 22400, mijoz HAQIQATDA shuni to'laydi
    // Chegirmasiz QQS 24 000 edi; nisbat 201600/224000 = 0.9 -> 24000*0.9 = 21 600.
    // Bu — 201 600 to'langan summaning ICHIDAGI haqiqiy QQS ulushi (224000/1.12=200000
    // QQSsiz asos edi; chegirma shu asosni ham 10%ga kamaytirgani uchun QQS ham 10%ga kamayadi).
    expect(order.vat_total).toBe(21_600);
    // Qator darajasidagi snapshot (DAT-02 naqshi) ATAYLAB o'zgarmaydi — bu
    // qatorning NOMINAL (chegirmasiz) QQS'i, chek esa order.vat_total'ni ko'rsatadi.
    const items = order.items as { vat_amount: number }[];
    expect(items[0]!.vat_amount).toBe(24_000);
  });

  it("chegirma YO'Q bo'lganda vat_total eski (proratsiyasiz) natija bilan BIR XIL (regress yo'q)", async () => {
    const product = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-VATNODISC-${SUFFIX}`,
      name: `E2E QQS chegirmasiz ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 40_000,
      sale_price: 112_000,
      min_stock: 0,
      vat_percent: 12,
      price_includes_vat: true,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 10 });

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 2, unit_price: 112_000 }],
    });
    orderIds.push(order.id as number);

    expect(order.discount).toBe(0);
    expect(order.vat_total).toBe(24_000);
  });

  it("sotuv keyingi sotuvlar ustidan: mahsulot QQS stavkasi KEYIN o'zgarsa, eski sotuvning snapshoti o'ZGARMAYDI (DAT-02 bilan bir xil naqsh)", async () => {
    const product = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-VATSNAP-${SUFFIX}`,
      name: `E2E QQS snapshot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 10_000,
      sale_price: 112_000,
      min_stock: 0,
      vat_percent: 12,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 5 });

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 112_000 }],
    });
    orderIds.push(order.id as number);
    const originalVat = (order.items as { vat_amount: number }[])[0]!.vat_amount;

    // QQS stavkasi 20%ga oshiriladi (qonun o'zgardi, deylik).
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${product.id}`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ vat_percent: 20 })
      .expect(200);

    const refreshed = await request(app.getHttpServer())
      .get(`/api/v1/orders/${order.id}`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .expect(200);
    const refreshedItems = refreshed.body.data.items as { vat_amount: number; vat_percent: number }[];
    expect(refreshedItems[0]!.vat_percent).toBe(12);
    expect(refreshedItems[0]!.vat_amount).toBe(originalVat);
  });

  it("kalitsiz (NullFiscalAdapter): yangi sotuv darhol SOZLANMAGAN bilan 201 qaytaradi, keyin fiskal holat SOZLANMAGAN'da qoladi (hech qachon soxta MUVAFFAQIYATLI emas)", async () => {
    const product = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-FISC1-${SUFFIX}`,
      name: `E2E fiskal ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 10_000,
      sale_price: 50_000,
      min_stock: 0,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 5 });

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 50_000 }],
    });
    orderIds.push(order.id as number);

    // `POST /orders` javobida DARHOL SOZLANMAGAN — fon-vazifa hali ishlamagan bo'lishi mumkin,
    // lekin NullAdapterda ham SOZLANMAGAN bo'lishi SHART.
    expect(order.fiscal_status).toBe('SOZLANMAGAN');

    await waitForFiscalStatus(order.id as number);

    const statusRes = await request(app.getHttpServer())
      .get(`/api/v1/fiscal/orders/${order.id}`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .expect(200);
    expect(statusRes.body.data.fiscal_status).toBe('SOZLANMAGAN');
    expect(statusRes.body.data.receipts).toHaveLength(1);
    expect(statusRes.body.data.receipts[0].status).toBe('SOZLANMAGAN');
    expect(statusRes.body.data.receipts[0].status).not.toBe('MUVAFFAQIYATLI');

    // Audit jurnaliga tushgani (SYS-02) — ichki (HTTP'siz) chaqiruv ham yoziladi.
    const auditRows = await waitForAuditRow(order.id as number, 'FISCAL_NULL_ADAPTER');
    expect(auditRows.length).toBeGreaterThanOrEqual(1);
  });

  it("OMBORCHI fiskal holatni ko'ra olmaydi va qayta urinolmaydi (403)", async () => {
    const product = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-FISC2-${SUFFIX}`,
      name: `E2E fiskal rol ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 10_000,
      sale_price: 50_000,
      min_stock: 0,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 5 });

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 50_000 }],
    });
    orderIds.push(order.id as number);
    await waitForFiscalStatus(order.id as number);

    await request(app.getHttpServer())
      .get(`/api/v1/fiscal/orders/${order.id}`)
      .set('Authorization', `Bearer ${sessions[UserRole.OMBORCHI].token}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/fiscal/orders/${order.id}/retry`)
      .set('Authorization', `Bearer ${sessions[UserRole.OMBORCHI].token}`)
      .expect(403);
  });

  it("qo'lda qayta urinish (POST /fiscal/orders/:id/retry) — kalitsiz holatda ham aniq SOZLANMAGAN qaytaradi (soxta muvaffaqiyat emas) va audit yozuvi qo'shiladi", async () => {
    const product = await createProductRaw(app, sessions[UserRole.ADMIN].token, {
      sku: `E2E-FISC3-${SUFFIX}`,
      name: `E2E fiskal retry ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 10_000,
      sale_price: 50_000,
      min_stock: 0,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 5 });

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 50_000 }],
    });
    orderIds.push(order.id as number);
    await waitForFiscalStatus(order.id as number);

    const retryRes = await request(app.getHttpServer())
      .post(`/api/v1/fiscal/orders/${order.id}/retry`)
      .set('Authorization', `Bearer ${sessions[UserRole.MENEJER].token}`)
      .expect(200);
    expect(retryRes.body.data.fiscal_status).toBe('SOZLANMAGAN');

    const auditRows = await dataSource.getRepository(AuditLog).find({
      where: { entity: 'orders', entity_id: String(order.id), action: 'FISCAL_NULL_ADAPTER' },
    });
    // Birinchi (avtomatik) + ikkinchi (qo'lda retry) — kamida 2 ta yozuv.
    expect(auditRows.length).toBeGreaterThanOrEqual(2);
  });

  it('GET /fiscal/orders/:id mavjud bo\'lmagan sotuv uchun 404', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/fiscal/orders/999999999')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .expect(404);
  });
});

describe('POS-05 — FISCAL_ENFORCEMENT=BLOCK rejimi (alohida ilova nusxasi)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let customerId: number;
  let productId: number;
  let mainStoreId: number;

  const SUFFIX_BLOCK = `fiscalblock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const originalEnforcement = process.env.FISCAL_ENFORCEMENT;

  beforeAll(async () => {
    // BRIEF.md 6-qoida: kalit BO'SH qoladi (haqiqiy operatorga hech qachon
    // so'rov yubormaymiz) — faqat BLOCK rejimini sinaymiz.
    process.env.FISCAL_ENFORCEMENT = 'BLOCK';

    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX_BLOCK);
    const adminToken = sessions[UserRole.ADMIN].token;
    categoryId = await createCategory(app, adminToken, SUFFIX_BLOCK);
    unitId = await createUnit(dataSource, SUFFIX_BLOCK);
    warehouseId = await createWarehouse(dataSource, SUFFIX_BLOCK);
    customerId = await createCustomer(app, adminToken, SUFFIX_BLOCK);
    const product = await createProductRaw(app, adminToken, {
      sku: `E2E-BLOCK-${SUFFIX_BLOCK}`,
      name: `E2E BLOCK ${SUFFIX_BLOCK}`,
      category_id: categoryId,
      unit_id: unitId,
      purchase_price: 10_000,
      sale_price: 50_000,
      min_stock: 0,
    });
    productId = product.id;
    await addStock(app, adminToken, { productId, warehouseId, quantity: 5 });
  });

  afterAll(async () => {
    process.env.FISCAL_ENFORCEMENT = originalEnforcement;
    // BLOCK rejimi `POST /orders`ni OLDINDAN to'xtatadi — sotuv yozilmagan,
    // faqat `addStock` (KIRIM) qoldirgan `stock_movements` tozalanadi.
    // MT-06 — ANIQ `mainStoreId` kontekstida.
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Customer).delete(customerId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  it("kalitsiz + BLOCK: POST /orders 503 bilan rad etiladi, HECH NARSA yozilmaydi", async () => {
    const beforeCount = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(Order).count(),
    );

    const res = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .send({
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: productId, quantity: 1, unit_price: 50_000 }],
      })
      .expect(503);
    expect(JSON.stringify(res.body.message)).toContain("to'xtatilgan");

    const afterCount = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(Order).count(),
    );
    expect(afterCount).toBe(beforeCount);
  });

  it('BLOCK rejimida ham GET /orders (ko\'rish) bloklanmaydi', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .expect(200);
  });
});
