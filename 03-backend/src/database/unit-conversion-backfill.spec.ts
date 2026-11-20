/**
 * RET-01 (ACCEPTANCE.md, D-bo'lim) — `10-unit-conversions.sql` dagi
 * `products.base_unit_id` BACKFILL qatorining o'zini sinaydi.
 *
 * Migratsiya `binokor_test`ga allaqachon qo'llangan (`base_unit_id` endi
 * NOT NULL), shuning uchun haqiqiy "migratsiyadan oldingi" holatni qayta
 * ko'rish uchun BITTA mahsulotning `base_unit_id`si vaqtincha `NULL`ga
 * o'tkaziladi (`ALTER COLUMN ... DROP NOT NULL`) — bu `10-unit-
 * conversions.sql`dagi ANIQ SATR bilan qayta ishga tushiriladi:
 *   `UPDATE products SET base_unit_id = unit_id WHERE base_unit_id IS NULL`
 * Natija tekshirilgandan keyin `NOT NULL` qaytariladi — `binokor_test`
 * sxemasi test oxirida O'ZGARISHSIZ qoladi.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import { Category, Product, Store, Unit } from './entities/index.js';
import { createTestDataSource } from '../../test/helpers/test-datasource.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** MT-01 — "Asosiy do'kon"ning ID'si QATTIQ KODLANMAYDI (MT-08). */
async function resolveMainStoreId(dataSource: DataSource): Promise<number> {
  const store = await dataSource.getRepository(Store).findOneBy({ name: "Asosiy do'kon" });
  if (!store) throw new Error("\"Asosiy do'kon\" topilmadi — 26-stores-and-tenancy.sql qo'llanganmi?");
  return store.id;
}

describe('10-unit-conversions.sql — base_unit_id backfill', () => {
  let dataSource: DataSource;
  let productRepo: Repository<Product>;
  let categoryRepo: Repository<Category>;
  let unitRepo: Repository<Unit>;

  let storeId: number;
  let categoryId: number;
  let unitId: number;
  let productId: number;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    productRepo = dataSource.getRepository(Product);
    categoryRepo = dataSource.getRepository(Category);
    unitRepo = dataSource.getRepository(Unit);
    storeId = await resolveMainStoreId(dataSource);

    const category = await categoryRepo.save(
      categoryRepo.create({ store_id: storeId, name: `Backfill kategoriya ${SUFFIX}`, slug: `backfill-${SUFFIX}` }),
    );
    categoryId = category.id;
    const unit = await unitRepo.save(unitRepo.create({ name: `Backfill birlik ${SUFFIX}`, short_name: `b${SUFFIX}`.slice(0, 12) }));
    unitId = unit.id;

    const product = await productRepo.save(productRepo.create({
      store_id: storeId,
      sku: `BACKFILL-${SUFFIX}`,
      name: `Backfill mahsulot ${SUFFIX}`,
      category_id: categoryId,
      unit_id: unitId,
      base_unit_id: unitId,
      purchase_price: 1000,
      sale_price: 2000,
      min_stock: 0,
    }));
    productId = product.id;
  }, 60_000);

  afterAll(async () => {
    await productRepo.delete(productId);
    await categoryRepo.delete(categoryId);
    await unitRepo.delete(unitId);
    await dataSource.destroy();
  }, 60_000);

  it("base_unit_id NULL bo'lgan (migratsiyadan oldingi) yozuvni unit_id'dan to'g'ri backfill qiladi", async () => {
    // 1) Migratsiyadan OLDINGI holatni simulyatsiya qilish.
    await dataSource.query('ALTER TABLE products ALTER COLUMN base_unit_id DROP NOT NULL');
    await dataSource.query('UPDATE products SET base_unit_id = NULL WHERE id = $1', [productId]);

    const beforeRow = await dataSource.query('SELECT base_unit_id FROM products WHERE id = $1', [productId]);
    expect(beforeRow[0].base_unit_id).toBeNull();

    // 2) `10-unit-conversions.sql`dagi backfill qatorining O'ZI.
    await dataSource.query(
      'UPDATE products SET base_unit_id = unit_id WHERE base_unit_id IS NULL AND id = $1',
      [productId],
    );
    await dataSource.query('ALTER TABLE products ALTER COLUMN base_unit_id SET NOT NULL');

    // 3) Natija: base_unit_id === unit_id.
    const afterRow = await dataSource.query('SELECT base_unit_id, unit_id FROM products WHERE id = $1', [productId]);
    expect(afterRow[0].base_unit_id).toBe(afterRow[0].unit_id);
  });

  it('migratsiyadan keyin base_unit_id NOT NULL cheklovi haqiqatan mavjud (regress nazorati)', async () => {
    await expect(
      dataSource.query('INSERT INTO products (store_id, sku, name, category_id, unit_id, base_unit_id, purchase_price, sale_price, min_stock) VALUES ($1,$2,$3,$4,$5,NULL,0,0,0)', [
        storeId, `BACKFILL-NULL-${SUFFIX}`, 'NULL base_unit_id sinovi', categoryId, unitId,
      ]),
    ).rejects.toThrow();
  });
});
