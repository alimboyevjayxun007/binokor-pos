/**
 * MT-10 (ACCEPTANCE-2.md) — standalone skriptlar (`audit-prune.ts`,
 * `fiscal-retry.ts`) ko'p-do'konli muhitda ikkisi HAM to'g'ri ishlashini
 * (bitta do'konning yozuvi ikkinchisiga aralashmasligini VA ikkisi HAM
 * ko'rinishini) tasdiqlaydi. `seed.ts`ning `--force` (TRUNCATE) yo'li bu
 * yerda ATAYLAB chaqirilmaydi — boshqa e2e fayllarining `binokor_test`
 * holatini buzmaslik uchun (bu fayl faqat `pruneAuditLogs`/`runFiscalRetry`
 * EKSPORT QILINGAN sof funksiyalarini, o'zining mustaqil fixture'lari
 * bilan sinaydi).
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { AuditLog, FiscalReceipt, FiscalStatus, Order, Store, Unit, User, UserStore } from '../src/database/entities/index.js';
import { createUnit } from './helpers/fixtures.js';
import { buildStoreFixture, type StoreFixtureIds } from './fixtures/two-store.fixture.js';
import { pruneAuditLogs } from '../src/database/audit-prune.js';
import { runFiscalRetry } from '../src/database/fiscal-retry.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `mt10-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

describe("MT-10 — standalone skriptlar ko'p-do'konli muhitda (e2e)", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let A: StoreFixtureIds;
  let B: StoreFixtureIds;
  let unitId: number;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    unitId = await createUnit(dataSource, SUFFIX);
    A = await buildStoreFixture(app, dataSource, `MT10-A-${SUFFIX}`, unitId, SUFFIX);
    B = await buildStoreFixture(app, dataSource, `MT10-B-${SUFFIX}`, unitId, SUFFIX);
  }, 120_000);

  afterAll(async () => {
    // MT-06 — har bir qator ANIQ o'z do'koni kontekstida o'chiriladi (bypass
    // EMAS — tozalash HAM "do'konga tegishli" amal, `runWithTenantContext`
    // bo'lmasa RLS bu DELETE'larni 0 qatorga tenglab, keyingi `user_stores`/
    // `Store` o'chirish FK RESTRICT bilan "iflos" baza qoldirardi).
    for (const ctx of [A, B]) {
      await runWithTenantContext({ storeId: ctx.storeId, bypass: false }, async () => {
        await dataSource.query('DELETE FROM fiscal_receipts WHERE order_id IN (SELECT id FROM orders WHERE store_id = $1)', [ctx.storeId]);
        await dataSource.query('DELETE FROM payments WHERE order_id IN (SELECT id FROM orders WHERE store_id = $1)', [ctx.storeId]);
        await dataSource.query('DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE store_id = $1)', [ctx.storeId]);
        await dataSource.query('DELETE FROM orders WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM stock_movements WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM stock WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM products WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM customers WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM suppliers WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM warehouses WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM categories WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM order_number_counters WHERE store_id = $1', [ctx.storeId]);
        await dataSource.getRepository(UserStore).delete({ store_id: ctx.storeId });
      });
      // `User`/`Store` — TIZIM darajasida (bironta aniq do'konga tegishli
      // ustun EMAS, RLS'dan umuman tashqarida), lekin `User` o'chirish
      // `stock_movements.user_id` FK RESTRICT'ga tegadi agar yuqoridagi
      // tozalash o'tkazib yuborilgan bo'lsa — shu sabab tartib MUHIM.
      await dataSource.getRepository(User).delete(ctx.admin.id);
      await dataSource.getRepository(Store).delete(ctx.storeId);
    }
    await dataSource.getRepository(Unit).delete(unitId).catch(() => undefined);
    await app.close();
  }, 120_000);

  it('pruneAuditLogs — withSuperadminContext orqali ikkisi HAM (A va B) do\'konni ko\'radi (storeCount >= 2)', async () => {
    const { storeCount, totalChecked } = await pruneAuditLogs(dataSource, 1095);
    expect(storeCount).toBeGreaterThanOrEqual(2);
    expect(totalChecked).toBeGreaterThan(0);
  });

  it('runFiscalRetry — har ikki do\'konning SOZLANMAGAN sotuvini aralashtirmasdan qayta urinadi', async () => {
    async function makeOrder(ctx: StoreFixtureIds): Promise<number> {
      // MT-06 — to'g'ridan-to'g'ri SQL orqali (HTTP'siz) yozuv, shuning uchun
      // RLS konteksti ANIQ, maqsadli do'kon bilan o'rnatiladi.
      return runWithTenantContext({ storeId: ctx.storeId, bypass: false }, async () => {
        await dataSource.query(
          'INSERT INTO stock (store_id, product_id, warehouse_id, quantity) VALUES ($1,$2,$3,100) ON CONFLICT (product_id, warehouse_id) DO UPDATE SET quantity = 100',
          [ctx.storeId, ctx.productId, ctx.warehouseId],
        );
        const year = new Date().getFullYear();
        const counterRows: { last_seq: number }[] = await dataSource.query(
          `INSERT INTO order_number_counters (store_id, year, last_seq) VALUES ($1, $2, 1)
           ON CONFLICT (store_id, year) DO UPDATE SET last_seq = order_number_counters.last_seq + 1
           RETURNING last_seq`,
          [ctx.storeId, year],
        );
        const orderNumber = `SOT-${year}-${String(counterRows[0]!.last_seq).padStart(6, '0')}`;
        const orderRows = await dataSource.query(
          `INSERT INTO orders (store_id, order_number, customer_id, warehouse_id, user_id, status, payment_status, subtotal, discount, total_amount, paid_amount, fiscal_status)
           VALUES ($1,$2,$3,$4,$5,'YANGI','TOLANMAGAN',1000,0,1000,0,'SOZLANMAGAN') RETURNING id`,
          [ctx.storeId, orderNumber, ctx.customerId, ctx.warehouseId, ctx.admin.id],
        );
        return orderRows[0].id as number;
      });
    }

    const orderAId = await makeOrder(A);
    const orderBId = await makeOrder(B);

    const result = await runFiscalRetry(dataSource, {
      apiKey: '', baseUrl: '', maxRetries: 10, orderIds: [orderAId, orderBId],
    });
    expect(result.checked).toBe(2);
    expect(result.storeCount).toBeGreaterThanOrEqual(2);

    const receiptA = await runWithTenantContext({ storeId: A.storeId, bypass: false }, () =>
      dataSource.getRepository(FiscalReceipt).findOne({ where: { order_id: orderAId } }),
    );
    const receiptB = await runWithTenantContext({ storeId: B.storeId, bypass: false }, () =>
      dataSource.getRepository(FiscalReceipt).findOne({ where: { order_id: orderBId } }),
    );
    expect(receiptA?.store_id).toBe(A.storeId);
    expect(receiptB?.store_id).toBe(B.storeId);

    const orderA = await runWithTenantContext({ storeId: A.storeId, bypass: false }, () =>
      dataSource.getRepository(Order).findOneOrFail({ where: { id: orderAId } }),
    );
    expect(orderA.fiscal_status).toBe(FiscalStatus.SOZLANMAGAN); // NullFiscalAdapter — hech qachon soxta muvaffaqiyat (BRIEF.md 6-qoida)
  });
});
