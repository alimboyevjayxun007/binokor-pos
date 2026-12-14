/**
 * DAT-02/DAT-03 (ACCEPTANCE.md, C-bo'lim) — `OrdersService.create()`ni
 * NestJS DI konteyneri ORQALI emas, to'g'ridan-to'g'ri (`new OrdersService(...)`)
 * qurib, haqiqiy `binokor_test` bazasi ustida sinaydi (standalone
 * `DataSource`, har doim `binokor_test`ga qattiq yozilgan — real `binokor_db`
 * HECH QACHON bulg'anmaydi, BRIEF.md 3-band).
 *
 * Ikki stsenariy:
 *  1) DAT-02 — sotuv paytidagi tannarx (`order_items.purchase_price`)
 *     MUHRLANADI; mahsulot narxi KEYIN o'zgarsa, eski sotuvning COGS
 *     snapshoti O'ZGARMAYDI.
 *  2) DAT-03 — 30 (20-50 oralig'ida) PARALLEL `create()` chaqiruvi — barcha
 *     `order_number` noyob, hech biri `UQ_order_number`/boshqa xato bilan
 *     qulamaydi (`order_number_counters` jadvalidagi atomik UPSERT tufayli).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { In } from 'typeorm';
import type { DataSource, Repository } from 'typeorm';
import {
  AuditLog, Category, Customer, CustomerType, Order, OrderItem, OrderStatus, Payment, PaymentType,
  PriceType, Product, ProductPrice, Stock, StockMovement, Store, Unit, UnitConversion, User, UserRole,
  UserStore, Warehouse,
} from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import { createTestDataSource } from '../../../test/helpers/test-datasource.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { FiscalService } from '../fiscal/fiscal.service.js';
import { OrdersService } from './orders.service.js';

/**
 * POS-05 — bu fayl `OrdersService`ni DI konteynersiz quradi (yuqoridagi
 * izohga qarang), shuning uchun `FiscalService`ning HAQIQIY (operator
 * bilan ishlaydigan) nusxasi kerak emas — faqat `create()` ichida
 * chaqiriladigan metodlarni (ADR-14: `updateStatus` dagi `handleCancelledOrder` ham) taqlid qiluvchi minimal soxta obyekt
 * (`FISCAL_ENFORCEMENT=OFF` stsenariysiga teng: hech qachon bloklamaydi).
 */
function fakeFiscalService(): FiscalService {
  return {
    assertOrderCreationAllowed: async () => undefined,
    handleNewOrder: async () => undefined,
    handleCancelledOrder: async () => undefined,
  } as unknown as FiscalService;
}

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * MT-01 (ACCEPTANCE-2.md) — `category`/`warehouse`/`customer` endi
 * `store_id NOT NULL`. Bu fayl `OrdersService`ni DI konteynersiz quradi
 * (yuqoridagi izohga qarang), shuning uchun fixture'lar HAM to'g'ridan-to'g'ri
 * `DataSource` orqali yaratiladi — "Asosiy do'kon"ning ID'si QATTIQ
 * KODLANMAYDI (MT-08), migratsiyadan keyin nom orqali qidiriladi.
 */
async function resolveMainStoreId(dataSource: DataSource): Promise<number> {
  const store = await dataSource.getRepository(Store).findOneBy({ name: "Asosiy do'kon" });
  if (!store) {
    throw new Error("\"Asosiy do'kon\" topilmadi — 26-stores-and-tenancy.sql binokor_test'ga qo'llanganmi?");
  }
  return store.id;
}

describe('OrdersService.create — DAT-02 (COGS snapshot) / DAT-03 (parallel order number)', () => {
  let dataSource: DataSource;
  let service: OrdersService;
  let orderRepo: Repository<Order>;
  let orderItemRepo: Repository<OrderItem>;
  let productRepo: Repository<Product>;
  let stockRepo: Repository<Stock>;
  let categoryRepo: Repository<Category>;
  let unitRepo: Repository<Unit>;
  let warehouseRepo: Repository<Warehouse>;
  let customerRepo: Repository<Customer>;
  let userRepo: Repository<User>;

  let categoryId: number;
  let storeId: number;
  let unitId: number;
  let warehouseId: number;
  let customerId: number;
  let currentUser: AuthUser;
  let testUserId: number;

  const orderIdsToCleanup: number[] = [];
  const productIdsToCleanup: number[] = [];

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    storeId = await resolveMainStoreId(dataSource);
    orderRepo = dataSource.getRepository(Order);
    orderItemRepo = dataSource.getRepository(OrderItem);
    productRepo = dataSource.getRepository(Product);
    stockRepo = dataSource.getRepository(Stock);
    categoryRepo = dataSource.getRepository(Category);
    unitRepo = dataSource.getRepository(Unit);
    warehouseRepo = dataSource.getRepository(Warehouse);
    customerRepo = dataSource.getRepository(Customer);
    userRepo = dataSource.getRepository(User);

    service = new OrdersService(
      orderRepo, orderItemRepo, userRepo, dataSource.getRepository(UserStore), dataSource,
      new AuditLogsService(dataSource.getRepository(AuditLog)), fakeFiscalService(),
    );

    const category = await categoryRepo.save(
      categoryRepo.create({ store_id: storeId, name: `DAT02-03 kategoriya ${SUFFIX}`, slug: `dat0203-${SUFFIX}` }),
    );
    categoryId = category.id;
    const unit = await unitRepo.save(unitRepo.create({ name: `DAT0203 birlik ${SUFFIX}`, short_name: `d${SUFFIX}`.slice(0, 12) }));
    unitId = unit.id;
    const warehouse = await warehouseRepo.save(warehouseRepo.create({ store_id: storeId, name: `DAT0203 ombor ${SUFFIX}` }));
    warehouseId = warehouse.id;
    const customer = await customerRepo.save(
      customerRepo.create({ store_id: storeId, full_name: `DAT0203 mijoz ${SUFFIX}`, type: CustomerType.JISMONIY }),
    );
    customerId = customer.id;

    const user = await userRepo.save(userRepo.create({
      full_name: `DAT0203 xodim ${SUFFIX}`,
      email: `dat0203-${SUFFIX}@binokor.uz`,
      password_hash: 'x', // login qilinmaydi, faqat FK uchun kerak
      role: UserRole.SOTUVCHI,
    }));
    testUserId = user.id;
    currentUser = { id: user.id, email: user.email, role: UserRole.SOTUVCHI, storeId };
  }, 60_000);

  afterAll(async () => {
    if (orderIdsToCleanup.length > 0) {
      for (const orderId of orderIdsToCleanup) {
        await orderItemRepo.delete({ order_id: orderId });
        await dataSource.getRepository(Payment).delete({ order_id: orderId });
      }
      await orderRepo.delete(orderIdsToCleanup);
    }
    for (const productId of productIdsToCleanup) {
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await stockRepo.delete({ product_id: productId });
    }
    await productRepo.delete(productIdsToCleanup);
    await customerRepo.delete(customerId);
    await warehouseRepo.delete(warehouseId);
    await categoryRepo.delete(categoryId);
    await unitRepo.delete(unitId);
    await userRepo.delete(testUserId);
    await dataSource.destroy();
  }, 60_000);

  it("DAT-02 — sotuv paytidagi tannarx muhrlanadi, keyingi narx o'zgarishi eski sotuvga ta'sir qilmaydi", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DAT02-${SUFFIX}`,
      name: `DAT02 mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 1000,
      sale_price: 2500,
      min_stock: 1,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 100 }));

    const order = await service.create(
      {
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: product.id, quantity: 2 }],
      },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    const itemsAfterCreate = await orderItemRepo.find({ where: { order_id: order.id } });
    expect(itemsAfterCreate).toHaveLength(1);
    // Sotuv paytidagi tannarx (1000) MUHRLANGAN bo'lishi kerak.
    expect(Number(itemsAfterCreate[0]!.purchase_price)).toBe(1000);

    // Mahsulot narxi KEYIN oshadi (masalan zavod narxi oshdi).
    await productRepo.update(product.id, { purchase_price: 9000 });

    // Eski sotuvning COGS snapshoti O'ZGARMAYDI.
    const itemsAfterPriceChange = await orderItemRepo.find({ where: { order_id: order.id } });
    expect(Number(itemsAfterPriceChange[0]!.purchase_price)).toBe(1000);
  });

  it("DAT-02 — BEKOR_QILINGANga o'tishda ham snapshot o'zgarmaydi", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DAT02-CANCEL-${SUFFIX}`,
      name: `DAT02 bekor qilish mahsuloti ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 2000,
      sale_price: 4000,
      min_stock: 1,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 50 }));

    const order = await service.create(
      { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1 }] },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    await productRepo.update(product.id, { purchase_price: 7777 });
    await service.updateStatus(order.id, { status: OrderStatus.BEKOR_QILINGAN }, currentUser);

    const items = await orderItemRepo.find({ where: { order_id: order.id } });
    expect(Number(items[0]!.purchase_price)).toBe(2000);
  });

  it('DAT-03 — 30 PARALLEL create() chaqiruvi: barcha order_number noyob, xato yo\'q', async () => {
    const PARALLEL_COUNT = 30;

    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DAT03-${SUFFIX}`,
      name: `DAT03 mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 500,
      sale_price: 1000,
      min_stock: 1,
    }));
    productIdsToCleanup.push(product.id);
    // Barcha parallel sotuvlar uchun yetarli qoldiq.
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: PARALLEL_COUNT * 2 }));

    const results = await Promise.all(
      Array.from({ length: PARALLEL_COUNT }, () =>
        service.create(
          { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1 }] },
          currentUser,
        ),
      ),
    );

    expect(results).toHaveLength(PARALLEL_COUNT);
    for (const order of results) orderIdsToCleanup.push(order.id);

    const orderNumbers = results.map((o) => o.order_number);
    const uniqueNumbers = new Set(orderNumbers);
    expect(uniqueNumbers.size).toBe(PARALLEL_COUNT);

    // Barchasi joriy yil prefiksiga mos, 6 xonali ketma-ket raqam formatida.
    const year = new Date().getFullYear();
    for (const num of orderNumbers) {
      expect(num).toMatch(new RegExp(`^SOT-${year}-\\d{6}$`));
    }
  }, 60_000);
});

/**
 * RET-01/02/03 (ACCEPTANCE.md, D-bo'lim) — ko'p o'lchov birligi, narx
 * darajalari va qarz limiti/muddati. Xuddi yuqoridagi DAT-02/03 svitasi
 * kabi `OrdersService` to'g'ridan-to'g'ri (`new OrdersService(...)`)
 * haqiqiy `binokor_test` ustida sinaladi.
 */
describe("OrdersService.create — RET-01 (o'lchov birligi) / RET-02 (narx darajalari) / RET-03 (qarz limiti)", () => {
  let dataSource: DataSource;
  let service: OrdersService;
  let orderRepo: Repository<Order>;
  let orderItemRepo: Repository<OrderItem>;
  let productRepo: Repository<Product>;
  let stockRepo: Repository<Stock>;
  let categoryRepo: Repository<Category>;
  let unitRepo: Repository<Unit>;
  let warehouseRepo: Repository<Warehouse>;
  let customerRepo: Repository<Customer>;
  let userRepo: Repository<User>;
  let unitConversionRepo: Repository<UnitConversion>;
  let productPriceRepo: Repository<ProductPrice>;

  let categoryId: number;
  let storeId: number;
  let baseUnitId: number; // "tonna"
  let bagUnitId: number; // "qop" — 1 qop = 0.05 tonna (1 tonna = 20 qop)
  let warehouseId: number;
  let currentUser: AuthUser;
  let testUserId: number;

  const orderIdsToCleanup: number[] = [];
  const productIdsToCleanup: number[] = [];
  const customerIdsToCleanup: number[] = [];

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    storeId = await resolveMainStoreId(dataSource);
    orderRepo = dataSource.getRepository(Order);
    orderItemRepo = dataSource.getRepository(OrderItem);
    productRepo = dataSource.getRepository(Product);
    stockRepo = dataSource.getRepository(Stock);
    categoryRepo = dataSource.getRepository(Category);
    unitRepo = dataSource.getRepository(Unit);
    warehouseRepo = dataSource.getRepository(Warehouse);
    customerRepo = dataSource.getRepository(Customer);
    userRepo = dataSource.getRepository(User);
    unitConversionRepo = dataSource.getRepository(UnitConversion);
    productPriceRepo = dataSource.getRepository(ProductPrice);

    service = new OrdersService(
      orderRepo, orderItemRepo, userRepo, dataSource.getRepository(UserStore), dataSource,
      new AuditLogsService(dataSource.getRepository(AuditLog)), fakeFiscalService(),
    );

    const category = await categoryRepo.save(
      categoryRepo.create({ store_id: storeId, name: `RET0103 kategoriya ${SUFFIX}`, slug: `ret0103-${SUFFIX}` }),
    );
    categoryId = category.id;
    const baseUnit = await unitRepo.save(unitRepo.create({ name: `RET0103 tonna ${SUFFIX}`, short_name: `t${SUFFIX}`.slice(0, 12) }));
    baseUnitId = baseUnit.id;
    const bagUnit = await unitRepo.save(unitRepo.create({ name: `RET0103 qop ${SUFFIX}`, short_name: `q${SUFFIX}`.slice(0, 12) }));
    bagUnitId = bagUnit.id;
    const warehouse = await warehouseRepo.save(warehouseRepo.create({ store_id: storeId, name: `RET0103 ombor ${SUFFIX}` }));
    warehouseId = warehouse.id;

    const user = await userRepo.save(userRepo.create({
      full_name: `RET0103 xodim ${SUFFIX}`,
      email: `ret0103-${SUFFIX}@binokor.uz`,
      password_hash: 'x',
      role: UserRole.SOTUVCHI,
    }));
    testUserId = user.id;
    currentUser = { id: user.id, email: user.email, role: UserRole.SOTUVCHI, storeId };
  }, 60_000);

  afterAll(async () => {
    if (orderIdsToCleanup.length > 0) {
      for (const orderId of orderIdsToCleanup) {
        await orderItemRepo.delete({ order_id: orderId });
        await dataSource.getRepository(Payment).delete({ order_id: orderId });
      }
      await orderRepo.delete(orderIdsToCleanup);
    }
    for (const productId of productIdsToCleanup) {
      await unitConversionRepo.delete({ product_id: productId });
      await productPriceRepo.delete({ product_id: productId });
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await stockRepo.delete({ product_id: productId });
    }
    if (productIdsToCleanup.length > 0) await productRepo.delete(productIdsToCleanup);
    if (customerIdsToCleanup.length > 0) await customerRepo.delete(customerIdsToCleanup);
    await warehouseRepo.delete(warehouseId);
    await categoryRepo.delete(categoryId);
    await unitRepo.delete([baseUnitId, bagUnitId]);
    await userRepo.delete(testUserId);
    await dataSource.destroy();
  }, 60_000);

  async function makeCustomer(opts: Partial<Customer> = {}): Promise<number> {
    const customer = await customerRepo.save(
      customerRepo.create({ store_id: storeId,
        full_name: `RET0103 mijoz ${SUFFIX}-${Math.random().toString(36).slice(2, 6)}`,
        type: CustomerType.JISMONIY,
        ...opts,
      }),
    );
    customerIdsToCleanup.push(customer.id);
    return customer.id;
  }

  it("RET-01 — \"qop\"da sotilgan sement uchun bazaviy (tonna) qoldiq to'g'ri kamayadi", async () => {
    // 1 tonna = 20 qop => 1 qop = 0.05 tonna.
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET01-CEMENT-${SUFFIX}`,
      name: `RET-01 sement ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 400_000,
      sale_price: 500_000, // narx — 1 TONNA uchun
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await unitConversionRepo.save(
      unitConversionRepo.create({ product_id: product.id, unit_id: bagUnitId, factor_to_base: 0.05 }),
    );
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 10 }));

    const customerId = await makeCustomer();
    const order = await service.create(
      {
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: product.id, quantity: 4, unit_id: bagUnitId }],
      },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    const stockRow = await stockRepo.findOne({ where: { product_id: product.id, warehouse_id: warehouseId } });
    // 10 tonna − (4 qop × 0.05) = 9.8 tonna.
    expect(Number(stockRow!.quantity)).toBe(9.8);

    const item = order.items![0]!;
    expect(item.quantity).toBe(4);
    expect(item.unit_id).toBe(bagUnitId);
    // Narx avtomatik: 500_000 (tonna narxi) × 0.05 = 25_000 (1 qop narxi).
    expect(item.unit_price).toBe(25_000);
    expect(item.total_price).toBe(100_000);
  });

  it("RET-01 — konvertatsiyasi yo'q mahsulot (g'isht) hozirgidek bitta birlik bilan ishlaydi (regress yo'q)", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET01-BRICK-${SUFFIX}`,
      name: `RET-01 g'isht ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 900,
      sale_price: 1_200,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 1000 }));

    const customerId = await makeCustomer();
    const order = await service.create(
      { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 300 }] },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    const stockRow = await stockRepo.findOne({ where: { product_id: product.id, warehouse_id: warehouseId } });
    expect(Number(stockRow!.quantity)).toBe(700);
    expect(order.items![0]!.unit_id).toBe(baseUnitId);
  });

  it("RET-01 — mavjud bo'lmagan o'lchov birligi so'ralsa 400 qaytaradi", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET01-NOCONV-${SUFFIX}`,
      name: `RET-01 konvertatsiyasiz ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 100,
      sale_price: 200,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 100 }));

    const customerId = await makeCustomer();
    await expect(
      service.create(
        { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1, unit_id: bagUnitId }] },
        currentUser,
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("RET-02 — mijoz narx toifasiga mos narx avtomatik tanlanadi", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET02-${SUFFIX}`,
      name: `RET-02 mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 30_000,
      sale_price: 50_000, // CHAKANA fallback
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await productPriceRepo.save(
      productPriceRepo.create({ product_id: product.id, price_type: PriceType.ULGURJI, price: 42_000 }),
    );
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 100 }));

    const customerId = await makeCustomer({ price_type: PriceType.ULGURJI });
    const order = await service.create(
      { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 2 }] },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    expect(order.items![0]!.unit_price).toBe(42_000);
  });

  it("RET-02 — toifaga mos narx bo'lmasa sale_price fallback qiladi (xato bermaydi)", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET02-FALLBACK-${SUFFIX}`,
      name: `RET-02 fallback mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 10_000,
      sale_price: 18_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    // Faqat CHAKANA narxi bor — ULGURJI yozuvi YO'Q.
    await productPriceRepo.save(
      productPriceRepo.create({ product_id: product.id, price_type: PriceType.CHAKANA, price: 18_000 }),
    );
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 50 }));

    const customerId = await makeCustomer({ price_type: PriceType.ULGURJI });
    const order = await service.create(
      { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1 }] },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    expect(order.items![0]!.unit_price).toBe(18_000);
  });

  it('RET-03 — qarz limitini oshiradigan to\'liq nasiya sotuv 409 bilan rad etiladi (tranzaksiya bekor)', async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET03-LIMIT-${SUFFIX}`,
      name: `RET-03 limit mahsuloti ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 50_000,
      sale_price: 80_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 100 }));

    const customerId = await makeCustomer({ debt_limit: 100_000 });

    await expect(
      service.create(
        { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 2 }] }, // 160_000 > 100_000 limit, to'lovsiz
        currentUser,
      ),
    ).rejects.toMatchObject({ status: 409 });

    // Tranzaksiya TO'LIQ bekor bo'lgan — qoldiq o'zgarmagan, sotuv yozilmagan.
    const stockRow = await stockRepo.findOne({ where: { product_id: product.id, warehouse_id: warehouseId } });
    expect(Number(stockRow!.quantity)).toBe(100);
    const orders = await orderRepo.find({ where: { customer_id: customerId } });
    expect(orders).toHaveLength(0);
  });

  it("RET-03 — qisman to'lovli sotuvda kredit qism limitdan past bo'lsa muvaffaqiyatli", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET03-PARTIAL-${SUFFIX}`,
      name: `RET-03 qisman mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 50_000,
      sale_price: 80_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 100 }));

    const customerId = await makeCustomer({ debt_limit: 100_000 });

    // Jami 160_000, 100_000 to'langan => kredit qism FAQAT 60_000 (<= 100_000 limit).
    const order = await service.create(
      {
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: product.id, quantity: 2 }],
        payment: { amount: 100_000, method: 'NAQD' as never },
      },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    expect(order.payment_status).toBe('QISMAN');
    expect(order.due_date).not.toBeNull();
  });

  it("RET-03 — muddati o'tgan TO'LIQ nasiya (paid_amount=0) sotuvi bor mijozga yangi nasiya bloklanadi", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET03-OVERDUE-${SUFFIX}`,
      name: `RET-03 muddati o'tgan mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 10_000,
      sale_price: 20_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 100 }));

    // debt_limit=0 (limitsiz) — faqat MUDDAT bloklashini sinaymiz, limitni emas.
    const customerId = await makeCustomer({ default_payment_days: 1 });

    const oldOrder = await service.create(
      { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1 }] },
      currentUser,
    );
    orderIdsToCleanup.push(oldOrder.id);

    // due_date ni "kecha" ga surib, muddati o'tgan holatni simulyatsiya qilamiz.
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    await orderRepo.update(oldOrder.id, { due_date: yesterday });

    await expect(
      service.create(
        { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1 }] },
        currentUser,
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("RET-03 — muddati o'tgan bo'lsa ham QISMAN to'langan eski sotuv yangi nasiyani bloklamaydi", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET03-OVP-${SUFFIX}`,
      name: `RET-03 muddati o'tgan qisman mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 10_000,
      sale_price: 20_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 100 }));

    const customerId = await makeCustomer({ default_payment_days: 1 });

    const oldOrder = await service.create(
      {
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: product.id, quantity: 1 }],
        payment: { amount: 5_000, method: 'NAQD' as never },
      },
      currentUser,
    );
    orderIdsToCleanup.push(oldOrder.id);

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    await orderRepo.update(oldOrder.id, { due_date: yesterday });

    const newOrder = await service.create(
      { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1 }] },
      currentUser,
    );
    orderIdsToCleanup.push(newOrder.id);
    expect(newOrder.id).toBeDefined();
  });

  /**
   * NACHALNIK KO'RIGI — RET-03 eng muhim topilma: `customer.debt` ni
   * tranzaksiya boshida oddiy `findOne` bilan o'qish POYGA HOLATIGA olib
   * kelardi. Ikki (yoki undan ko'p) parallel `create()` chaqiruvi bir xil
   * mijozning ESKI (hali yangilanmagan) `debt` qiymatini o'qib, HAR BIRI
   * alohida limit tekshiruvidan muvaffaqiyatli o'tardi — lekin YIG'INDISI
   * limitdan baribir oshib ketardi. Haqiqiy sinov (tuzatishdan OLDIN): 10
   * parallel nasiya (har biri 30_000, limit 100_000) — HAMMASI 201 bilan
   * o'tgan, jami qarz 300_000 (limitning 3 barobari). Tuzatish: `customer`
   * qatori `pessimistic_write` bilan qulflanadi (`Stock` qatori qanday
   * qulflanishi bilan BIR XIL naqsh) — endi parallel tranzaksiyalar
   * ketma-ket (serial) bajariladi va ikkinchisi ALLAQACHON yangilangan
   * `debt`ni ko'radi.
   */
  it("RET-03 — POYGA HOLATI: 10 PARALLEL nasiya sotuv, jami qarz limitdan OSHMAYDI", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET03-RACE-${SUFFIX}`,
      name: `RET-03 poyga mahsuloti ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 10_000,
      sale_price: 30_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 1000 }));

    const customerId = await makeCustomer({ debt_limit: 100_000 });
    const PARALLEL = 10;

    const results = await Promise.allSettled(
      Array.from({ length: PARALLEL }, () =>
        service.create(
          { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1 }] },
          currentUser,
        ),
      ),
    );

    const fulfilled = results.filter(
      (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof service.create>>> => r.status === 'fulfilled',
    );
    for (const r of fulfilled) orderIdsToCleanup.push(r.value.id);
    const rejected = results.filter((r) => r.status === 'rejected');

    // 30_000 narxda limit 100_000ga faqat 3 ta sotuv sig'adi (90_000 <= 100_000,
    // 4-si 120_000 > 100_000).
    expect(fulfilled.length).toBe(3);
    expect(rejected.length).toBe(7);

    const orders = await orderRepo.find({ where: { customer_id: customerId } });
    const totalCredit = orders.reduce((sum, o) => sum + Number(o.total_amount) - Number(o.paid_amount), 0);
    expect(totalCredit).toBeLessThanOrEqual(100_000);

    const customerAfter = await customerRepo.findOne({ where: { id: customerId } });
    expect(Number(customerAfter!.debt)).toBe(90_000);
  }, 60_000);

  /**
   * NACHALNIK KO'RIGI — `addPayment()` ham xuddi `create()`dagi kabi
   * qulflashsiz edi: `order` oddiy `findOne` bilan o'qilib, "to'lov
   * qoldiqdan ko'p emas" tekshiruvi ESKI `paid_amount`ga nisbatan
   * bajarilardi. Haqiqiy sinov (tuzatishdan OLDIN): bitta 100_000 so'mlik
   * sotuvga 5 PARALLEL 60_000 so'mlik to'lov — faqat BITTASI sig'ishi
   * kerak bo'lsa ham, barchasi muvaffaqiyatli o'tib, `paid_amount`
   * `total_amount`dan 3 barobar oshib ketgan. Tuzatish — `order` qatori
   * `pessimistic_write` bilan qulflanadi.
   */
  it("addPayment — POYGA HOLATI: 5 PARALLEL to'lov, faqat BITTASI sig'adi, paid_amount <= total_amount", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET-PAY-RACE-${SUFFIX}`,
      name: `to'lov poyga mahsuloti ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 10_000,
      sale_price: 100_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 10 }));

    const customerId = await makeCustomer();
    const order = await service.create(
      { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1 }] },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    // total_amount=100_000, paid_amount=0 — har biri 60_000, faqat 1 tasi sig'adi.
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        service.addPayment(order.id, { amount: 60_000, method: 'NAQD' as never }, currentUser),
      ),
    );
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    expect(fulfilled.length).toBe(1);

    const finalOrder = await orderRepo.findOne({ where: { id: order.id } });
    expect(Number(finalOrder!.paid_amount)).toBe(60_000);
    expect(Number(finalOrder!.paid_amount)).toBeLessThanOrEqual(Number(finalOrder!.total_amount));
  }, 60_000);

  /**
   * NACHALNIK KO'RIGI — RET-08 IDEMPOTENTLIK: `updateStatus()` ham
   * qulflashsiz edi. Bitta sotuvni bekor qilish so'rovi parallel bir nechta
   * marta kelsa (tugma ikki marta bosilishi, tarmoq qayta urinishi), har
   * biri `order.status !== BEKOR_QILINGAN` tekshiruvidan muvaffaqiyatli
   * o'tib, qoldiqni QAYTA-QAYTA omborga qaytarardi va HAR BIRI alohida
   * `QAYTARISH` yozuvi yaratardi. Haqiqiy sinov (tuzatishdan OLDIN): 5
   * parallel bekor qilish — hammasi 200 bilan o'tgan, qoldiq 5 marta
   * (noto'g'ri) qaytgan va 5 ta QAYTARISH yozuvi yaratilgan (kassadan 5
   * marta pul "qaytarilgan"). Tuzatish — `order` qatori `pessimistic_write`
   * bilan qulflanadi.
   */
  it('updateStatus(BEKOR_QILINGAN) — POYGA HOLATI: 5 PARALLEL bekor qilish, faqat 1 marta bajariladi', async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `RET-CANCEL-RACE-${SUFFIX}`,
      name: `bekor qilish poyga mahsuloti ${SUFFIX}`,
      category_id: categoryId,
      unit_id: baseUnitId,
      base_unit_id: baseUnitId,
      purchase_price: 10_000,
      sale_price: 50_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 100 }));

    const customerId = await makeCustomer();
    const order = await service.create(
      {
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: product.id, quantity: 1 }],
        payment: { amount: 50_000, method: 'NAQD' as never },
      },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        service.updateStatus(order.id, { status: OrderStatus.BEKOR_QILINGAN }, currentUser),
      ),
    );
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    expect(fulfilled.length).toBe(1);

    const stockAfter = await stockRepo.findOne({ where: { product_id: product.id, warehouse_id: warehouseId } });
    expect(Number(stockAfter!.quantity)).toBe(100); // 99 (sotuvdan keyin) + 1 (bitta qaytarilgan)

    const refunds = await dataSource.getRepository(Payment).find({
      where: { order_id: order.id, type: PaymentType.QAYTARISH },
    });
    expect(refunds).toHaveLength(1);
  }, 60_000);
});


/**
 * DE-FIX band 3/4 (D/E-bo'lim soha mutaxassisi qabul auditi) — kassir narx
 * override'i audit izi (RET-02/SYS-02) va qarz limiti bir martalik
 * override'i (RET-03). Xuddi yuqoridagi svitalar kabi `OrdersService`
 * to'g'ridan-to'g'ri (`new OrdersService(...)`) haqiqiy `binokor_test`
 * ustida sinaladi.
 */
describe('OrdersService.create — DE-FIX band 3 (PRICE_OVERRIDE audit) / band 4 (DEBT_LIMIT_OVERRIDE)', () => {
  let dataSource: DataSource;
  let service: OrdersService;
  let orderRepo: Repository<Order>;
  let orderItemRepo: Repository<OrderItem>;
  let productRepo: Repository<Product>;
  let stockRepo: Repository<Stock>;
  let categoryRepo: Repository<Category>;
  let unitRepo: Repository<Unit>;
  let warehouseRepo: Repository<Warehouse>;
  let customerRepo: Repository<Customer>;
  let userRepo: Repository<User>;
  let auditLogRepo: Repository<AuditLog>;

  let categoryId: number;
  let storeId: number;
  let unitId: number;
  let warehouseId: number;
  let sotuvchiUser: AuthUser;
  let adminUser: AuthUser;
  const userIdsToCleanup: number[] = [];

  const orderIdsToCleanup: number[] = [];
  const productIdsToCleanup: number[] = [];
  const customerIdsToCleanup: number[] = [];

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    storeId = await resolveMainStoreId(dataSource);
    orderRepo = dataSource.getRepository(Order);
    orderItemRepo = dataSource.getRepository(OrderItem);
    productRepo = dataSource.getRepository(Product);
    stockRepo = dataSource.getRepository(Stock);
    categoryRepo = dataSource.getRepository(Category);
    unitRepo = dataSource.getRepository(Unit);
    warehouseRepo = dataSource.getRepository(Warehouse);
    customerRepo = dataSource.getRepository(Customer);
    userRepo = dataSource.getRepository(User);
    auditLogRepo = dataSource.getRepository(AuditLog);

    service = new OrdersService(
      orderRepo, orderItemRepo, userRepo, dataSource.getRepository(UserStore), dataSource,
      new AuditLogsService(auditLogRepo), fakeFiscalService(),
    );

    const category = await categoryRepo.save(
      categoryRepo.create({ store_id: storeId, name: `DEFIX34 kategoriya ${SUFFIX}`, slug: `defix34-${SUFFIX}` }),
    );
    categoryId = category.id;
    const unit = await unitRepo.save(unitRepo.create({ name: `DEFIX34 birlik ${SUFFIX}`, short_name: `u${SUFFIX}`.slice(0, 12) }));
    unitId = unit.id;
    const warehouse = await warehouseRepo.save(warehouseRepo.create({ store_id: storeId, name: `DEFIX34 ombor ${SUFFIX}` }));
    warehouseId = warehouse.id;

    const sotuvchi = await userRepo.save(userRepo.create({
      full_name: `DEFIX34 sotuvchi ${SUFFIX}`,
      email: `defix34-sotuvchi-${SUFFIX}@binokor.uz`,
      password_hash: 'x',
      role: UserRole.SOTUVCHI,
    }));
    userIdsToCleanup.push(sotuvchi.id);
    sotuvchiUser = { id: sotuvchi.id, email: sotuvchi.email, role: UserRole.SOTUVCHI, storeId };

    const admin = await userRepo.save(userRepo.create({
      full_name: `DEFIX34 admin ${SUFFIX}`,
      email: `defix34-admin-${SUFFIX}@binokor.uz`,
      password_hash: 'x',
      role: UserRole.ADMIN,
    }));
    userIdsToCleanup.push(admin.id);
    adminUser = { id: admin.id, email: admin.email, role: UserRole.ADMIN, storeId };
  }, 60_000);

  afterAll(async () => {
    if (orderIdsToCleanup.length > 0) {
      await auditLogRepo.delete({ entity: 'orders', entity_id: In(orderIdsToCleanup.map(String)) });
      for (const orderId of orderIdsToCleanup) {
        await orderItemRepo.delete({ order_id: orderId });
        await dataSource.getRepository(Payment).delete({ order_id: orderId });
      }
      await orderRepo.delete(orderIdsToCleanup);
    }
    for (const productId of productIdsToCleanup) {
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await stockRepo.delete({ product_id: productId });
    }
    if (productIdsToCleanup.length > 0) await productRepo.delete(productIdsToCleanup);
    if (customerIdsToCleanup.length > 0) await customerRepo.delete(customerIdsToCleanup);
    await warehouseRepo.delete(warehouseId);
    await categoryRepo.delete(categoryId);
    await unitRepo.delete(unitId);
    await userRepo.delete(userIdsToCleanup);
    await dataSource.destroy();
  }, 60_000);

  async function makeCustomer(opts: Partial<Customer> = {}): Promise<number> {
    const customer = await customerRepo.save(
      customerRepo.create({ store_id: storeId,
        full_name: `DEFIX34 mijoz ${SUFFIX}-${Math.random().toString(36).slice(2, 6)}`,
        type: CustomerType.JISMONIY,
        ...opts,
      }),
    );
    customerIdsToCleanup.push(customer.id);
    return customer.id;
  }

  it("DE-FIX band 3 — kassir standart narxdan FARQLI narx kiritsa, order_items.list_price standart narxni saqlaydi va PRICE_OVERRIDE audit yozuvi yaratiladi", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DEFIX3-OV-${SUFFIX}`,
      name: `DE-FIX band 3 mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 20_000,
      sale_price: 50_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 10 }));

    const customerId = await makeCustomer();
    const order = await service.create(
      {
        customer_id: customerId,
        warehouse_id: warehouseId,
        // Kassir standart narx (50_000) o'rniga 40_000 kiritdi ("tanishga chegirma").
        items: [{ product_id: product.id, quantity: 1, unit_price: 40_000 }],
      },
      sotuvchiUser,
    );
    orderIdsToCleanup.push(order.id);

    const item = order.items![0]!;
    expect(item.unit_price).toBe(40_000);
    expect(item.list_price).toBe(50_000);

    const audit = await auditLogRepo.findOne({
      where: { action: 'PRICE_OVERRIDE', entity: 'orders', entity_id: String(order.id) },
    });
    expect(audit).not.toBeNull();
    expect(audit!.user_id).toBe(sotuvchiUser.id);
    expect((audit!.old_value as { items: { list_price: number }[] }).items[0]!.list_price).toBe(50_000);
    expect((audit!.new_value as { items: { unit_price: number }[] }).items[0]!.unit_price).toBe(40_000);
  });

  it("DE-FIX band 3 — narx o'zgartirilmaganda list_price === unit_price va PRICE_OVERRIDE yozuvi YARATILMAYDI", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DEFIX3-NOOV-${SUFFIX}`,
      name: `DE-FIX band 3 (o'zgarmagan) mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 10_000,
      sale_price: 25_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 10 }));

    const customerId = await makeCustomer();
    // unit_price UMUMAN berilmagan — standart narx avtomatik qo'llaniladi.
    const order = await service.create(
      { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1 }] },
      sotuvchiUser,
    );
    orderIdsToCleanup.push(order.id);

    const item = order.items![0]!;
    expect(item.unit_price).toBe(25_000);
    expect(item.list_price).toBe(25_000);

    const audit = await auditLogRepo.findOne({
      where: { action: 'PRICE_OVERRIDE', entity: 'orders', entity_id: String(order.id) },
    });
    expect(audit).toBeNull();
  });

  it('DE-FIX band 4 — SOTUVCHI allow_over_limit yuborsa E\'TIBORSIZ qoldiriladi, limit oshgan sotuv baribir 409', async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DEFIX4-SOTUVCHI-${SUFFIX}`,
      name: `DE-FIX band 4 (SOTUVCHI) mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 50_000,
      sale_price: 80_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 10 }));

    const customerId = await makeCustomer({ debt_limit: 100_000 });

    await expect(
      service.create(
        {
          customer_id: customerId,
          warehouse_id: warehouseId,
          items: [{ product_id: product.id, quantity: 2 }], // 160_000 > 100_000
          allow_over_limit: true,
        },
        sotuvchiUser,
      ),
    ).rejects.toMatchObject({ status: 409 });

    const orders = await orderRepo.find({ where: { customer_id: customerId } });
    expect(orders).toHaveLength(0);
  });

  it("DE-FIX band 4 — ADMIN allow_over_limit bilan limitdan oshgan sotuvni o'tkazadi, customer.debt_limit O'ZGARMAYDI, audit yozuvi yaratiladi", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DEFIX4-ADMIN-${SUFFIX}`,
      name: `DE-FIX band 4 (ADMIN) mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 50_000,
      sale_price: 80_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 10 }));

    const customerId = await makeCustomer({ debt_limit: 100_000 });

    const order = await service.create(
      {
        customer_id: customerId,
        warehouse_id: warehouseId,
        items: [{ product_id: product.id, quantity: 2 }], // 160_000 > 100_000, lekin ADMIN override beradi
        allow_over_limit: true,
      },
      adminUser,
    );
    orderIdsToCleanup.push(order.id);
    expect(order.id).toBeDefined();

    const customerAfter = await customerRepo.findOne({ where: { id: customerId } });
    // Mijozning DOIMIY qarz limiti O'ZGARMAGAN — faqat shu BITTA sotuvga ruxsat berildi.
    expect(Number(customerAfter!.debt_limit)).toBe(100_000);
    expect(Number(customerAfter!.debt)).toBe(160_000);

    const audit = await auditLogRepo.findOne({
      where: { action: 'DEBT_LIMIT_OVERRIDE', entity: 'orders', entity_id: String(order.id) },
    });
    expect(audit).not.toBeNull();
    expect(audit!.user_id).toBe(adminUser.id);
    expect((audit!.old_value as { debt_limit: number }).debt_limit).toBe(100_000);
    expect((audit!.new_value as { debt_after: number }).debt_after).toBe(160_000);
  });

  it("DE-FIX band 4 — allow_over_limit bo'lmasa ADMIN uchun ham oddiy 409 (regress yo'q)", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DEFIX4-NOFLAG-${SUFFIX}`,
      name: `DE-FIX band 4 (flag yo'q) mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 50_000,
      sale_price: 80_000,
      min_stock: 0,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 10 }));

    const customerId = await makeCustomer({ debt_limit: 100_000 });

    await expect(
      service.create(
        { customer_id: customerId, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 2 }] },
        adminUser,
      ),
    ).rejects.toMatchObject({ status: 409 });
  });
});

/**
 * DE-FIX band 2 (D/E-bo'lim soha mutaxassisi qabul auditi, RET-02/POS-04) —
 * mijoz narx toifasi QQS rejimini belgilaydi (`resolvePriceIncludesVat`),
 * `OrdersService.create()` darajasida (service-level, `vat.util.spec.ts`
 * pure-funksiya testi va `test/fiscal.e2e-spec.ts` HTTP darajasidagi
 * tekshiruvini TO'LDIRADI — uchtasi BIR XIL xulosaga kelishi SHART).
 */
describe('OrdersService.create — DE-FIX band 2 (mijoz turiga qarab QQS rejimi)', () => {
  let dataSource: DataSource;
  let service: OrdersService;
  let orderRepo: Repository<Order>;
  let orderItemRepo: Repository<OrderItem>;
  let productRepo: Repository<Product>;
  let stockRepo: Repository<Stock>;
  let categoryRepo: Repository<Category>;
  let unitRepo: Repository<Unit>;
  let warehouseRepo: Repository<Warehouse>;
  let customerRepo: Repository<Customer>;
  let userRepo: Repository<User>;

  let categoryId: number;
  let storeId: number;
  let unitId: number;
  let warehouseId: number;
  let currentUser: AuthUser;
  let testUserId: number;

  const orderIdsToCleanup: number[] = [];
  const productIdsToCleanup: number[] = [];
  const customerIdsToCleanup: number[] = [];

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    storeId = await resolveMainStoreId(dataSource);
    orderRepo = dataSource.getRepository(Order);
    orderItemRepo = dataSource.getRepository(OrderItem);
    productRepo = dataSource.getRepository(Product);
    stockRepo = dataSource.getRepository(Stock);
    categoryRepo = dataSource.getRepository(Category);
    unitRepo = dataSource.getRepository(Unit);
    warehouseRepo = dataSource.getRepository(Warehouse);
    customerRepo = dataSource.getRepository(Customer);
    userRepo = dataSource.getRepository(User);

    service = new OrdersService(
      orderRepo, orderItemRepo, userRepo, dataSource.getRepository(UserStore), dataSource,
      new AuditLogsService(dataSource.getRepository(AuditLog)), fakeFiscalService(),
    );

    const category = await categoryRepo.save(
      categoryRepo.create({ store_id: storeId, name: `DEFIX2 kategoriya ${SUFFIX}`, slug: `defix2-${SUFFIX}` }),
    );
    categoryId = category.id;
    const unit = await unitRepo.save(unitRepo.create({ name: `DEFIX2 birlik ${SUFFIX}`, short_name: `d2${SUFFIX}`.slice(0, 12) }));
    unitId = unit.id;
    const warehouse = await warehouseRepo.save(warehouseRepo.create({ store_id: storeId, name: `DEFIX2 ombor ${SUFFIX}` }));
    warehouseId = warehouse.id;

    const user = await userRepo.save(userRepo.create({
      full_name: `DEFIX2 xodim ${SUFFIX}`,
      email: `defix2-${SUFFIX}@binokor.uz`,
      password_hash: 'x',
      role: UserRole.SOTUVCHI,
    }));
    testUserId = user.id;
    currentUser = { id: user.id, email: user.email, role: UserRole.SOTUVCHI, storeId };
  }, 60_000);

  afterAll(async () => {
    if (orderIdsToCleanup.length > 0) {
      for (const orderId of orderIdsToCleanup) {
        await orderItemRepo.delete({ order_id: orderId });
        await dataSource.getRepository(Payment).delete({ order_id: orderId });
      }
      await orderRepo.delete(orderIdsToCleanup);
    }
    for (const productId of productIdsToCleanup) {
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await stockRepo.delete({ product_id: productId });
    }
    if (productIdsToCleanup.length > 0) await productRepo.delete(productIdsToCleanup);
    if (customerIdsToCleanup.length > 0) await customerRepo.delete(customerIdsToCleanup);
    await warehouseRepo.delete(warehouseId);
    await categoryRepo.delete(categoryId);
    await unitRepo.delete(unitId);
    await userRepo.delete(testUserId);
    await dataSource.destroy();
  }, 60_000);

  it("ULGURJI mijoz — mahsulot price_includes_vat=true bo'lsa ham QQS narxga USTIDAN qo'shiladi", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DEFIX2-ULGURJI-${SUFFIX}`,
      name: `DE-FIX band 2 (ULGURJI) mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 40_000,
      sale_price: 100_000,
      min_stock: 0,
      vat_percent: 12,
      price_includes_vat: true,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 10 }));

    const customer = await customerRepo.save(customerRepo.create({ store_id: storeId,
      full_name: `DEFIX2 ulgurji mijoz ${SUFFIX}`,
      type: CustomerType.YURIDIK,
      price_type: PriceType.ULGURJI,
    }));
    customerIdsToCleanup.push(customer.id);

    const order = await service.create(
      { customer_id: customer.id, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1, unit_price: 100_000 }] },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    expect(order.items![0]!.vat_amount).toBe(12_000);
    expect(order.items![0]!.total_price).toBe(112_000);
    expect(order.total_amount).toBe(112_000);
  });

  it("CHAKANA mijoz — xatti-harakat O'ZGARMAYDI (regress yo'q): bir xil mahsulot QQS ICHIDAN hisoblanadi", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DEFIX2-CHAKANA-${SUFFIX}`,
      name: `DE-FIX band 2 (CHAKANA) mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 40_000,
      sale_price: 100_000,
      min_stock: 0,
      vat_percent: 12,
      price_includes_vat: true,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 10 }));

    const customer = await customerRepo.save(customerRepo.create({ store_id: storeId,
      full_name: `DEFIX2 chakana mijoz ${SUFFIX}`,
      type: CustomerType.JISMONIY,
      price_type: PriceType.CHAKANA,
    }));
    customerIdsToCleanup.push(customer.id);

    const order = await service.create(
      { customer_id: customer.id, warehouse_id: warehouseId, items: [{ product_id: product.id, quantity: 1, unit_price: 100_000 }] },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    expect(order.items![0]!.total_price).toBe(100_000);
    expect(order.total_amount).toBe(100_000);
  });

  it("chegirma bilan ULGURJI sotuvda QQS proratsiyasi saqlanadi (E ko'rigida tuzatilgan mantiq buzilmagan)", async () => {
    const product = await productRepo.save(productRepo.create({ store_id: storeId,
      sku: `DEFIX2-DISC-${SUFFIX}`,
      name: `DE-FIX band 2 (chegirma) mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 40_000,
      sale_price: 100_000,
      min_stock: 0,
      vat_percent: 12,
      price_includes_vat: true,
    }));
    productIdsToCleanup.push(product.id);
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseId, quantity: 10 }));

    const customer = await customerRepo.save(customerRepo.create({ store_id: storeId,
      full_name: `DEFIX2 ulgurji chegirma mijoz ${SUFFIX}`,
      type: CustomerType.YURIDIK,
      price_type: PriceType.ULGURJI,
    }));
    customerIdsToCleanup.push(customer.id);

    // Subtotal (QQS ustidan): 112_000. Chegirma 11_200 -> total 100_800.
    // Nisbat = 100_800/112_000 = 0.9. rawVat = 12_000 -> vat_total = 10_800.
    const order = await service.create(
      {
        customer_id: customer.id,
        warehouse_id: warehouseId,
        items: [{ product_id: product.id, quantity: 1, unit_price: 100_000 }],
        discount: 11_200,
      },
      currentUser,
    );
    orderIdsToCleanup.push(order.id);

    expect(order.total_amount).toBe(100_800);
    expect(order.vat_total).toBe(10_800);
  });
});
