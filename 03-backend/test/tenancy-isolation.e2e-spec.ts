/**
 * MT-02/MT-03/MT-04/MT-05/MT-08/AUD-01 (ACCEPTANCE-2.md, Bosqich 1) —
 * ko'p-do'konlilik izolyatsiya test matritsasi.
 *
 * Ikki MUSTAQIL do'kon (A, B) yaratiladi (`two-store.fixture.ts`), har
 * birida o'z ADMIN'i, kategoriyasi, ombori, ta'minotchisi, mijozi va
 * mahsuloti. Har bir "to'g'ridan-to'g'ri" (A.1) jadval uchun B-do'kon
 * ADMINining A-do'kon ma'lumotini KO'RA OLMASLIGI va O'ZGARTIRA
 * OLMASLIGI tekshiriladi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { AuditLog, Store, Unit, User, UserRole, UserStore } from '../src/database/entities/index.js';
import { createUnit } from './helpers/fixtures.js';
import { buildStoreFixture, createSessionForStore, type StoreFixtureIds } from './fixtures/two-store.fixture.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';
import { createSuperadminSession, deleteSuperadminSession, type RoleSession } from './helpers/roles.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe("MT — ko'p-do'konlilik izolyatsiya matritsasi (e2e)", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let A: StoreFixtureIds;
  let B: StoreFixtureIds;
  let unitId: number;
  let superadmin: RoleSession;
  // MT-03 — orders describe blokida yaratiladi, fiscal_receipts blokida
  // (pastroqda, aka-uka describe) ham kerak — shuning uchun tashqi
  // ko'lamda e'lon qilinadi (ichki `describe` funksiyalari alohida
  // closure, pastdagi ichki `let` ularga ko'rinmaydi).
  let orderAId: number;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    unitId = await createUnit(dataSource, `mt-${SUFFIX}`);
    A = await buildStoreFixture(app, dataSource, `MT-A-${SUFFIX}`, unitId, SUFFIX);
    B = await buildStoreFixture(app, dataSource, `MT-B-${SUFFIX}`, unitId, SUFFIX);
    superadmin = await createSuperadminSession(app, dataSource, SUFFIX);
  }, 120_000);

  afterAll(async () => {
    await deleteSuperadminSession(dataSource, superadmin);
    // FK RESTRICT tartibida: avval sotuvlar/omborga bog'liq yozuvlar, keyin
    // mahsulot/mijoz/ta'minotchi/ombor/kategoriya, oxirida foydalanuvchi/do'kon.
    for (const ctx of [A, B]) {
      // MT-06 — tozalash HAM "do'konga tegishli" amal, ANIQ o'z do'koni
      // kontekstida (bypass EMAS) — aks holda RLS bu DELETE'larni 0 qatorga
      // tenglab, keyingi `User`/`Store` o'chirish FK RESTRICT bilan "iflos"
      // baza qoldirardi (keyingi test fayliga "oqib" ketardi).
      await runWithTenantContext({ storeId: ctx.storeId, bypass: false }, async () => {
        await dataSource.query('DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE store_id = $1)', [ctx.storeId]);
        await dataSource.query('DELETE FROM payments WHERE order_id IN (SELECT id FROM orders WHERE store_id = $1)', [ctx.storeId]);
        await dataSource.query('DELETE FROM orders WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM stock_movements WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM stock WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM warehouse_transfer_items WHERE transfer_id IN (SELECT id FROM warehouse_transfers WHERE store_id = $1)', [ctx.storeId]);
        await dataSource.query('DELETE FROM warehouse_transfers WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM supply_items WHERE supply_id IN (SELECT id FROM supplies WHERE store_id = $1)', [ctx.storeId]);
        await dataSource.query('DELETE FROM supplies WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM cash_shifts WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM products WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM customers WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM suppliers WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM warehouses WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM categories WHERE store_id = $1', [ctx.storeId]);
        await dataSource.query('DELETE FROM order_number_counters WHERE store_id = $1', [ctx.storeId]);
        await dataSource.getRepository(UserStore).delete({ store_id: ctx.storeId });
      });
      await dataSource.getRepository(User).delete(ctx.admin.id);
      await dataSource.getRepository(Store).delete(ctx.storeId);
    }
    await dataSource.getRepository(Unit).delete(unitId).catch(() => undefined);
    await app.close();
  }, 120_000);

  function authedA(method: 'get' | 'post' | 'patch' | 'delete', path: string) {
    return request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${A.admin.token}`);
  }
  function authedB(method: 'get' | 'post' | 'patch' | 'delete', path: string) {
    return request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${B.admin.token}`);
  }

  describe('MT-02 — storeId FAQAT tokendan, so\'rov parametridan HECH QACHON', () => {
    it("POST /categories?storeId=<B> — query e'tiborsiz qoldiriladi, yozuv A-ADMIN tokeni storeIga tushadi", async () => {
      const res = await authedA('post', `/api/v1/categories?storeId=${B.storeId}`)
        .send({ name: `MT-02 kategoriya ${SUFFIX}` })
        .expect(201);
      const row = await runWithTenantContext({ storeId: A.storeId, bypass: false }, () =>
        dataSource.query('SELECT store_id FROM categories WHERE id = $1', [res.body.data.id]),
      );
      expect(Number(row[0].store_id)).toBe(A.storeId);
      await runWithTenantContext({ storeId: A.storeId, bypass: false }, () =>
        dataSource.query('DELETE FROM categories WHERE id = $1', [res.body.data.id]),
      );
    });

    it("DTO'larda store_id/storeId maydoni yo'qligi (grep-asosli, MT-02)", async () => {
      // `forbidNonWhitelisted` global ValidationPipe allaqachon noma'lum
      // maydonni 400 bilan rad etadi — bu yerda ANIQ shu holat tasdiqlanadi:
      // agar kelajakda biror DTO yanglishib `store_id`/`storeId` maydonini
      // qabul qilib qo'ysa, bu test uni OSHKOR qiladi (jim o'tib ketmaydi).
      const res = await authedA('post', '/api/v1/categories')
        .send({ name: `MT-02 reject ${SUFFIX}`, store_id: B.storeId })
        .expect(400);
      expect(JSON.stringify(res.body)).toContain('store_id');
    });
  });

  describe('MT-03 — categories', () => {
    it('GET /categories — B faqat o\'z kategoriyasini ko\'radi', async () => {
      const res = await authedB('get', '/api/v1/categories?limit=100').expect(200);
      const ids = (res.body.data as { id: number }[]).map((c) => c.id);
      expect(ids).not.toContain(A.categoryId);
      expect(ids).toContain(B.categoryId);
    });
    it('PATCH /categories/:A_id — B uchun 404', async () => {
      await authedB('patch', `/api/v1/categories/${A.categoryId}`).send({ name: 'hack' }).expect(404);
    });
    it('DELETE /categories/:A_id — B uchun 404, yozuv o\'zgarmaydi', async () => {
      await authedB('delete', `/api/v1/categories/${A.categoryId}`).expect(404);
      const row = await runWithTenantContext({ storeId: A.storeId, bypass: false }, () =>
        dataSource.query('SELECT id FROM categories WHERE id = $1', [A.categoryId]),
      );
      expect(row).toHaveLength(1);
    });
  });

  describe('MT-03 — suppliers', () => {
    it('GET /suppliers — B faqat o\'z ta\'minotchisini ko\'radi', async () => {
      const res = await authedB('get', '/api/v1/suppliers?limit=100').expect(200);
      const ids = (res.body.data as { id: number }[]).map((s) => s.id);
      expect(ids).not.toContain(A.supplierId);
    });
    it('GET /suppliers/:A_id — B uchun 404 (403 emas)', async () => {
      await authedB('get', `/api/v1/suppliers/${A.supplierId}`).expect(404);
    });
    it('PATCH /suppliers/:A_id — B uchun 404', async () => {
      await authedB('patch', `/api/v1/suppliers/${A.supplierId}`).send({ name: 'hack' }).expect(404);
    });
  });

  describe('MT-03 — warehouses', () => {
    it('GET /warehouses — B faqat o\'z omborini ko\'radi', async () => {
      const res = await authedB('get', '/api/v1/warehouses?limit=100').expect(200);
      const ids = (res.body.data as { id: number }[]).map((w) => w.id);
      expect(ids).not.toContain(A.warehouseId);
    });
    it('GET /warehouses/:A_id — B uchun 404', async () => {
      await authedB('get', `/api/v1/warehouses/${A.warehouseId}`).expect(404);
    });
    it('PATCH /warehouses/:A_id — B uchun 404', async () => {
      await authedB('patch', `/api/v1/warehouses/${A.warehouseId}`).send({ name: 'hack' }).expect(404);
    });
  });

  describe('MT-03 — customers (PII)', () => {
    it('GET /customers — B faqat o\'z mijozini ko\'radi', async () => {
      const res = await authedB('get', '/api/v1/customers?limit=100').expect(200);
      const ids = (res.body.data as { id: number }[]).map((c) => c.id);
      expect(ids).not.toContain(A.customerId);
    });
    it('GET /customers/:A_id — B uchun 404 (A mijozining PII si sizmaydi)', async () => {
      await authedB('get', `/api/v1/customers/${A.customerId}`).expect(404);
    });
    it('PATCH /customers/:A_id — B uchun 404', async () => {
      await authedB('patch', `/api/v1/customers/${A.customerId}`).send({ full_name: 'hack' }).expect(404);
    });
  });

  describe('MT-03 — products (tannarx)', () => {
    it('GET /products — B faqat o\'z mahsulotini ko\'radi', async () => {
      const res = await authedB('get', '/api/v1/products?limit=100').expect(200);
      const ids = (res.body.data as { id: number }[]).map((p) => p.id);
      expect(ids).not.toContain(A.productId);
    });
    it('GET /products/:A_id — B uchun 404 (A tannarxi sizmaydi)', async () => {
      await authedB('get', `/api/v1/products/${A.productId}`).expect(404);
    });
    it('PATCH /products/:A_id — B uchun 404', async () => {
      await authedB('patch', `/api/v1/products/${A.productId}`).send({ sale_price: 1 }).expect(404);
    });
  });

  describe('MT-03 — orders (FK orqali boshqa do\'kon mijozi/ombori bilan bog\'lash)', () => {
    it('POST /orders — B ADMINi A-mijozini customer_id qilib ko\'rsatsa 404 ("Mijoz topilmadi")', async () => {
      const res = await authedB('post', '/api/v1/orders')
        .send({
          customer_id: A.customerId,
          warehouse_id: B.warehouseId,
          items: [{ product_id: B.productId, quantity: 1 }],
        })
        .expect(404);
      expect(JSON.stringify(res.body)).toContain('Mijoz topilmadi');
    });

    it('POST /orders — B ADMINi A-ombordan sotishga urinsa 404 ("Ombor topilmadi")', async () => {
      await authedB('post', '/api/v1/orders')
        .send({
          customer_id: B.customerId,
          warehouse_id: A.warehouseId,
          items: [{ product_id: B.productId, quantity: 1 }],
        })
        .expect(404);
    });

    it('POST /orders — B ADMINi A-mahsulotini sotishga urinsa 404 ("Mahsulot topilmadi")', async () => {
      // 2-BAND (ORD navbati) — ilgari bu yerda 400 edi, customer_id/
      // warehouse_id bilan BIR XIL "topilmadi" uchlikdan farq qilib.
      // MT-03 qoidasiga ("tenant chegarasida mavjudligini oshkor
      // qilmaslik") moslashtirildi — endi uchlikning barcha a'zosi 404.
      const res = await authedB('post', '/api/v1/orders')
        .send({
          customer_id: B.customerId,
          warehouse_id: B.warehouseId,
          items: [{ product_id: A.productId, quantity: 1 }],
        })
        .expect(404);
      expect(JSON.stringify(res.body)).toContain('Mahsulot topilmadi');
    });

    it('har bir do\'kon mustaqil ravishda SOT-<yil>-000001 bilan sotuv yarata oladi (A.3 ziddiyati, order_number)', async () => {
      await authedA('post', '/api/v1/stock-movements')
        .send({ product_id: A.productId, warehouse_id: A.warehouseId, type: 'KIRIM', quantity: 100, reference_type: 'MANUAL' })
        .expect(201);
      await authedB('post', '/api/v1/stock-movements')
        .send({ product_id: B.productId, warehouse_id: B.warehouseId, type: 'KIRIM', quantity: 100, reference_type: 'MANUAL' })
        .expect(201);

      const resA = await authedA('post', '/api/v1/orders')
        .send({ customer_id: A.customerId, warehouse_id: A.warehouseId, items: [{ product_id: A.productId, quantity: 1 }] })
        .expect(201);
      orderAId = resA.body.data.id;

      // Ikkinchi do'konning BIRINCHI sotuvi — HECH QACHON 409 bermasligi SHART
      // (MT-01/A.3: UNIQUE(store_id, order_number), global UNIQUE EMAS).
      const resB = await authedB('post', '/api/v1/orders')
        .send({ customer_id: B.customerId, warehouse_id: B.warehouseId, items: [{ product_id: B.productId, quantity: 1 }] })
        .expect(201);

      // Ikkisi ham "shu do'kon uchun birinchi" sotuv bo'lgani uchun, format
      // bir xil ketma-ketlikdan boshlanishi MUMKIN (bu NORMAL — C.3-band 2).
      expect(typeof resA.body.data.order_number).toBe('string');
      expect(typeof resB.body.data.order_number).toBe('string');
    });

    it('GET /orders/:A_id — B uchun 404', async () => {
      await authedB('get', `/api/v1/orders/${orderAId}`).expect(404);
    });
    it('PATCH /orders/:A_id/status — B uchun 404', async () => {
      await authedB('patch', `/api/v1/orders/${orderAId}/status`).send({ status: 'BEKOR_QILINGAN' }).expect(404);
    });
    it('POST /orders/:A_id/payments — B uchun 404 (bilvosita payments/order_items ham sizmaydi)', async () => {
      await authedB('post', `/api/v1/orders/${orderAId}/payments`).send({ amount: 1, method: 'NAQD' }).expect(404);
    });
  });

  describe('MT-04 — warehouses.manager_id boshqa do\'kon xodimi bo\'la olmaydi', () => {
    it('PATCH /warehouses/:id {manager_id: B_admin} — A ombori uchun 400', async () => {
      const res = await authedA('patch', `/api/v1/warehouses/${A.warehouseId}`)
        .send({ manager_id: B.admin.id })
        .expect(400);
      expect(JSON.stringify(res.body)).toContain("do'konga biriktirilmagan");
    });
  });

  describe("MT-05 — warehouse_transfers ikki tomon bir xil do'konda bo'lishi shart", () => {
    it('POST /warehouse-transfers — B ADMINi to_warehouse_id qilib A ombonini ko\'rsatsa 404', async () => {
      await authedB('post', '/api/v1/warehouse-transfers')
        .send({ from_warehouse_id: B.warehouseId, to_warehouse_id: A.warehouseId, items: [{ product_id: B.productId, quantity: 1 }] })
        .expect(404);
    });
  });

  // MT-03 — A.1dagi 11 "to'g'ridan-to'g'ri" jadvaldan `stock`/`stock_movements`/
  // `supplies`/`warehouse_transfers`/`cash_shifts`/`fiscal_receipts` — qolgan
  // 5 tasi (products/customers/orders/suppliers/warehouses) yuqorida alohida
  // `describe` bloklarida qoplangan.
  describe('MT-03 — stock (ombor qoldiqlari)', () => {
    it("GET /stock — B ro'yxatida A mahsulotining qoldiq qatori yo'q", async () => {
      const res = await authedB('get', '/api/v1/stock?limit=200').expect(200);
      const rows = res.body.data as { id: number }[];
      expect(rows.some((r) => r.id === A.productId)).toBe(false);
    });
  });

  describe('MT-03 — stock_movements', () => {
    it("GET /stock-movements — B ro'yxatida A mahsulotining harakati yo'q", async () => {
      const res = await authedB('get', '/api/v1/stock-movements?limit=200').expect(200);
      const rows = res.body.data as { product: { id: number } }[];
      expect(rows.some((r) => r.product?.id === A.productId)).toBe(false);
    });
  });

  describe('MT-03 — supplies', () => {
    let supplyAId: number;
    it("POST /supplies (A) — keyingi testlar uchun yaratiladi", async () => {
      const res = await authedA('post', '/api/v1/supplies')
        .send({
          supplier_id: A.supplierId,
          warehouse_id: A.warehouseId,
          invoice_number: `MT-SUP-${SUFFIX}`,
          items: [{ product_id: A.productId, quantity: 10, purchase_price: 1000 }],
        })
        .expect(201);
      supplyAId = res.body.data.id;
    });
    it("GET /supplies — B ro'yxatida A faksturasi yo'q", async () => {
      const res = await authedB('get', '/api/v1/supplies?limit=200').expect(200);
      const rows = res.body.data as { id: number }[];
      expect(rows.some((r) => r.id === supplyAId)).toBe(false);
    });
    it('GET /supplies/:A_id — B uchun 404', async () => {
      await authedB('get', `/api/v1/supplies/${supplyAId}`).expect(404);
    });
  });

  describe("MT-03/MT-05 — warehouse_transfers", () => {
    let warehouseA2Id: number;
    let transferAId: number;
    it("POST /warehouses (A) — ikkinchi ombor (ko'chirish uchun)", async () => {
      const res = await authedA('post', '/api/v1/warehouses').send({ name: `MT ombor-2 ${SUFFIX}` }).expect(201);
      warehouseA2Id = res.body.data.id;
    });
    it('POST /warehouse-transfers (A, ichki) — keyingi testlar uchun yaratiladi', async () => {
      const res = await authedA('post', '/api/v1/warehouse-transfers')
        .send({
          from_warehouse_id: A.warehouseId,
          to_warehouse_id: warehouseA2Id,
          items: [{ product_id: A.productId, quantity: 1 }],
        })
        .expect(201);
      transferAId = res.body.data.id;
    });
    it("GET /warehouse-transfers — B ro'yxatida A ko'chirishi yo'q", async () => {
      const res = await authedB('get', '/api/v1/warehouse-transfers?limit=200').expect(200);
      const rows = res.body.data as { id: number }[];
      expect(rows.some((r) => r.id === transferAId)).toBe(false);
    });
    it('GET /warehouse-transfers/:A_id — B uchun 404', async () => {
      await authedB('get', `/api/v1/warehouse-transfers/${transferAId}`).expect(404);
    });
    it('PATCH /warehouse-transfers/:A_id/cancel — B uchun 404', async () => {
      await authedB('patch', `/api/v1/warehouse-transfers/${transferAId}/cancel`).expect(404);
    });
  });

  describe('MT-03 — cash_shifts', () => {
    let shiftAId: number;
    it('POST /cash-shifts (A) — keyingi testlar uchun smena ochiladi', async () => {
      const res = await authedA('post', '/api/v1/cash-shifts')
        .send({ warehouse_id: A.warehouseId, starting_cash: 100000 })
        .expect(201);
      shiftAId = res.body.data.id;
    });
    it("GET /cash-shifts — B ro'yxatida A smenasi yo'q", async () => {
      const res = await authedB('get', '/api/v1/cash-shifts?limit=200').expect(200);
      const rows = res.body.data as { id: number }[];
      expect(rows.some((r) => r.id === shiftAId)).toBe(false);
    });
    it('PATCH /cash-shifts/:A_id/close — B uchun 404', async () => {
      await authedB('patch', `/api/v1/cash-shifts/${shiftAId}/close`).send({ actual_cash: 100000 }).expect(404);
    });
  });

  describe('MT-03 — fiscal_receipts (sotuv fiskal holati)', () => {
    it('GET /fiscal/orders/:A_order_id — B uchun 404', async () => {
      await authedB('get', `/api/v1/fiscal/orders/${orderAId}`).expect(404);
    });
    it('POST /fiscal/orders/:A_order_id/retry — B uchun 404', async () => {
      await authedB('post', `/api/v1/fiscal/orders/${orderAId}/retry`).expect(404);
    });
  });

  describe('AUD-01 — do\'kon ADMINi faqat o\'z do\'koni auditini ko\'radi', () => {
    it('GET /audit-logs — A ADMINi B-do\'konining BIRORTA yozuvini ko\'rmaydi', async () => {
      const res = await authedA('get', '/api/v1/audit-logs?limit=200').expect(200);
      const entries = res.body.data as { entity_id: string | null; entity: string }[];
      const sawBWarehouse = entries.some((e) => e.entity === 'warehouses' && e.entity_id === String(B.warehouseId));
      expect(sawBWarehouse).toBe(false);
    });

    it("audit_logs — A omborini YARATISH (CREATE) yozuvi AYNAN A.storeId bilan saqlangan", async () => {
      // `POST /warehouses` (A ADMINi) CREATE yozuvi — status_code=201,
      // boshqa do'kon ADMINining O'SHA resursga keyinchalik muvaffaqiyatsiz
      // urinishlaridan (status_code 400/404, ULARNING o'z store_id'si bilan
      // qayd etiladi — bu B'ning O'Z audit tarixi, A'ning emas, shuning
      // uchun ATAYLAB bu yerda tekshirilmaydi) ANIQ AJRATILADI.
      const createdRows = await dataSource.query(
        "SELECT store_id FROM audit_logs WHERE entity='warehouses' AND entity_id = $1 AND action='CREATE'",
        [String(A.warehouseId)],
      );
      expect(createdRows).toHaveLength(1);
      expect(Number(createdRows[0].store_id)).toBe(A.storeId);
    });
  });

  describe("SA-09 — SUPERADMIN do'kon-skopli endpointga kirsa", () => {
    function authedSuperadmin(method: 'get' | 'post', path: string) {
      return request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${superadmin.token}`);
    }

    /**
     * `TenancyInterceptor` (`tenancy.interceptor.ts`) — SUPERADMIN uchun
     * `@Roles(...)` dekoratorsiz ("ochiq", istisnosiz HAR BIR autentifikatsiyadan
     * o'tgan rolga ruxsat beradigan) endpointlarni ERTA, ANIQ 403 bilan
     * rad etadi — HECH QACHON `storeId=null` sababli "jim" 200+`[]`
     * qaytarmaydi (qabul mezonining ANIQ matni).
     */
    it.each([
      ['get', '/api/v1/products'],
      ['get', '/api/v1/customers'],
      ['get', '/api/v1/orders'],
      ['get', '/api/v1/warehouses'],
      ['get', '/api/v1/stock'],
      ['get', '/api/v1/categories'],
      ['get', '/api/v1/stock-movements'],
      ['get', '/api/v1/reports/dashboard'],
    ] as const)('%s %s -> 403 ("do\'kon konteksti talab qiladi"), 200+[] EMAS', async (method, path) => {
      const res = await authedSuperadmin(method, path).expect(403);
      expect(JSON.stringify(res.body)).toContain("do'kon konteksti");
    });

    it("POST /orders -> 403 (bo'sh/yaroqsiz body bo'lsa HAM — tekshiruv validatsiyadan OLDIN, controller darajasiga YETMASDAN)", async () => {
      await authedSuperadmin('post', '/api/v1/orders').send({}).expect(403);
    });

    it("GET /units -> 200 (A.1dagi YAGONA global jadval, SA-09ning ANIQ istisnosi)", async () => {
      await authedSuperadmin('get', '/api/v1/units').expect(200);
    });

    it("GET /config/receipt -> 200 (bazaga UMUMAN murojaat qilmaydi — .env dan, do'kon-skopli EMAS)", async () => {
      await authedSuperadmin('get', '/api/v1/config/receipt').expect(200);
    });

    it("GET /auth/me -> 200 (foydalanuvchining O'Z profili — tenant resursi EMAS)", async () => {
      const res = await authedSuperadmin('get', '/api/v1/auth/me').expect(200);
      expect(res.body.data.role).toBe('SUPERADMIN');
    });

    it("GET /suppliers -> 403 (OLDINDAN mavjud yo'l — @Roles(ADMIN,MENEJER) ro'yxatida SUPERADMIN yo'q, RolesGuard TABIIY rad etadi, TenancyInterceptor'ga YETMAYDI)", async () => {
      await authedSuperadmin('get', '/api/v1/suppliers').expect(403);
    });
  });
});
