/**
 * DAT-02 (ACCEPTANCE.md, C-bo'lim) — `ReportsService.sales()` tannarx
 * (COGS) hisobi `oi.purchase_price`dan (sotuv paytidagi snapshot) foydalanishi
 * kerak, `p.purchase_price`dan (mahsulotning BUGUNGI narxi) EMAS. Ikki xil
 * tannarxli sotuv (bir xil mahsulot, ikki TURLI vaqtdagi narx bilan
 * sotilgan) uchun COGS to'g'ri hisoblanishi tekshiriladi.
 *
 * Haqiqiy `binokor_test` bazasiga ulanadi (standalone `DataSource`, har doim
 * `binokor_test`ga qattiq yozilgan — BRIEF.md 3-band, real `binokor_db`
 * bulg'anmaydi). `OrdersService` orqali EMAS, `Order`/`OrderItem`larni
 * to'g'ridan-to'g'ri reponendi — shunda har bir qator uchun aniq
 * `purchase_price` snapshot qo'lda nazorat qilinadi.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { In, type DataSource, type Repository } from 'typeorm';
import {
  Category, Customer, CustomerType, Order, OrderItem, OrderStatus, Payment, PaymentStatus,
  Product, Stock, Store, Unit, User, UserRole, Warehouse,
} from '../../database/entities/index.js';
import { createTestDataSource } from '../../../test/helpers/test-datasource.js';
import { DEFAULT_ROLE_MATRIX } from '../../common/permissions/default-role-matrix.js';
import { ReportsService } from './reports.service.js';

/** Default permissions of a role, as the controller passes them for a user without overrides. */
function defaultsOf(role: UserRole): string[] {
  return Object.entries(DEFAULT_ROLE_MATRIX).filter(([, roles]) => roles.includes(role)).map(([code]) => code);
}

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** MT-01 — "Asosiy do'kon"ning ID'si QATTIQ KODLANMAYDI (MT-08). */
async function resolveMainStoreId(dataSource: DataSource): Promise<number> {
  const store = await dataSource.getRepository(Store).findOneBy({ name: "Asosiy do'kon" });
  if (!store) throw new Error("\"Asosiy do'kon\" topilmadi — 26-stores-and-tenancy.sql qo'llanganmi?");
  return store.id;
}
// `orders.order_number` ustuni `varchar(24)` — to'liq `SUFFIX` (~20 belgi)
// bilan prefiks qo'shsa sig'maydi, shuning uchun qisqartirilgan shakl.
const SHORT_SUFFIX = SUFFIX.slice(-10);

describe('ReportsService.sales — DAT-02 (COGS tarixiy tannarxdan hisoblanadi)', () => {
  let dataSource: DataSource;
  let service: ReportsService;
  let orderRepo: Repository<Order>;
  let orderItemRepo: Repository<OrderItem>;
  let stockRepo: Repository<Stock>;
  let categoryRepo: Repository<Category>;
  let productRepo: Repository<Product>;
  let unitRepo: Repository<Unit>;
  let warehouseRepo: Repository<Warehouse>;
  let customerRepo: Repository<Customer>;
  let userRepo: Repository<User>;

  let categoryId: number;
  let storeId: number;
  let unitId: number;
  let warehouseId: number;
  let customerId: number;
  let userId: number;
  let productId: number;
  let order1Id: number;
  let order2Id: number;

  // Order1: 2 dona × 3000 narxda, O'SHA paytdagi tannarx 1000.
  // Order2: 1 dona × 3000 narxda, narx O'SGANDAN KEYIN sotilgan, o'sha
  // paytdagi tannarx 4000. Kutilgan jami tannarx: 2*1000 + 1*4000 = 6000.
  const ORDER1_QTY = 2;
  const ORDER1_COST_SNAPSHOT = 1000;
  const ORDER2_QTY = 1;
  const ORDER2_COST_SNAPSHOT = 4000;
  const UNIT_PRICE = 3000;
  const EXPECTED_REVENUE = ORDER1_QTY * UNIT_PRICE + ORDER2_QTY * UNIT_PRICE; // 9000
  const EXPECTED_COST = ORDER1_QTY * ORDER1_COST_SNAPSHOT + ORDER2_QTY * ORDER2_COST_SNAPSHOT; // 6000

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    storeId = await resolveMainStoreId(dataSource);
    orderRepo = dataSource.getRepository(Order);
    orderItemRepo = dataSource.getRepository(OrderItem);
    stockRepo = dataSource.getRepository(Stock);
    categoryRepo = dataSource.getRepository(Category);
    productRepo = dataSource.getRepository(Product);
    unitRepo = dataSource.getRepository(Unit);
    warehouseRepo = dataSource.getRepository(Warehouse);
    customerRepo = dataSource.getRepository(Customer);
    userRepo = dataSource.getRepository(User);

    service = new ReportsService(orderRepo, orderItemRepo, stockRepo, categoryRepo, dataSource.getRepository(Payment));

    const category = await categoryRepo.save(categoryRepo.create({ store_id: storeId, name: `DAT02 hisobot kat ${SUFFIX}`, slug: `dat02-rep-${SUFFIX}` }));
    categoryId = category.id;
    const unit = await unitRepo.save(unitRepo.create({ name: `DAT02 birlik ${SUFFIX}`, short_name: `d${SUFFIX}`.slice(0, 12) }));
    unitId = unit.id;
    const warehouse = await warehouseRepo.save(warehouseRepo.create({ store_id: storeId, name: `DAT02 ombor ${SUFFIX}` }));
    warehouseId = warehouse.id;
    const customer = await customerRepo.save(customerRepo.create({ store_id: storeId, full_name: `DAT02 mijoz ${SUFFIX}`, type: CustomerType.JISMONIY }));
    customerId = customer.id;
    const user = await userRepo.save(userRepo.create({
      full_name: `DAT02 xodim ${SUFFIX}`,
      email: `dat02-rep-${SUFFIX}@binokor.uz`,
      password_hash: 'x',
      role: UserRole.SOTUVCHI,
    }));
    userId = user.id;

    // Mahsulot DASTLAB 1000 tannarx bilan.
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DAT02-REP-${SUFFIX}`,
      name: `DAT02 hisobot mahsuloti ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: ORDER1_COST_SNAPSHOT,
      sale_price: UNIT_PRICE,
      min_stock: 1,
    }));
    productId = product.id;
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: productId, warehouse_id: warehouseId, quantity: 100 }));

    // 1-sotuv — o'sha paytdagi tannarx (1000) bilan muhrlanadi.
    const order1 = await orderRepo.save(orderRepo.create({ store_id: storeId,
      order_number: `D${SHORT_SUFFIX}-1`,
      customer_id: customerId,
      warehouse_id: warehouseId,
      user_id: userId,
      status: OrderStatus.YANGI,
      payment_status: PaymentStatus.TOLANMAGAN,
      subtotal: ORDER1_QTY * UNIT_PRICE,
      discount: 0,
      total_amount: ORDER1_QTY * UNIT_PRICE,
      paid_amount: 0,
    }));
    order1Id = order1.id;
    await orderItemRepo.save(orderItemRepo.create({
      order_id: order1Id,
      product_id: productId,
      quantity: ORDER1_QTY,
      unit_id: unitId,
      unit_price: UNIT_PRICE,
      total_price: ORDER1_QTY * UNIT_PRICE,
      purchase_price: ORDER1_COST_SNAPSHOT,
    }));

    // Zavod narxi oshdi — mahsulotning BUGUNGI tannarxi endi 4000.
    await productRepo.update(productId, { purchase_price: ORDER2_COST_SNAPSHOT });

    // 2-sotuv — YANGI (o'sgandan keyingi) tannarx (4000) bilan muhrlanadi.
    const order2 = await orderRepo.save(orderRepo.create({ store_id: storeId,
      order_number: `D${SHORT_SUFFIX}-2`,
      customer_id: customerId,
      warehouse_id: warehouseId,
      user_id: userId,
      status: OrderStatus.YANGI,
      payment_status: PaymentStatus.TOLANMAGAN,
      subtotal: ORDER2_QTY * UNIT_PRICE,
      discount: 0,
      total_amount: ORDER2_QTY * UNIT_PRICE,
      paid_amount: 0,
    }));
    order2Id = order2.id;
    await orderItemRepo.save(orderItemRepo.create({
      order_id: order2Id,
      product_id: productId,
      quantity: ORDER2_QTY,
      unit_id: unitId,
      unit_price: UNIT_PRICE,
      total_price: ORDER2_QTY * UNIT_PRICE,
      purchase_price: ORDER2_COST_SNAPSHOT,
    }));

    // "BUGUNGI" narx yana o'zgaradi — agar `ReportsService` xato ravishda
    // `p.purchase_price`dan foydalansa, natija 9999 asosida HAQIQATDAN
    // FARQLI (noto'g'ri) chiqadi, bu testni albatta yiqitadi.
    await productRepo.update(productId, { purchase_price: 9999 });
  }, 60_000);

  afterAll(async () => {
    await orderItemRepo.delete({ order_id: order1Id });
    await orderItemRepo.delete({ order_id: order2Id });
    await orderRepo.delete([order1Id, order2Id]);
    await stockRepo.delete({ product_id: productId });
    await productRepo.delete(productId);
    await customerRepo.delete(customerId);
    await warehouseRepo.delete(warehouseId);
    await userRepo.delete(userId);
    await categoryRepo.delete(categoryId);
    await unitRepo.delete(unitId);
    await dataSource.destroy();
  }, 60_000);

  it("ikki xil tannarxli sotuv uchun jami COGS/tushum/sof foyda to'g'ri (oi.purchase_price, bugungi narx EMAS)", async () => {
    const report = await service.sales({ warehouseId }, storeId, defaultsOf(UserRole.ADMIN));

    expect(report.total_revenue).toBe(EXPECTED_REVENUE);
    expect(report.net_profit).toBe(EXPECTED_REVENUE - EXPECTED_COST);
    expect(report.order_count).toBe(2);

    // Ikkala sotuv ham joriy oyda — bitta oylik qatorda yig'ilishi kerak.
    const monthKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    const monthRow = report.monthly.find((m) => m.month === monthKey);
    expect(monthRow).toBeDefined();
    expect(monthRow!.revenue).toBe(EXPECTED_REVENUE);
    expect(monthRow!.profit).toBe(EXPECTED_REVENUE - EXPECTED_COST);
  });
});

/**
 * Qo'shimcha band (manager topshirig'i, soha mutaxassisi auditi 2026-11-11):
 * `ReportsService.dashboard()` ilgari `monthly_sales`ni HECH QANDAY
 * foydalanuvchi filtrisiz hisoblardi — SOTUVCHI ADMIN bilan BIR XIL (butun
 * do'kon) raqamni ko'rardi, garchi `DashboardPage.tsx` SOTUVCHI uchun
 * "🔶 o'z sotuvi (minimallashtirilgan)" deb ko'rsatsa ham. Endi SOTUVCHI
 * uchun bu KPI FAQAT shu xodim yaratgan sotuvlar bo'yicha hisoblanadi.
 *
 * Bu test ATAYLAB `OrdersService`/`AuthService`/HTTP orqali EMAS, to'g'ridan-
 * to'g'ri `ReportsService.dashboard(role, userId)`ni chaqiradi — xodim/sotuv
 * yozuvlari repo orqali to'g'ridan-to'g'ri yaratiladi. Login/HTTP qatlami
 * bu yerda umuman kerak emas (shu servis metodi faqat `role`/`userId`
 * argumentlariga bog'liq), shuning uchun test tezroq va soddaroq.
 */
describe('ReportsService.dashboard — SOTUVCHI faqat o\'z sotuvini ko\'radi (qo\'shimcha band)', () => {
  let dataSource: DataSource;
  let service: ReportsService;
  let orderRepo: Repository<Order>;
  let orderItemRepo: Repository<OrderItem>;
  let stockRepo: Repository<Stock>;
  let categoryRepo: Repository<Category>;
  let productRepo: Repository<Product>;
  let unitRepo: Repository<Unit>;
  let warehouseRepo: Repository<Warehouse>;
  let customerRepo: Repository<Customer>;
  let userRepo: Repository<User>;

  let categoryId: number;
  let storeId: number;
  let unitId: number;
  let warehouseId: number;
  let customerId: number;
  let adminUserId: number;
  let sotuvchiAId: number;
  let sotuvchiBId: number;
  let productId: number;
  let orderAId: number;
  let orderBId: number;

  const SUFFIX2 = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const SHORT_SUFFIX2 = SUFFIX2.slice(-10);
  const AMOUNT_A = 70_000;
  const AMOUNT_B = 110_000;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    storeId = await resolveMainStoreId(dataSource);
    orderRepo = dataSource.getRepository(Order);
    orderItemRepo = dataSource.getRepository(OrderItem);
    stockRepo = dataSource.getRepository(Stock);
    categoryRepo = dataSource.getRepository(Category);
    productRepo = dataSource.getRepository(Product);
    unitRepo = dataSource.getRepository(Unit);
    warehouseRepo = dataSource.getRepository(Warehouse);
    customerRepo = dataSource.getRepository(Customer);
    userRepo = dataSource.getRepository(User);

    service = new ReportsService(orderRepo, orderItemRepo, stockRepo, categoryRepo, dataSource.getRepository(Payment));

    const category = await categoryRepo.save(categoryRepo.create({ store_id: storeId, name: `DASH kat ${SUFFIX2}`, slug: `dash-${SUFFIX2}` }));
    categoryId = category.id;
    const unit = await unitRepo.save(unitRepo.create({ name: `DASH birlik ${SUFFIX2}`, short_name: `d${SUFFIX2}`.slice(0, 12) }));
    unitId = unit.id;
    const warehouse = await warehouseRepo.save(warehouseRepo.create({ store_id: storeId, name: `DASH ombor ${SUFFIX2}` }));
    warehouseId = warehouse.id;
    const customer = await customerRepo.save(customerRepo.create({ store_id: storeId, full_name: `DASH mijoz ${SUFFIX2}`, type: CustomerType.JISMONIY }));
    customerId = customer.id;

    const [admin, sotuvchiA, sotuvchiB] = await userRepo.save([
      userRepo.create({ full_name: `DASH admin ${SUFFIX2}`, email: `dash-admin-${SUFFIX2}@binokor.uz`, password_hash: 'x', role: UserRole.ADMIN }),
      userRepo.create({ full_name: `DASH sotuvchiA ${SUFFIX2}`, email: `dash-a-${SUFFIX2}@binokor.uz`, password_hash: 'x', role: UserRole.SOTUVCHI }),
      userRepo.create({ full_name: `DASH sotuvchiB ${SUFFIX2}`, email: `dash-b-${SUFFIX2}@binokor.uz`, password_hash: 'x', role: UserRole.SOTUVCHI }),
    ]);
    adminUserId = admin.id;
    sotuvchiAId = sotuvchiA.id;
    sotuvchiBId = sotuvchiB.id;

    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DASH-${SUFFIX2}`,
      name: `DASH mahsulot ${SUFFIX2}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 1000,
      sale_price: 1000,
      min_stock: 1,
    }));
    productId = product.id;
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: productId, warehouse_id: warehouseId, quantity: 10 }));

    const orderA = await orderRepo.save(orderRepo.create({ store_id: storeId,
      order_number: `DA${SHORT_SUFFIX2}`,
      customer_id: customerId,
      warehouse_id: warehouseId,
      user_id: sotuvchiAId,
      status: OrderStatus.YANGI,
      payment_status: PaymentStatus.TOLANMAGAN,
      subtotal: AMOUNT_A,
      discount: 0,
      total_amount: AMOUNT_A,
      paid_amount: 0,
    }));
    orderAId = orderA.id;
    await orderItemRepo.save(orderItemRepo.create({
      order_id: orderAId, product_id: productId, quantity: 1, unit_id: unitId, unit_price: AMOUNT_A, total_price: AMOUNT_A, purchase_price: 1000,
    }));

    const orderB = await orderRepo.save(orderRepo.create({ store_id: storeId,
      order_number: `DB${SHORT_SUFFIX2}`,
      customer_id: customerId,
      warehouse_id: warehouseId,
      user_id: sotuvchiBId,
      status: OrderStatus.YANGI,
      payment_status: PaymentStatus.TOLANMAGAN,
      subtotal: AMOUNT_B,
      discount: 0,
      total_amount: AMOUNT_B,
      paid_amount: 0,
    }));
    orderBId = orderB.id;
    await orderItemRepo.save(orderItemRepo.create({
      order_id: orderBId, product_id: productId, quantity: 1, unit_id: unitId, unit_price: AMOUNT_B, total_price: AMOUNT_B, purchase_price: 1000,
    }));
  }, 60_000);

  afterAll(async () => {
    await orderItemRepo.delete({ order_id: orderAId });
    await orderItemRepo.delete({ order_id: orderBId });
    await orderRepo.delete([orderAId, orderBId]);
    await stockRepo.delete({ product_id: productId });
    await productRepo.delete(productId);
    await customerRepo.delete(customerId);
    await warehouseRepo.delete(warehouseId);
    await userRepo.delete([adminUserId, sotuvchiAId, sotuvchiBId]);
    await categoryRepo.delete(categoryId);
    await unitRepo.delete(unitId);
    await dataSource.destroy();
  }, 60_000);

  it("SOTUVCHI A — monthly_sales FAQAT o'z sotuviga (A) teng", async () => {
    const report = await service.dashboard(UserRole.SOTUVCHI, sotuvchiAId, storeId, defaultsOf(UserRole.SOTUVCHI));
    expect(report.monthly_sales).toBe(AMOUNT_A);
  });

  it("SOTUVCHI B — monthly_sales FAQAT o'z sotuviga (B) teng", async () => {
    const report = await service.dashboard(UserRole.SOTUVCHI, sotuvchiBId, storeId, defaultsOf(UserRole.SOTUVCHI));
    expect(report.monthly_sales).toBe(AMOUNT_B);
  });

  it("ADMIN — monthly_sales butun do'kon aylanmasi, A+B yig'indisidan kam emas", async () => {
    const report = await service.dashboard(UserRole.ADMIN, adminUserId, storeId, defaultsOf(UserRole.ADMIN));
    expect(report.monthly_sales).toBeGreaterThanOrEqual(AMOUNT_A + AMOUNT_B);
  });

  /**
   * B2/B3 nachalnigi auditi (2026-11-13, `canSeeFinancialKpi`) — OMBORCHI
   * uchun moliyaviy KPI (oylik aylanma, to'lanmagan qarz) javobdan
   * BUTUNLAY olib tashlanishi kerak (UI darajasida yashirish yetarli emas).
   */
  it("OMBORCHI — monthly_sales/monthly_sales_delta/unpaid_amount/unpaid_delta javobda YO'Q", async () => {
    const report = await service.dashboard(UserRole.OMBORCHI, adminUserId, storeId, defaultsOf(UserRole.OMBORCHI));
    expect(report).not.toHaveProperty('monthly_sales');
    expect(report).not.toHaveProperty('monthly_sales_delta');
    expect(report).not.toHaveProperty('unpaid_amount');
    expect(report).not.toHaveProperty('unpaid_delta');
    // ADR-12 — customers are not the keeper's business either.
    expect(report).not.toHaveProperty('active_customers');
    expect(report).not.toHaveProperty('active_customers_delta');
    // Moliyaviy bo'lmagan qismlar buzilmasin.
    expect(report).toHaveProperty('low_stock_count');
    expect(report).toHaveProperty('recent_orders');
  });

  it("OMBORCHI — sales_chart va category_share (aylanma grafiklari) javobda YO'Q", async () => {
    const report = await service.dashboard(UserRole.OMBORCHI, adminUserId, storeId, defaultsOf(UserRole.OMBORCHI));
    expect(report).not.toHaveProperty('sales_chart');
    expect(report).not.toHaveProperty('category_share');
  });

  it("SOTUVCHI — sales_chart joriy oyi FAQAT o'z sotuviga teng", async () => {
    const a = await service.dashboard(UserRole.SOTUVCHI, sotuvchiAId, storeId, defaultsOf(UserRole.SOTUVCHI));
    const b = await service.dashboard(UserRole.SOTUVCHI, sotuvchiBId, storeId, defaultsOf(UserRole.SOTUVCHI));
    expect(a.sales_chart?.at(-1)?.amount).toBe(AMOUNT_A);
    expect(b.sales_chart?.at(-1)?.amount).toBe(AMOUNT_B);
  });

  it("ADMIN — sales_chart butun do'kon aylanmasi, A+B yig'indisidan kam emas", async () => {
    const report = await service.dashboard(UserRole.ADMIN, adminUserId, storeId, defaultsOf(UserRole.ADMIN));
    expect(report.sales_chart?.at(-1)?.amount).toBeGreaterThanOrEqual(AMOUNT_A + AMOUNT_B);
  });

  describe('salesChart (ADR-14, GET /reports/sales-chart)', () => {
    const sum = (points: { amount: number }[]) => points.reduce((total, p) => total + p.amount, 0);

    it.each([['month', 30], ['quarter', 13], ['year', 12]] as const)(
      "%s — %i zero-filled buckets; SOTUVCHI A sees only own sale (in today's bucket)",
      async (range, count) => {
        const report = await service.salesChart(range, UserRole.SOTUVCHI, sotuvchiAId, storeId);
        expect(report.range).toBe(range);
        expect(report.points).toHaveLength(count);
        // Last bucket, or the one before if a bucket boundary passed since the insert.
        expect(sum(report.points)).toBe(AMOUNT_A);
        expect(report.points.slice(0, -2).every((p) => p.amount === 0)).toBe(true);
      },
    );

    it("ADMIN — the store's turnover, at least A + B in the current bucket", async () => {
      const report = await service.salesChart('month', UserRole.ADMIN, adminUserId, storeId);
      expect(report.points.at(-1)?.amount).toBeGreaterThanOrEqual(AMOUNT_A + AMOUNT_B);
    });

    it('OMBORCHI — 403 (the dashboard omits the chart for roles without financial KPIs)', async () => {
      await expect(service.salesChart('month', UserRole.OMBORCHI, adminUserId, storeId)).rejects.toThrow(
        'Sotuv grafigi bu rol uchun mavjud emas',
      );
    });
  });

  it('ADMIN/MENEJER/SOTUVCHI — moliyaviy KPI maydonlari bor', async () => {
    for (const role of [UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI]) {
      const report = await service.dashboard(role, adminUserId, storeId, defaultsOf(role));
      expect(report).toHaveProperty('monthly_sales');
      expect(report).toHaveProperty('unpaid_amount');
    }
  });
});

/**
 * ADR-12 — dashboard KPI basis and the warehouse keeper's view.
 *
 * `low_stock_count` is the number of DISTINCT active products with at least one
 * critical stock ROW (`quantity <= min_stock`), the same predicate as the
 * "Kritik qoldiqlar" list, so the card cannot say 0 while the list shows rows.
 * An OMBORCHI sees the figures and the recent orders of his own warehouses only,
 * and none of the money / customer fields.
 */
describe('ReportsService.dashboard — ADR-12 (critical KPI basis, OMBORCHI scope)', () => {
  let dataSource: DataSource;
  let service: ReportsService;
  let storeId: number;
  const created = {
    categoryId: 0, unitId: 0, customerId: 0, keeperId: 0, lonelyKeeperId: 0, sellerId: 0,
    warehouseIds: [] as number[], productIds: [] as number[], orderIds: [] as number[],
  };
  const SFX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const SHORT = SFX.slice(-8);

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    storeId = await resolveMainStoreId(dataSource);
    service = new ReportsService(
      dataSource.getRepository(Order), dataSource.getRepository(OrderItem), dataSource.getRepository(Stock),
      dataSource.getRepository(Category), dataSource.getRepository(Payment),
    );
    const categoryRepo = dataSource.getRepository(Category);
    const unitRepo = dataSource.getRepository(Unit);
    const warehouseRepo = dataSource.getRepository(Warehouse);
    const productRepo = dataSource.getRepository(Product);
    const stockRepo = dataSource.getRepository(Stock);
    const userRepo = dataSource.getRepository(User);
    const orderRepo = dataSource.getRepository(Order);

    created.categoryId = (await categoryRepo.save(categoryRepo.create({ store_id: storeId, name: `A12 kat ${SFX}`, slug: `a12-${SFX}` }))).id;
    created.unitId = (await unitRepo.save(unitRepo.create({ name: `A12 birlik ${SFX}`, short_name: `a${SFX}`.slice(0, 12) }))).id;
    created.customerId = (await dataSource.getRepository(Customer).save(
      dataSource.getRepository(Customer).create({ store_id: storeId, full_name: `A12 mijoz ${SFX}`, type: CustomerType.JISMONIY }),
    )).id;

    const [keeper, lonely, seller] = await userRepo.save([
      userRepo.create({ full_name: `A12 omborchi ${SFX}`, email: `a12-k-${SFX}@binokor.uz`, password_hash: 'x', role: UserRole.OMBORCHI }),
      userRepo.create({ full_name: `A12 yolg'iz ${SFX}`, email: `a12-l-${SFX}@binokor.uz`, password_hash: 'x', role: UserRole.OMBORCHI }),
      userRepo.create({ full_name: `A12 sotuvchi ${SFX}`, email: `a12-s-${SFX}@binokor.uz`, password_hash: 'x', role: UserRole.SOTUVCHI }),
    ]);
    created.keeperId = keeper.id;
    created.lonelyKeeperId = lonely.id;
    created.sellerId = seller.id;

    // W1 and W2 are managed by the keeper, W3 by nobody.
    const [w1, w2, w3] = await warehouseRepo.save([
      warehouseRepo.create({ store_id: storeId, name: `A12 W1 ${SFX}`, manager_id: keeper.id }),
      warehouseRepo.create({ store_id: storeId, name: `A12 W2 ${SFX}`, manager_id: keeper.id }),
      warehouseRepo.create({ store_id: storeId, name: `A12 W3 ${SFX}` }),
    ]);
    created.warehouseIds.push(w1.id, w2.id, w3.id);

    const mk = (n: string, minStock: number, isActive = true) => productRepo.create({
      store_id: storeId, sku: `A12-${n}-${SFX}`, name: `A12 ${n} ${SFX}`, category_id: created.categoryId,
      unit_id: created.unitId, base_unit_id: created.unitId, purchase_price: 100, sale_price: 200,
      min_stock: minStock, is_active: isActive,
    });
    // P1 critical in W1 AND W2 (counts once), P2 critical in W2 only, P3 healthy,
    // P4 inactive and critical (not counted), P5 critical in W1, P6 critical in the foreign W3 only.
    const [p1, p2, p3, p4, p5, p6] = await productRepo.save([
      mk('P1', 10), mk('P2', 10), mk('P3', 10), mk('P4', 10, false), mk('P5', 10), mk('P6', 10),
    ]);
    created.productIds.push(p1.id, p2.id, p3.id, p4.id, p5.id, p6.id);
    const row = (productId: number, warehouseId: number, quantity: number) =>
      stockRepo.create({ store_id: storeId, product_id: productId, warehouse_id: warehouseId, quantity });
    await stockRepo.save([
      row(p1.id, w1.id, 3), row(p1.id, w2.id, 4),
      row(p2.id, w1.id, 50), row(p2.id, w2.id, 5),
      row(p3.id, w1.id, 50), row(p3.id, w2.id, 50),
      row(p4.id, w1.id, 1), row(p4.id, w3.id, 1),
      row(p5.id, w1.id, 2), row(p5.id, w3.id, 99),
      row(p6.id, w1.id, 50), row(p6.id, w3.id, 0),
    ]);

    const order = (n: string, warehouseId: number) => orderRepo.create({
      store_id: storeId, order_number: `A${n}${SHORT}`, customer_id: created.customerId, warehouse_id: warehouseId,
      user_id: seller.id, status: OrderStatus.YANGI, payment_status: PaymentStatus.TOLANMAGAN,
      subtotal: 5000, discount: 0, total_amount: 5000, paid_amount: 0,
    });
    const [o1, o2] = await orderRepo.save([order('1', w1.id), order('2', w3.id)]);
    created.orderIds.push(o1.id, o2.id);
  }, 60_000);

  afterAll(async () => {
    await dataSource.getRepository(Order).delete(created.orderIds);
    await dataSource.getRepository(Stock).delete({ product_id: In(created.productIds) });
    await dataSource.getRepository(Product).delete(created.productIds);
    await dataSource.getRepository(Warehouse).delete(created.warehouseIds);
    await dataSource.getRepository(Customer).delete(created.customerId);
    await dataSource.getRepository(User).delete([created.keeperId, created.lonelyKeeperId, created.sellerId]);
    await dataSource.getRepository(Category).delete(created.categoryId);
    await dataSource.getRepository(Unit).delete(created.unitId);
    await dataSource.destroy();
  }, 60_000);

  it('ADMIN — low_stock_count counts DISTINCT active products, not stock rows', async () => {
    const report = await service.dashboard(UserRole.ADMIN, created.sellerId, storeId, defaultsOf(UserRole.ADMIN));
    // P1 (two critical rows), P2, P5 and P6 count once each; the inactive P4 does not.
    // The store holds other data too, hence a lower bound.
    expect(report.low_stock_count).toBeGreaterThanOrEqual(4);
  });

  it('OMBORCHI — low_stock_count (distinct products) agrees with the critical rows of his warehouses', async () => {
    const report = await service.dashboard(UserRole.OMBORCHI, created.keeperId, storeId, defaultsOf(UserRole.OMBORCHI));
    // Critical rows in W1+W2: P1/W1, P1/W2, P2/W2, P5/W1 -> 4 rows, 3 distinct products.
    // P4 is inactive and P6 is critical only in the foreign W3.
    expect(report.low_stock_count).toBe(3);
    expect(report.low_stock_items).toHaveLength(4);
    expect(new Set(report.low_stock_items.map((item) => item.product_id))).toEqual(
      new Set([created.productIds[0], created.productIds[1], created.productIds[4]]),
    );
    expect(report.low_stock_items.some((item) => item.warehouse_name === `A12 W3 ${SFX}`)).toBe(false);
  });

  it('OMBORCHI without a managed warehouse sees nothing (never everything)', async () => {
    const report = await service.dashboard(UserRole.OMBORCHI, created.lonelyKeeperId, storeId, defaultsOf(UserRole.OMBORCHI));
    expect(report.low_stock_count).toBe(0);
    expect(report.low_stock_items).toEqual([]);
    expect(report.recent_orders).toEqual([]);
  });

  it('OMBORCHI — recent_orders hold only orders of his warehouses and carry no money', async () => {
    const report = await service.dashboard(UserRole.OMBORCHI, created.keeperId, storeId, defaultsOf(UserRole.OMBORCHI));
    expect(report.recent_orders?.map((o) => o.id)).toEqual([created.orderIds[0]]);
    const [recent] = report.recent_orders ?? [];
    for (const field of ['payment_status', 'subtotal', 'discount', 'total_amount', 'paid_amount']) {
      expect(recent).not.toHaveProperty(field);
    }
    expect(report).not.toHaveProperty('active_customers');
    expect(report).not.toHaveProperty('active_customers_delta');
  });

  it('ADMIN/MENEJER/SOTUVCHI — recent_orders keep the money and the customer KPIs stay', async () => {
    for (const role of [UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI]) {
      const report = await service.dashboard(role, created.sellerId, storeId, defaultsOf(role));
      const mine = report.recent_orders?.filter((o) => created.orderIds.includes(o.id)) ?? [];
      expect(mine.length).toBe(2);
      for (const o of mine) expect(o.total_amount).toBe(5000);
      expect(report).toHaveProperty('active_customers');
    }
  });
});

/**
 * RET-08 (ACCEPTANCE.md, D-bo'lim) — `ReportsService.sales().net_cash_flow`
 * `payments` jadvalidan `SUM(CASE type='TOLOV' THEN amount ELSE -amount
 * END)` bilan hisoblanishi kerak: `QAYTARISH` (bekor qilingan sotuvdan
 * kassadan qaytarilgan pul) naqd oqimidan AYRILADI, `total_revenue`
 * (hisob-faktura asosidagi tushum) esa O'ZGARMAYDI.
 */
describe("ReportsService.sales — RET-08 (naqd oqimi TOLOV/QAYTARISH)", () => {
  let dataSource: DataSource;
  let service: ReportsService;
  let orderRepo: Repository<Order>;
  let orderItemRepo: Repository<OrderItem>;
  let paymentRepo: Repository<Payment>;
  let categoryRepo: Repository<Category>;
  let productRepo: Repository<Product>;
  let unitRepo: Repository<Unit>;
  let warehouseRepo: Repository<Warehouse>;
  let customerRepo: Repository<Customer>;
  let userRepo: Repository<User>;
  let stockRepo: Repository<Stock>;

  const RET08_SUFFIX = `ret08-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  let categoryId: number;
  let storeId: number;
  let unitId: number;
  let warehouseId: number;
  let customerId: number;
  let userId: number;
  let productId: number;
  let orderId: number;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    storeId = await resolveMainStoreId(dataSource);
    orderRepo = dataSource.getRepository(Order);
    orderItemRepo = dataSource.getRepository(OrderItem);
    paymentRepo = dataSource.getRepository(Payment);
    categoryRepo = dataSource.getRepository(Category);
    productRepo = dataSource.getRepository(Product);
    unitRepo = dataSource.getRepository(Unit);
    warehouseRepo = dataSource.getRepository(Warehouse);
    customerRepo = dataSource.getRepository(Customer);
    userRepo = dataSource.getRepository(User);
    stockRepo = dataSource.getRepository(Stock);

    service = new ReportsService(orderRepo, orderItemRepo, stockRepo, categoryRepo, paymentRepo);

    const category = await categoryRepo.save(categoryRepo.create({ store_id: storeId, name: `RET08 kat ${RET08_SUFFIX}`, slug: `ret08-kat-${RET08_SUFFIX}` }));
    categoryId = category.id;
    const unit = await unitRepo.save(unitRepo.create({ name: `RET08 birlik ${RET08_SUFFIX}`, short_name: `r8${RET08_SUFFIX}`.slice(0, 12) }));
    unitId = unit.id;
    const warehouse = await warehouseRepo.save(warehouseRepo.create({ store_id: storeId, name: `RET08 ombor ${RET08_SUFFIX}` }));
    warehouseId = warehouse.id;
    const customer = await customerRepo.save(customerRepo.create({ store_id: storeId, full_name: `RET08 mijoz ${RET08_SUFFIX}`, type: CustomerType.JISMONIY }));
    customerId = customer.id;
    const user = await userRepo.save(userRepo.create({
      full_name: `RET08 xodim ${RET08_SUFFIX}`,
      email: `ret08-${RET08_SUFFIX}@binokor.uz`,
      password_hash: 'x',
      role: UserRole.SOTUVCHI,
    }));
    userId = user.id;

    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET08-${RET08_SUFFIX}`,
      name: `RET08 mahsulot ${RET08_SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 1000,
      sale_price: 5000,
      min_stock: 0,
    }));
    productId = product.id;
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: productId, warehouse_id: warehouseId, quantity: 100 }));

    const order = await orderRepo.save(orderRepo.create({ store_id: storeId,
      order_number: `RET08-${RET08_SUFFIX.slice(-10)}`,
      customer_id: customerId,
      warehouse_id: warehouseId,
      user_id: userId,
      status: OrderStatus.BEKOR_QILINGAN,
      payment_status: PaymentStatus.TOLANMAGAN,
      subtotal: 10_000,
      discount: 0,
      total_amount: 10_000,
      paid_amount: 0,
    }));
    orderId = order.id;
    await orderItemRepo.save(orderItemRepo.create({
      order_id: orderId, product_id: productId, quantity: 2, unit_id: unitId, unit_price: 5000, total_price: 10_000, purchase_price: 1000,
    }));

    // 10_000 TOLOV + 10_000 QAYTARISH (sotuv keyinroq bekor qilingani
    // simulyatsiya qilinadi) — naqd oqim NETTOSI shu ikkisining yig'indisi,
    // ya'ni 0 bo'lishi kerak (pul kirib, keyin to'liq qaytgan).
    await paymentRepo.save(paymentRepo.create({
      order_id: orderId, amount: 10_000, method: 'NAQD' as never, user_id: userId, type: 'TOLOV' as never,
    }));
    await paymentRepo.save(paymentRepo.create({
      order_id: orderId, amount: 10_000, method: 'NAQD' as never, user_id: userId, type: 'QAYTARISH' as never,
    }));
  }, 60_000);

  afterAll(async () => {
    await paymentRepo.delete({ order_id: orderId });
    await orderItemRepo.delete({ order_id: orderId });
    await orderRepo.delete(orderId);
    await stockRepo.delete({ product_id: productId });
    await productRepo.delete(productId);
    await customerRepo.delete(customerId);
    await warehouseRepo.delete(warehouseId);
    await categoryRepo.delete(categoryId);
    await unitRepo.delete(unitId);
    await userRepo.delete(userId);
    await dataSource.destroy();
  }, 60_000);

  it("naqd oqimi TOLOV va QAYTARISH yig'indisini to'g'ri ayiradi (netto 0)", async () => {
    const from = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const report = await service.sales({ from, to, warehouseId }, storeId, defaultsOf(UserRole.ADMIN));
    expect(report.net_cash_flow).toBe(0);
  });

  it("faqat TOLOV bo'lsa naqd oqimi musbat (QAYTARISH yozilmagan boshqa sotuv bilan)", async () => {
    const order2 = await orderRepo.save(orderRepo.create({ store_id: storeId,
      order_number: `RET08B-${RET08_SUFFIX.slice(-9)}`,
      customer_id: customerId,
      warehouse_id: warehouseId,
      user_id: userId,
      status: OrderStatus.YETKAZILGAN,
      payment_status: PaymentStatus.TOLANGAN,
      subtotal: 5000,
      discount: 0,
      total_amount: 5000,
      paid_amount: 5000,
    }));
    await orderItemRepo.save(orderItemRepo.create({
      order_id: order2.id, product_id: productId, quantity: 1, unit_id: unitId, unit_price: 5000, total_price: 5000, purchase_price: 1000,
    }));
    const payment = await paymentRepo.save(paymentRepo.create({
      order_id: order2.id, amount: 5000, method: 'NAQD' as never, user_id: userId, type: 'TOLOV' as never,
    }));

    const from = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const report = await service.sales({ from, to, warehouseId }, storeId, defaultsOf(UserRole.ADMIN));
    // Order1: +10_000 -10_000 = 0; Order2: +5_000 => jami 5_000.
    expect(report.net_cash_flow).toBe(5_000);

    await paymentRepo.delete(payment.id);
    await orderItemRepo.delete({ order_id: order2.id });
    await orderRepo.delete(order2.id);
  });
});

