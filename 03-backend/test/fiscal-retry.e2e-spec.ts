/**
 * E1 (ACCEPTANCE.md POS-05 — "fon-job qayta urinishi" + 48 soatlik offlayn
 * oyna, 943-son Qaror) — `fiscal:retry` fon-job skripti va `GET
 * /fiscal/offline-warnings`. Alohida fayl — `fiscal.e2e-spec.ts` (E2 yozgan,
 * POS-04/POS-05 asosiy oqimi) O'ZGARTIRILMAYDI.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  AuditLog, Category, Customer, FiscalReceipt, FiscalStatus, Order, OrderItem, Payment, Product,
  StockMovement, UserRole,
} from '../src/database/entities/index.js';
import { runFiscalRetry } from '../src/database/fiscal-retry.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import {
  addStock, createCategory, createCustomer, createOrder, createProduct, createUnit, createWarehouse,
  resolveMainStoreId,
} from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `fretry${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

describe('E1 — fiscal:retry fon-job va offlayn-urinish oynasi (e2e)', () => {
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
    // MT-06 — `fiscal_receipts`/`orders`/`stock_movements`/`products`/
    // `customers`/`categories` RLS ostida; `payments`/`order_items`/
    // `audit_logs` esa EMAS (store_id ustuni yo'q) — ANIQ kontekst FAQAT
    // kerakli jadvallar uchun.
    if (orderIds.length > 0) {
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(FiscalReceipt).delete({ order_id: In(orderIds) }),
      );
      await dataSource.getRepository(Payment).delete({ order_id: In(orderIds) });
      await dataSource.getRepository(OrderItem).delete({ order_id: In(orderIds) });
      await dataSource.getRepository(AuditLog).delete({ entity: 'orders', entity_id: In(orderIds.map(String)) });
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
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  async function makeOrder(): Promise<number> {
    const product = await createProduct(app, sessions[UserRole.ADMIN].token, {
      suffix: `${SUFFIX}${productIds.length}`, categoryId, unitId, purchasePrice: 10_000, salePrice: 40_000,
    });
    productIds.push(product.id);
    await addStock(app, sessions[UserRole.ADMIN].token, { productId: product.id, warehouseId, quantity: 5 });

    const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: product.id, quantity: 1, unit_price: 40_000 }],
    });
    const orderId = order.id as number;
    orderIds.push(orderId);
    // Yangi sotuv yaratilgandagi fire-and-forget fiskallashtirish tugaguncha kutamiz.
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const count = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(FiscalReceipt).count({ where: { order_id: orderId } }),
      );
      if (count > 0) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return orderId;
  }

  it("kalitsiz (NullFiscalAdapter): fon-job har chaqirishda fiscal_retry_count'ni oshiradi, SOZLANMAGAN'da qoladi (hech qachon soxta MUVAFFAQIYATLI emas)", async () => {
    const orderId = await makeOrder();

    const result = await runFiscalRetry(dataSource, { apiKey: '', baseUrl: '', maxRetries: 10, orderIds: [orderId] });
    expect(result.checked).toBeGreaterThanOrEqual(1);

    const order = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(Order).findOneOrFail({ where: { id: orderId } }),
    );
    expect(order.fiscal_status).toBe(FiscalStatus.SOZLANMAGAN);
    expect(order.fiscal_retry_count).toBe(1);
    expect(order.fiscal_last_retry_at).not.toBeNull();

    const receipts = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(FiscalReceipt).find({ where: { order_id: orderId } }),
    );
    // 1-tasi — sotuv yaratilgandagi ichki urinish, 2-tasi — fon-job.
    expect(receipts.length).toBeGreaterThanOrEqual(2);

    const auditRows = await dataSource.getRepository(AuditLog).find({
      where: { entity: 'orders', entity_id: String(orderId), action: 'FISCAL_BG_RETRY' },
    });
    expect(auditRows.length).toBeGreaterThanOrEqual(1);
  });

  /**
   * NACHALNIK KO'RIGI — POS-05 band 7a: ikki fon-job NUSXASI (masalan
   * cron ustma-ust) BIR VAQTDA ishga tushsa, BIR XIL sotuvni IKKI MARTA
   * fiskallashtirib, dublikat `fiscal_receipts` yozuvi yaratmasligi
   * SHART. `Promise.all` — ketma-ket EMAS, HAQIQIY bir vaqtda ikki
   * chaqiruv (`runFiscalRetry` endi har bir sotuv uchun ALOHIDA
   * tranzaksiyada `FOR UPDATE SKIP LOCKED` ishlatadi — tuzatishdan OLDIN
   * bu ikkisi ham qatorni band qilib, ikkisi ham yuborib yuborishi
   * mumkin edi).
   *
   * Tester (2026-11-15, yakuniy jonli sinov, 3-band — FLAKY TEST TUZATISH):
   * ILGARI bu test ikki `runFiscalRetry()` chaqiruvini `Promise.all` bilan
   * ishga tushirar va "yig'indida FAQAT 1 marta oshishi kerak" deb kutardi.
   * Bu NOTO'G'RI taxmin edi — `Promise.all` JS'da faqat IKKI `async`
   * funksiyani NAVBAT bilan boshlab beradi (birinchisi birinchi `await`gacha
   * SINXRON yuguradi, keyin ikkinchisi), real "bir vaqtda" ISHLASHNI
   * KAFOLATLAMAYDI. Agar BIRINCHI chaqiruv o'zining YAGONA qatorini
   * qulflab, TO'LIQ ishlov berib (bir nechta ketma-ket Postgres so'rovi:
   * `SELECT FOR UPDATE` -> INSERT `fiscal_receipts` -> UPDATE `orders` ->
   * INSERT `audit_logs`) COMMIT qilib ULGURSA — bu hali IKKINCHI chaqiruv
   * o'ZINING birinchi (qulfsiz) `candidateIds` so'rovini yubormasdan oldin
   * sodir bo'lishi MUMKIN (Node voqealar sikli/pool navbati tasodifiy).
   * Bu holda ikkinchi chaqiruv qatorni HALI HAM "nomzod" (`SOZLANMAGAN` —
   * `NullFiscalAdapter` holatni HECH QACHON o'zgartirmaydi) deb to'g'ri
   * topadi va QAYTA (HAQIQIY, ikkinchi) urinish sifatida to'g'ri ishlov
   * beradi — `fiscal_retry_count` 2 bo'lib qoladi. Bu `runFiscalRetry`ning
   * NUQSONI EMAS (ikki chaqiruv HAQIQATAN HAM bir-biriga tegmay, ketma-ket
   * ishladi — bu TO'G'RI, chunki ular overlap QILMAGAN), balki testning
   * o'zi tasodifiy vaqt siljishiga BOG'LIQ (ba'zan overlap bo'ladi -> 1,
   * ba'zan bo'lmaydi -> 2) — shuning uchun FLAKY.
   *
   * TUZATISH: haqiqiy himoya mexanizmini (`SELECT ... FOR UPDATE SKIP
   * LOCKED`) DETERMINISTIK tekshiramiz — real vaqtga ishonmasdan, qatorni
   * TEST o'zi QO'LDA qulflab turib (boshqa fon-job nusxasi ALLAQACHON shu
   * qatorni band qilib ishlayotganini TO'G'RIDAN-TO'G'RI simulyatsiya
   * qilamiz), shu paytda `runFiscalRetry` chaqirilsa — u aniq VA HAR DOIM
   * `SKIP LOCKED` tufayli bu qatorni o'TKAZIB YUBORISHI SHART (`checked`da
   * hisoblanmaydi, hech narsa yozmaydi). Qulf bo'shagandan keyin esa
   * normal ishlov berilishi tasdiqlanadi. Bu aynan "ikki cron bir vaqtda"
   * ssenariysining O'ZI (bitta qator, ikkinchi nusxa band paytida kelib
   * qoladi) — endi hech qanday tasodifiy vaqt siljishiga BOG'LIQ EMAS.
   */
  it('qator boshqa fon-job nusxasi tomonidan band paytida — SKIP LOCKED tufayli o’tkazib yuboriladi, dublikat yaratmaydi', async () => {
    const orderId = await makeOrder();

    // "Job A" — qatorni qulflab, hali COMMIT QILMAYMIZ (boshqa fon-job
    // nusxasi SHU PAYTDA ishlab turganini simulyatsiya qiladi).
    let jobBResult: { checked: number; succeeded: number; exhausted: number } | undefined;
    // MT-06 — "Job A" o'qishi RLS ostida (`orders`), ANIQ `mainStoreId`
    // kontekstida; `runFiscalRetry` (Job B) o'z `withSuperadminContext()`
    // qoplamasiga ega, tashqi kontekstdan mustaqil.
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.transaction(async (manager) => {
        const lockedOrder = await manager
          .getRepository(Order)
          .createQueryBuilder('o')
          .setLock('pessimistic_write', undefined, ['o'])
          .where('o.id = :orderId', { orderId })
          .getOne();
        expect(lockedOrder).not.toBeNull();

        // "Job B" — aynan shu sotuv ustida, qator ALLAQACHON band paytida
        // (alohida ulanish/tranzaksiya orqali, `dataSource` yangi connection
        // oladi, shuning uchun o'z-o'zini bloklamaydi).
        jobBResult = await runFiscalRetry(dataSource, {
          apiKey: '', baseUrl: '', maxRetries: 10, orderIds: [orderId],
        });
        // Job A hali hech narsa o'zgartirmadi (faqat o'qib qulfladi) — shuning
        // uchun tranzaksiya shu yerda oddiy qaytib, COMMIT bo'ladi (qulf bo'shaydi).
      }),
    );

    // Job B qatorni band deb topib, HECH QANDAY sotuvni ishlov bermagan.
    expect(jobBResult?.checked).toBe(0);

    const afterSkip = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(Order).findOneOrFail({ where: { id: orderId } }),
    );
    expect(afterSkip.fiscal_retry_count).toBe(0);
    expect(afterSkip.fiscal_last_retry_at).toBeNull();

    // Qulf bo'shagandan keyin — real fon-job (bitta nusxa) normal ishlov beradi.
    const normalRun = await runFiscalRetry(dataSource, {
      apiKey: '', baseUrl: '', maxRetries: 10, orderIds: [orderId],
    });
    expect(normalRun.checked).toBe(1);

    const order = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(Order).findOneOrFail({ where: { id: orderId } }),
    );
    expect(order.fiscal_retry_count).toBe(1);

    const receipts = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(FiscalReceipt).find({ where: { order_id: orderId } }),
    );
    // 1-tasi — sotuv yaratilgandagi ICHKI urinish, 2-tasi — YAGONA fon-job
    // urinishi. "Job B"ning band paytidagi urinishi HECH QANDAY yozuv
    // qoldirmagan — dublikat yo'q, jami 2, 3 EMAS.
    expect(receipts.length).toBe(2);
    // Har bir (order_id, attempt_count) juftligi noyob — dublikat yozuv yo'q.
    expect(new Set(receipts.map((r) => r.attempt_count)).size).toBe(receipts.length);

    const auditRows = await dataSource.getRepository(AuditLog).find({
      where: { entity: 'orders', entity_id: String(orderId), action: 'FISCAL_BG_RETRY' },
    });
    expect(auditRows.length).toBe(1);
  });

  it("chegaradan (maxRetries) oshgach — fiscal_status URINISH_TUGADI holatiga o'tadi (XATOLIK bilan aralashmaydi)", async () => {
    const orderId = await makeOrder();

    // maxRetries=1 — BIRINCHI fon-job chaqiruvi darhol chegaradan oshadi.
    const result = await runFiscalRetry(dataSource, { apiKey: '', baseUrl: '', maxRetries: 1, orderIds: [orderId] });
    expect(result.exhausted).toBeGreaterThanOrEqual(1);

    const order = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(Order).findOneOrFail({ where: { id: orderId } }),
    );
    expect(order.fiscal_status).toBe(FiscalStatus.URINISH_TUGADI);
    expect(order.fiscal_retry_count).toBe(1);

    // Chegaradan oshgan sotuv fon-job KEYINGI yurishida qayta tanlanmaydi
    // (SOZLANMAGAN/KUTILMOQDA emas) — qo'lda tekshirish kerak.
    const secondRun = await runFiscalRetry(dataSource, { apiKey: '', baseUrl: '', maxRetries: 1, orderIds: [orderId] });
    const refreshed = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(Order).findOneOrFail({ where: { id: orderId } }),
    );
    expect(refreshed.fiscal_retry_count).toBe(1);
    void secondRun;
  });

  it("GET /fiscal/offline-warnings (ADMIN/MENEJER) — belgilangan muddatdan eski, hali fiskallanmagan sotuvlarni ko'rsatadi", async () => {
    const orderId = await makeOrder();
    // Offlayn oynadan "o'tgan" holatni simulyatsiya qilish uchun yaratilgan
    // vaqtni to'g'ridan-to'g'ri eskirtiramiz (haqiqiy 48 soat kutish o'rniga).
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(Order).update(orderId, {
        created_at: new Date(Date.now() - 50 * 60 * 60 * 1000),
      }),
    );

    const res = await request(app.getHttpServer())
      .get('/api/v1/fiscal/offline-warnings')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .expect(200);
    expect(res.body.data.offline_window_hours).toBe(48);
    const found = res.body.data.orders.find((o: { id: number }) => o.id === orderId);
    expect(found).toBeDefined();
    expect(found.fiscal_status).not.toBe('MUVAFFAQIYATLI');
  });

  it('GET /fiscal/offline-warnings — SOTUVCHI/OMBORCHI uchun 403', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/fiscal/offline-warnings')
      .set('Authorization', `Bearer ${sessions[UserRole.SOTUVCHI].token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/fiscal/offline-warnings')
      .set('Authorization', `Bearer ${sessions[UserRole.OMBORCHI].token}`)
      .expect(403);
  });
});
