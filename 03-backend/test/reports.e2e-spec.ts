/**
 * `GET /reports/top-products` (ACCEPTANCE.md, B-bo'lim — "To'liq API ruxsat
 * matritsasi": ⚠️YO'Q, brief talab qiladi, ilgari kodda yo'q edi).
 * Faqat ADMIN/MENEJER; natija tushum (revenue) bo'yicha kamayish tartibida.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  Category, Customer, Order, OrderItem, Payment, Product, StockMovement, Unit, UserRole, Warehouse,
} from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import {
  addStock, createCategory, createCustomer, createOrder, createProduct, createUnit, createWarehouse,
  resolveMainStoreId, setWarehouseManager,
} from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const DENIED_ROLES = [UserRole.OMBORCHI, UserRole.SOTUVCHI];

describe('GET /reports/top-products (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let customerId: number;
  let productId: number;
  let orderId: number;
  let mainStoreId: number;

  const QUANTITY = 500;
  const UNIT_PRICE = 9000;
  const EXPECTED_REVENUE = QUANTITY * UNIT_PRICE; // chegirmasiz — aniq hisoblanadi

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

    const productRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `E2E-TOPPROD-${SUFFIX}`,
        name: `E2E top-products mahsulot ${SUFFIX}`,
        category_id: categoryId,
        unit_id: unitId,
        purchase_price: 1000,
        sale_price: UNIT_PRICE,
        min_stock: 1,
      })
      .expect(201);
    productId = productRes.body.data.id;
    await addStock(app, adminToken, { productId, warehouseId, quantity: QUANTITY + 10 });

    // Chegirmasiz, bitta qatorli sotuv — tushum ANIQ quantity*unit_price ga
    // teng bo'ladi, boshqa parallel testlar (kichik summalar) orasida ham
    // ishonchli eng yuqorida chiqishi uchun katta summa tanlangan.
    const order = await createOrder(app, adminToken, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      discount: 0,
      items: [{ product_id: productId, quantity: QUANTITY, unit_price: UNIT_PRICE }],
    });
    orderId = order.id;
  }, 60_000);

  afterAll(async () => {
    // MT-06 — `orders`/`stock_movements`/`products`/`customers`/`warehouses`/
    // `categories` RLS ostida: to'g'ridan-to'g'ri tozalash ANIQ `mainStoreId`
    // kontekstida. `payments`/`order_items`/`units` RLS ostida EMAS.
    if (orderId) {
      await dataSource.getRepository(Payment).delete({ order_id: orderId });
      await dataSource.getRepository(OrderItem).delete({ order_id: orderId });
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Order).delete(orderId),
      );
    }
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Customer).delete(customerId);
      await dataSource.getRepository(Warehouse).delete(warehouseId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function authedGet(path: string, role: UserRole) {
    return request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${sessions[role].token}`);
  }

  for (const role of [UserRole.ADMIN, UserRole.MENEJER]) {
    it(`${role} -> 200, natija revenue bo'yicha kamayish tartibida va mahsulotimiz to'g'ri`, async () => {
      const res = await authedGet('/api/v1/reports/top-products?limit=50', role).expect(200);
      const rows = res.body.data as { product_id: number; quantity: number; revenue: number }[];
      expect(Array.isArray(rows)).toBe(true);

      for (let i = 1; i < rows.length; i++) {
        expect(rows[i - 1]!.revenue).toBeGreaterThanOrEqual(rows[i]!.revenue);
      }

      const ours = rows.find((r) => r.product_id === productId);
      expect(ours).toBeDefined();
      expect(ours!.quantity).toBe(QUANTITY);
      expect(ours!.revenue).toBe(EXPECTED_REVENUE);
    });
  }

  for (const role of DENIED_ROLES) {
    it(`${role} -> 403`, async () => {
      const res = await authedGet('/api/v1/reports/top-products', role).expect(403);
      expect(res.body.message).toContain('huquqingiz');
    });
  }

  it("from/to filtri qo'llansa ham 200 qaytaradi", async () => {
    const today = new Date().toISOString().slice(0, 10);
    await authedGet(`/api/v1/reports/top-products?from=${today}&to=${today}`, UserRole.ADMIN).expect(200);
  });

  /**
   * PII niqoblash qoidalari (ACCEPTANCE.md, B-bo'lim) — `GET /reports/dashboard`
   * BARCHA rolga ochiq (shu jumladan OMBORCHI), lekin `recent_orders` ichidagi
   * `customer` avval XOM entity sifatida qaytarilib, `phone`ni OMBORCHI uchun
   * ham niqoblamasdan chiqarardi. Bu yerda `CustomersService`/`OrdersService`
   * bilan BIR XIL qoida (`canSeeCustomerContact`) tekshiriladi.
   */
  describe('PII niqoblash — /reports/dashboard recent_orders.customer', () => {
    it("OMBORCHI uchun recent_orders ichidagi customer.phone hech qachon yo'q", async () => {
      const res = await authedGet('/api/v1/reports/dashboard', UserRole.OMBORCHI).expect(200);
      const rows = res.body.data.recent_orders as { customer?: Record<string, unknown> }[];
      for (const row of rows) {
        if (row.customer) expect(row.customer).not.toHaveProperty('phone');
      }
    });

    it("ADMIN uchun customer.phone maydoni mavjud (niqoblanmaydi)", async () => {
      const res = await authedGet('/api/v1/reports/dashboard', UserRole.ADMIN).expect(200);
      const rows = res.body.data.recent_orders as { customer?: Record<string, unknown> }[];
      const withCustomer = rows.find((r) => r.customer);
      expect(withCustomer).toBeDefined();
      expect(withCustomer!.customer).toHaveProperty('phone');
    });

    it('hamma rol uchun 200 (dashboard ochiq)', async () => {
      for (const role of [UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI, UserRole.SOTUVCHI]) {
        await authedGet('/api/v1/reports/dashboard', role).expect(200);
      }
    });
  });

  /**
   * Moliyaviy KPI niqoblash (ACCEPTANCE.md, B-bo'lim — "/ moliyaviy KPI
   * (aylanma, foyda)" qatori: OMBORCHI uchun ❌) — B2/B3 nachalnigi auditi
   * (2026-11-13): `monthly_sales`/`unpaid_amount` ilgari BARCHA rolga (shu
   * jumladan OMBORCHI) qaytardi, `DashboardPage.tsx` ularni faqat UI
   * darajasida yashirardi (Network panelidan ko'rinardi). Endi
   * `ReportsService.dashboard` (`canSeeFinancialKpi`) bu maydonlarni
   * OMBORCHI uchun javobdan BUTUNLAY olib tashlaydi.
   */
  describe('Moliyaviy KPI niqoblash — /reports/dashboard (canSeeFinancialKpi)', () => {
    it("OMBORCHI javobida monthly_sales/monthly_sales_delta/unpaid_amount/unpaid_delta BUTUNLAY yo'q", async () => {
      const res = await authedGet('/api/v1/reports/dashboard', UserRole.OMBORCHI).expect(200);
      expect(res.body.data).not.toHaveProperty('monthly_sales');
      expect(res.body.data).not.toHaveProperty('monthly_sales_delta');
      expect(res.body.data).not.toHaveProperty('unpaid_amount');
      expect(res.body.data).not.toHaveProperty('unpaid_delta');
      // Moliyaviy bo'lmagan qismlar OMBORCHI uchun ham ishlashda davom etadi.
      expect(res.body.data).toHaveProperty('low_stock_count');
      expect(res.body.data).toHaveProperty('recent_orders');
      // ADR-12 — customers are not the keeper's business: no customer KPIs.
      expect(res.body.data).not.toHaveProperty('active_customers');
      expect(res.body.data).not.toHaveProperty('active_customers_delta');
    });

    it('ADR-12 — the keeper recent_orders carry no money and only own-warehouse orders; ADMIN keeps the amounts', async () => {
      const keeper = await authedGet('/api/v1/reports/dashboard', UserRole.OMBORCHI).expect(200);
      // The keeper of this suite manages no warehouse: nothing of the store is visible to him.
      expect(keeper.body.data.recent_orders).toEqual([]);
      expect(keeper.body.data.low_stock_items).toEqual([]);
      expect(keeper.body.data.low_stock_count).toBe(0);

      await setWarehouseManager(dataSource, warehouseId, sessions[UserRole.OMBORCHI].id);
      try {
        const own = await authedGet('/api/v1/reports/dashboard', UserRole.OMBORCHI).expect(200);
        const rows = own.body.data.recent_orders as Record<string, unknown>[];
        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows) {
          expect(row.warehouse_id).toBe(warehouseId);
          for (const field of ['payment_status', 'subtotal', 'discount', 'total_amount', 'paid_amount']) {
            expect(row, field).not.toHaveProperty(field);
          }
        }
      } finally {
        await setWarehouseManager(dataSource, warehouseId, null);
      }

      const admin = await authedGet('/api/v1/reports/dashboard', UserRole.ADMIN).expect(200);
      const mine = (admin.body.data.recent_orders as { id: number; total_amount?: number }[]).find((o) => o.id === orderId);
      expect(mine?.total_amount).toBe(EXPECTED_REVENUE);
    });

    it('ADMIN/MENEJER javobida barcha moliyaviy maydon bor', async () => {
      for (const role of [UserRole.ADMIN, UserRole.MENEJER]) {
        const res = await authedGet('/api/v1/reports/dashboard', role).expect(200);
        expect(res.body.data).toHaveProperty('monthly_sales');
        expect(res.body.data).toHaveProperty('monthly_sales_delta');
        expect(res.body.data).toHaveProperty('unpaid_amount');
        expect(res.body.data).toHaveProperty('unpaid_delta');
      }
    });

    it("SOTUVCHI javobida moliyaviy maydonlar bor (faqat o'z sotuvi bo'yicha chegaralangan — qo'shimcha band)", async () => {
      const res = await authedGet('/api/v1/reports/dashboard', UserRole.SOTUVCHI).expect(200);
      expect(res.body.data).toHaveProperty('monthly_sales');
      expect(res.body.data).toHaveProperty('unpaid_amount');
    });
  });

  /**
   * UX-FIX (2026-11-14) — audit: `unpaid_amount` `monthly_sales` kabi
   * `o.user_id` bo'yicha chegaralanmagan edi, SOTUVCHI tarmoq panelidan
   * BUTUN do'kon qarzini (shu jumladan ADMIN yaratgan `orderId` sotuvini,
   * yuqoridagi `beforeAll`da hali to'lanmagan holda qoladi) o'qiy olardi.
   * Endi `ReportsService.sumUnpaid(ownerId)` SOTUVCHI uchun faqat
   * `o.user_id = userId` bo'yicha hisoblaydi.
   */
  describe("unpaid_amount scoping — SOTUVCHI faqat o'z sotuvi bo'yicha (UX-FIX)", () => {
    let ownOrderId: number;
    let ownProductId: number;
    const OWN_AMOUNT = 777_000;

    beforeAll(async () => {
      const product = await createProduct(app, sessions[UserRole.ADMIN].token, {
        suffix: `UNPAID-${SUFFIX}`,
        categoryId,
        unitId,
        purchasePrice: 1000,
        salePrice: OWN_AMOUNT,
      });
      ownProductId = product.id;
      await addStock(app, sessions[UserRole.ADMIN].token, { productId: ownProductId, warehouseId, quantity: 5 });

      // Sotuv SOTUVCHI tokeni bilan yaratiladi — `order.user_id` shu
      // xodimga tegishli bo'lishi uchun (`salesOwnerId` naqshi).
      const order = await createOrder(app, sessions[UserRole.SOTUVCHI].token, {
        customer_id: customerId,
        warehouse_id: warehouseId,
        discount: 0,
        items: [{ product_id: ownProductId, quantity: 1, unit_price: OWN_AMOUNT }],
      });
      ownOrderId = order.id;
    }, 30_000);

    afterAll(async () => {
      // MT-06 — `orders`/`stock_movements`/`products` RLS ostida.
      if (ownOrderId) {
        await dataSource.getRepository(Payment).delete({ order_id: ownOrderId });
        await dataSource.getRepository(OrderItem).delete({ order_id: ownOrderId });
        await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
          dataSource.getRepository(Order).delete(ownOrderId),
        );
      }
      if (ownProductId) {
        await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
          await dataSource.getRepository(StockMovement).delete({ product_id: ownProductId });
          await dataSource.getRepository(Product).delete(ownProductId);
        });
      }
    });

    it("SOTUVCHI unpaid_amount ADMIN-only buyurtma (EXPECTED_REVENUE) ni o'z ichiga olmaydi", async () => {
      const adminRes = await authedGet('/api/v1/reports/dashboard', UserRole.ADMIN).expect(200);
      const sotuvchiRes = await authedGet('/api/v1/reports/dashboard', UserRole.SOTUVCHI).expect(200);
      const adminUnpaid = adminRes.body.data.unpaid_amount as number;
      const sotuvchiUnpaid = sotuvchiRes.body.data.unpaid_amount as number;

      // ADMIN — butun do'kon (shu jumladan yuqoridagi `beforeAll`da ADMIN
      // tokeni bilan yaratilgan, hali to'lanmagan `orderId` — EXPECTED_REVENUE).
      // SOTUVCHI bu summani ko'rmasligi kerak — farq kamida shu qadar bo'ladi.
      expect(adminUnpaid - sotuvchiUnpaid).toBeGreaterThanOrEqual(EXPECTED_REVENUE);
      // SOTUVCHI o'zi yaratgan sotuvni (OWN_AMOUNT) ko'rishi kerak.
      expect(sotuvchiUnpaid).toBeGreaterThanOrEqual(OWN_AMOUNT);
    });
  });
});
