/**
 * DAT-01 (ACCEPTANCE.md, C-bo'lim) — `StockService.summary()` ilgari
 * `warehouseRepo.find()`/`productRepo.find()`/`stockRepo.find()` orqali
 * BUTUN jadvallarni xotiraga tortib, ichma-ich `Array.find`/`filter` bilan
 * O(N×M) hisoblardi. Endi hisob-kitob ikkita agregatsion SQL ga ko'chirilgan
 * (`GROUP BY warehouse_id` + `JOIN products`).
 *
 * Bu fayl haqiqiy `binokor_test` bazasiga ulanadi (standalone `DataSource`,
 * `createTestDataSource()` — har doim `binokor_test`ga qattiq yozilgan,
 * `process.env.DB_NAME`ga qaramaydi, shuning uchun `npm test` real
 * `binokor_db`ni HECH QACHON bulg'amaydi).
 *
 * Ikki test turi:
 *  1) "Oracle" — eski (tasdiqlangan, `stock-level.util.spec.ts`da sinalgan)
 *     sof funksiyalar + naiv JS agregatsiya bilan hisoblangan natija YANGI
 *     SQL natijasi bilan AYNAN bir xil bo'lishi kerak.
 *  2) Performance-smoke — 500+ mahsulotli fixture'da javob vaqti 200ms dan
 *     oshmasligi kerak (PROBLEM_FIX_27_10_2026.md DAT-01 — eski yechim 20-30s,
 *     yangisi "4 millisekund" deb hujjatlashtirilgan).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import {
  Category, Product, Stock, Store, Unit, User, UserRole, Warehouse,
} from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import { productStockLevel, warehouseStockLevel, type StockLevel } from '../../common/index.js';
import { createTestDataSource } from '../../../test/helpers/test-datasource.js';
import { StockService } from './stock.service.js';
import { StockQueryDto } from './dto/stock-query.dto.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** MT-01 — "Asosiy do'kon"ning ID'si QATTIQ KODLANMAYDI (MT-08). */
async function resolveMainStoreId(dataSource: DataSource): Promise<number> {
  const store = await dataSource.getRepository(Store).findOneBy({ name: "Asosiy do'kon" });
  if (!store) throw new Error("\"Asosiy do'kon\" topilmadi — 26-stores-and-tenancy.sql qo'llanganmi?");
  return store.id;
}

function fakeUser(role: UserRole, storeId: number): AuthUser {
  return { id: 0, email: '', role, storeId };
}

/**
 * "Oracle" — `StockService.summary()`ning ESKI (DAT-01dan oldingi) JS
 * algoritmi bilan AYNAN bir xil mantiq, lekin endi tasdiqlangan sof
 * funksiyalardan (`warehouseStockLevel`/`productStockLevel`) foydalanadi.
 * Butun jadvalni xotiraga tortib, ichma-ich filter/find bilan hisoblaydi —
 * ataylab "yomon" algoritm, faqat TO'G'RILIGI tasdiqlangan.
 */
async function computeOracleSummary(
  warehouseRepo: Repository<Warehouse>,
  productRepo: Repository<Product>,
  stockRepo: Repository<Stock>,
  storeId: number,
) {
  const warehouses = await warehouseRepo.find({ where: { store_id: storeId }, order: { id: 'ASC' } });
  const products = await productRepo.find({ where: { store_id: storeId } });
  const stockRows = await stockRepo.find({ where: { store_id: storeId } });

  const warehouseSummaries = warehouses.map((warehouse) => {
    const rows = stockRows.filter((s) => s.warehouse_id === warehouse.id);
    const value = rows.reduce((sum, row) => {
      const product = products.find((p) => p.id === row.product_id);
      return sum + row.quantity * (product?.purchase_price ?? 0);
    }, 0);
    return {
      warehouse_id: warehouse.id,
      name: warehouse.name,
      address: warehouse.address,
      product_count: rows.filter((row) => row.quantity > 0).length,
      value,
    };
  });

  const levels = products.reduce<Record<StockLevel, number>>(
    (acc, product) => {
      const quantities = stockRows
        .filter((s) => s.product_id === product.id)
        .map((s) => s.quantity);
      const level = productStockLevel(quantities, product.min_stock);
      acc[level] += 1;
      return acc;
    },
    { KRITIK: 0, KAM: 0, YETARLI: 0 },
  );

  // `warehouseId` bilan filtrlangan daraja hisobi — chekka holat.
  const warehouseFilterTarget = warehouses[0];
  const levelsForWarehouse = warehouseFilterTarget
    ? products.reduce<Record<StockLevel, number>>(
        (acc, product) => {
          const quantity = stockRows.find(
            (s) => s.product_id === product.id && s.warehouse_id === warehouseFilterTarget.id,
          )?.quantity ?? 0;
          const level = warehouseStockLevel(quantity, product.min_stock);
          acc[level] += 1;
          return acc;
        },
        { KRITIK: 0, KAM: 0, YETARLI: 0 },
      )
    : null;

  return {
    warehouses: warehouseSummaries,
    total_value: warehouseSummaries.reduce((sum, w) => sum + w.value, 0),
    product_count: products.length,
    levels,
    levelsForWarehouse,
    warehouseFilterTargetId: warehouseFilterTarget?.id,
  };
}

/**
 * Oracle va haqiqiy `service.summary()`ni BITTA `REPEATABLE READ`
 * tranzaksiya ichida chaqiradi — shunda ikkisi AYNAN bir xil DB
 * snapshotini ko'radi. Buning kerakligi sababi: `npm test` butun
 * svitasi boshqa `*.service.spec.ts` fayllarini PARALLEL yuritadi (vitest
 * worker pool), ular esa BIR XIL `binokor_test` bazasidagi `products`/
 * `stock` jadvallarini bir vaqtda o'zgartiradi. Agar oracle va servis
 * ikki ALOHIDA (tranzaksiyasiz) so'rov to'plami bo'lsa, ular orasidagi
 * millisekundlik oyada boshqa fayl yangi mahsulot qo'shib/o'chirib
 * qo'ysa, GLOBAL (`product_count`/`levels`/`total_value`) taqqoslash
 * flaky (vaqti-vaqti bilan yiqiladigan) bo'lib qolardi — bu SHU SABABDAN
 * ilgari kuzatilgan nomuvofiqlikning aniq ildizi edi.
 */
async function runIsolated<T>(
  dataSource: DataSource,
  fn: (ctx: {
    warehouseRepo: Repository<Warehouse>;
    productRepo: Repository<Product>;
    stockRepo: Repository<Stock>;
    service: StockService;
  }) => Promise<T>,
): Promise<T> {
  return dataSource.transaction('REPEATABLE READ', async (manager) => {
    const scopedWarehouseRepo = manager.getRepository(Warehouse);
    const scopedProductRepo = manager.getRepository(Product);
    const scopedStockRepo = manager.getRepository(Stock);
    const scopedService = new StockService(scopedStockRepo, scopedProductRepo, scopedWarehouseRepo);
    return fn({
      warehouseRepo: scopedWarehouseRepo,
      productRepo: scopedProductRepo,
      stockRepo: scopedStockRepo,
      service: scopedService,
    });
  });
}

describe('StockService.summary — DAT-01 (SQL vs oracle)', () => {
  let dataSource: DataSource;
  let service: StockService;
  let warehouseRepo: Repository<Warehouse>;
  let productRepo: Repository<Product>;
  let stockRepo: Repository<Stock>;
  let categoryRepo: Repository<Category>;
  let unitRepo: Repository<Unit>;

  let categoryId: number;
  let storeId: number;
  let unitId: number;
  let warehouseIds: number[] = [];
  let productIds: number[] = [];

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    storeId = await resolveMainStoreId(dataSource);
    warehouseRepo = dataSource.getRepository(Warehouse);
    productRepo = dataSource.getRepository(Product);
    stockRepo = dataSource.getRepository(Stock);
    categoryRepo = dataSource.getRepository(Category);
    unitRepo = dataSource.getRepository(Unit);
    // DI konteyneri ishlatilmaydi — xizmat to'g'ridan-to'g'ri quriladi.
    service = new StockService(stockRepo, productRepo, warehouseRepo);

    const category = await categoryRepo.save(
      categoryRepo.create({ store_id: storeId, name: `DAT01 kategoriya ${SUFFIX}`, slug: `dat01-${SUFFIX}` }),
    );
    categoryId = category.id;
    const unit = await unitRepo.save(unitRepo.create({ name: `DAT01 birlik ${SUFFIX}`, short_name: `d${SUFFIX}`.slice(0, 12) }));
    unitId = unit.id;

    const warehouses = await warehouseRepo.save([
      warehouseRepo.create({ store_id: storeId, name: `DAT01 ombor A ${SUFFIX}` }),
      warehouseRepo.create({ store_id: storeId, name: `DAT01 ombor B ${SUFFIX}` }),
      warehouseRepo.create({ store_id: storeId, name: `DAT01 ombor C ${SUFFIX}` }),
    ]);
    warehouseIds = warehouses.map((w) => w.id);

    // 30 mahsulot — turli purchase_price/min_stock, qoldiqlar HAR XIL
    // darajani (KRITIK/KAM/YETARLI) qamrab oladi, ba'zi mahsulotlar ba'zi
    // omborlarda qoldiqsiz (stock qatori yo'q — "bo'sh stock" chekka holati).
    const PRODUCT_COUNT = 30;
    const products = await productRepo.save(
      Array.from({ length: PRODUCT_COUNT }, (_, i) =>
        productRepo.create({
          store_id: storeId,
          sku: `DAT01-${SUFFIX}-${i}`,
          name: `DAT01 mahsulot ${SUFFIX}-${i}`,
          category_id: categoryId,
          unit_id: unitId,
          base_unit_id: unitId,
          purchase_price: 1000 + i * 137,
          sale_price: 2000 + i * 137,
          min_stock: i % 5 === 0 ? 0 : 10 + i, // har 5-chisida chegara yo'q (hech qachon KRITIK emas)
        }),
      ),
    );
    productIds = products.map((p) => p.id);

    const stockRows: Stock[] = [];
    products.forEach((product, i) => {
      // Har bir mahsulot 0, 1 yoki 2 omborda qoldiqqa ega — qolgan
      // omborlarda stock qatori UMUMAN YO'Q (COALESCE(...,0) chekka holati).
      const warehouseCount = i % 3; // 0, 1 yoki 2
      for (let w = 0; w < warehouseCount; w++) {
        const quantity = (i * 7 + w * 3) % 50; // 0..49 — KRITIK/KAM/YETARLIni qamraydi
        stockRows.push(stockRepo.create({ store_id: storeId, product_id: product.id, warehouse_id: warehouseIds[w]!, quantity }));
      }
    });
    if (stockRows.length > 0) await stockRepo.save(stockRows);
  }, 60_000);

  afterAll(async () => {
    for (const productId of productIds) {
      await stockRepo.delete({ product_id: productId });
    }
    await productRepo.delete(productIds);
    await warehouseRepo.delete(warehouseIds);
    await categoryRepo.delete(categoryId);
    await unitRepo.delete(unitId);
    await dataSource.destroy();
  }, 60_000);

  it("yangi SQL natijasi oracle (eski JS algoritm) bilan AYNAN bir xil — warehouseId FILTRSIZ", async () => {
    const { oracle, result } = await runIsolated(dataSource, async (ctx) => ({
      oracle: await computeOracleSummary(ctx.warehouseRepo, ctx.productRepo, ctx.stockRepo, storeId),
      result: await ctx.service.summary({}, fakeUser(UserRole.ADMIN, storeId)),
    }));

    expect(result.product_count).toBe(oracle.product_count);
    expect(result.levels).toEqual(oracle.levels);
    expect(result.total_value).toBeCloseTo(oracle.total_value, 5);

    // Faqat BIZNING test omborlarimizni solishtiramiz (baza boshqa test
    // fayllaridan qolgan ombor ham o'z ichiga olishi mumkin).
    const ourResultWarehouses = result.warehouses
      .filter((w) => warehouseIds.includes(w.warehouse_id))
      .sort((a, b) => a.warehouse_id - b.warehouse_id);
    const ourOracleWarehouses = oracle.warehouses
      .filter((w) => warehouseIds.includes(w.warehouse_id))
      .sort((a, b) => a.warehouse_id - b.warehouse_id);

    expect(ourResultWarehouses.length).toBe(ourOracleWarehouses.length);
    ourResultWarehouses.forEach((w, i) => {
      const oracleW = ourOracleWarehouses[i]!;
      expect(w.warehouse_id).toBe(oracleW.warehouse_id);
      expect(w.product_count).toBe(oracleW.product_count);
      expect(w.value).toBeCloseTo(oracleW.value, 5);
    });
  });

  it("yangi SQL natijasi oracle bilan AYNAN bir xil — warehouseId FILTRI bilan (daraja hisobi saqlanadi)", async () => {
    const { oracle, result } = await runIsolated(dataSource, async (ctx) => {
      const oracleResult = await computeOracleSummary(ctx.warehouseRepo, ctx.productRepo, ctx.stockRepo, storeId);
      const targetWarehouseId = oracleResult.warehouseFilterTargetId!;
      return {
        oracle: oracleResult,
        result: await ctx.service.summary({ warehouseId: targetWarehouseId }, fakeUser(UserRole.ADMIN, storeId)),
      };
    });

    expect(result.levels).toEqual(oracle.levelsForWarehouse);
  });

  it('SEC-02 — OMBORCHI/SOTUVCHI uchun value/total_value maydonlari butunlay yo\'q (buzilmagan)', async () => {
    const resultOmborchi = await service.summary({}, fakeUser(UserRole.OMBORCHI, storeId));
    expect(resultOmborchi).not.toHaveProperty('total_value');
    for (const w of resultOmborchi.warehouses) expect(w).not.toHaveProperty('value');

    const resultAdmin = await service.summary({}, fakeUser(UserRole.ADMIN, storeId));
    expect(resultAdmin).toHaveProperty('total_value');
    for (const w of resultAdmin.warehouses) expect(w).toHaveProperty('value');
  });

  it("bo'sh stock (hech qanday qoldiq bo'lmagan ombor/mahsulot) -> COALESCE(...,0), NULL/NaN emas", async () => {
    // Fixture'dagi ombor C (`warehouseIds[2]`) — ko'p mahsulot unda
    // stock qatoriga UMUMAN ega emas (`warehouseCount = i % 3` <= 1 bo'lgan
    // mahsulotlar uchun 3-chi ombor yo'q). SQL `LEFT JOIN` + `COALESCE`
    // buni `0` qilib qaytarishi, `NULL`/`NaN` emas, shu yerda tekshiriladi.
    const result = await service.summary({}, fakeUser(UserRole.ADMIN, storeId));
    for (const w of result.warehouses) {
      expect(typeof w.product_count).toBe('number');
      expect(Number.isNaN(w.product_count)).toBe(false);
      expect(typeof w.value).toBe('number');
      expect(Number.isNaN(w.value)).toBe(false);
    }
  });

  describe('Performance-smoke — 500+ mahsulot', () => {
    let perfProductIds: number[] = [];

    beforeAll(async () => {
      const PERF_COUNT = 520;
      const perfProducts = await productRepo.save(
        Array.from({ length: PERF_COUNT }, (_, i) =>
          productRepo.create({
            store_id: storeId,
            sku: `DAT01-PERF-${SUFFIX}-${i}`,
            name: `DAT01 perf mahsulot ${SUFFIX}-${i}`,
            category_id: categoryId,
            unit_id: unitId,
          base_unit_id: unitId,
            purchase_price: 500 + i,
            sale_price: 900 + i,
            min_stock: 5 + (i % 20),
          }),
        ),
      );
      perfProductIds = perfProducts.map((p) => p.id);

      const stockRows: Stock[] = [];
      for (const product of perfProducts) {
        for (const warehouseId of warehouseIds) {
          stockRows.push(stockRepo.create({
            store_id: storeId,
            product_id: product.id,
            warehouse_id: warehouseId,
            quantity: (product.id * 3 + warehouseId) % 100,
          }));
        }
      }
      await stockRepo.save(stockRows);
      // A freshly created database has no planner statistics yet, which made the
      // measured query about 12x slower (75-95 ms instead of 6-10 ms). Long-lived
      // databases get them from autovacuum, so collect them before measuring.
      await dataSource.query('ANALYZE warehouses, products, stock');
    }, 120_000);

    afterAll(async () => {
      for (const productId of perfProductIds) {
        await stockRepo.delete({ product_id: productId });
      }
      await productRepo.delete(perfProductIds);
    }, 60_000);

    it('500+ mahsulot (3 ombor × 500+ = 1500+ stock qatori) bilan javob vaqti 200ms dan oshmaydi', async () => {
      const start = performance.now();
      await service.summary({}, fakeUser(UserRole.ADMIN, storeId));
      const elapsedMs = performance.now() - start;

      // eslatma: elapsedMs test hisobotida ko'rinishi uchun ataylab log qilinadi.
      // eslint-disable-next-line no-console
      console.log(`[DAT-01 perf] StockService.summary() ${elapsedMs.toFixed(1)}ms`);
      expect(elapsedMs).toBeLessThan(200);
    });
  });
});

/**
 * ADR-12 — an OMBORCHI sees the stock of the warehouses he manages only: the
 * per-warehouse breakdown, the totals, the levels and the summary all cover
 * the own warehouses; a keeper without a managed warehouse sees none.
 */
describe('StockService — ADR-12 (OMBORCHI warehouse scope)', () => {
  const SFX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let dataSource: DataSource;
  let service: StockService;
  let storeId: number;
  let categoryId: number;
  let unitId: number;
  let productId: number;
  let keeper: AuthUser;
  let lonelyKeeper: AuthUser;
  let ownWarehouseId: number;
  let foreignWarehouseId: number;
  const userIds: number[] = [];

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    storeId = await resolveMainStoreId(dataSource);
    service = new StockService(
      dataSource.getRepository(Stock), dataSource.getRepository(Product), dataSource.getRepository(Warehouse),
    );
    const category = await dataSource.getRepository(Category).save(
      dataSource.getRepository(Category).create({ store_id: storeId, name: `A12 kat ${SFX}`, slug: `a12s-${SFX}` }),
    );
    categoryId = category.id;
    const unit = await dataSource.getRepository(Unit).save(
      dataSource.getRepository(Unit).create({ name: `A12 birlik ${SFX}`, short_name: `s${SFX}`.slice(0, 12) }),
    );
    unitId = unit.id;
    const userRepo = dataSource.getRepository(User);
    const [k, l] = await userRepo.save([
      userRepo.create({ full_name: 'A12 keeper', email: `a12s-k-${SFX}@binokor.uz`, password_hash: 'x', role: UserRole.OMBORCHI }),
      userRepo.create({ full_name: 'A12 lonely', email: `a12s-l-${SFX}@binokor.uz`, password_hash: 'x', role: UserRole.OMBORCHI }),
    ]);
    userIds.push(k.id, l.id);
    keeper = { id: k.id, email: k.email, role: UserRole.OMBORCHI, storeId };
    lonelyKeeper = { id: l.id, email: l.email, role: UserRole.OMBORCHI, storeId };

    const warehouseRepo = dataSource.getRepository(Warehouse);
    const [own, foreign] = await warehouseRepo.save([
      warehouseRepo.create({ store_id: storeId, name: `A12 own ${SFX}`, manager_id: k.id }),
      warehouseRepo.create({ store_id: storeId, name: `A12 foreign ${SFX}` }),
    ]);
    ownWarehouseId = own.id;
    foreignWarehouseId = foreign.id;

    const product = await dataSource.getRepository(Product).save(dataSource.getRepository(Product).create({
      store_id: storeId, sku: `A12S-${SFX}`, name: `A12 stock product ${SFX}`, category_id: categoryId, unit_id: unitId,
      base_unit_id: unitId, purchase_price: 100, sale_price: 200, min_stock: 10,
    }));
    productId = product.id;
    const stockRepo = dataSource.getRepository(Stock);
    await stockRepo.save([
      stockRepo.create({ store_id: storeId, product_id: productId, warehouse_id: ownWarehouseId, quantity: 4 }),
      stockRepo.create({ store_id: storeId, product_id: productId, warehouse_id: foreignWarehouseId, quantity: 100 }),
    ]);
  }, 60_000);

  afterAll(async () => {
    await dataSource.getRepository(Stock).delete({ product_id: productId });
    await dataSource.getRepository(Product).delete(productId);
    await dataSource.getRepository(Warehouse).delete([ownWarehouseId, foreignWarehouseId]);
    await dataSource.getRepository(User).delete(userIds);
    await dataSource.getRepository(Category).delete(categoryId);
    await dataSource.getRepository(Unit).delete(unitId);
    await dataSource.destroy();
  }, 60_000);

  async function rowFor(user: AuthUser) {
    const result = await service.findAll(Object.assign(new StockQueryDto(), { search: `A12 stock product ${SFX}`, limit: 20 }), user);
    return result.data.find((row) => row.product_id === productId);
  }

  it('findAll — an OMBORCHI gets only his warehouse in the breakdown, the total and the level', async () => {
    const row = await rowFor(keeper);
    expect(row?.per_warehouse.map((w) => w.warehouse_id)).toEqual([ownWarehouseId]);
    expect(row?.total).toBe(4);
    expect(row?.level).toBe('KRITIK');
    expect(row).not.toHaveProperty('value');
  });

  it('findAll — an ADMIN still sees every warehouse and the whole total', async () => {
    const row = await rowFor({ ...keeper, role: UserRole.ADMIN });
    expect(row?.per_warehouse.map((w) => w.warehouse_id)).toEqual(expect.arrayContaining([ownWarehouseId, foreignWarehouseId]));
    expect(row?.total).toBe(104);
    expect(row).toHaveProperty('value');
  });

  it('findAll — asking an OMBORCHI for a foreign warehouse yields zero, not the foreign quantity', async () => {
    const result = await service.findAll(
      Object.assign(new StockQueryDto(), { search: `A12 stock product ${SFX}`, warehouseId: foreignWarehouseId, limit: 20 }),
      keeper,
    );
    expect(result.data.find((r) => r.product_id === productId)?.total).toBe(0);
  });

  it('findAll — an OMBORCHI managing nothing sees no stock at all', async () => {
    const row = await rowFor(lonelyKeeper);
    expect(row?.per_warehouse).toEqual([]);
    expect(row?.total).toBe(0);
  });

  it('summary — an OMBORCHI gets only his warehouses and no values', async () => {
    const summary = await service.summary({}, keeper);
    expect(summary.warehouses.map((w) => w.warehouse_id)).toEqual([ownWarehouseId]);
    expect(summary.warehouses[0]).not.toHaveProperty('value');
    expect(summary).not.toHaveProperty('total_value');
    expect((await service.summary({}, lonelyKeeper)).warehouses).toEqual([]);
  });

  it('summary — an ADMIN keeps all warehouses and the values', async () => {
    const summary = await service.summary({}, { ...keeper, role: UserRole.ADMIN });
    expect(summary.warehouses.map((w) => w.warehouse_id)).toEqual(expect.arrayContaining([ownWarehouseId, foreignWarehouseId]));
    expect(summary).toHaveProperty('total_value');
  });
});
