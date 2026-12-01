/**
 * Paging through products that share `created_at` must list every id exactly once.
 * Runs against `binokor_test`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { DataSource, Repository } from 'typeorm';
import {
  AuditLog, Category, OrderItem, Product, ProductPrice, Stock, StockMovement, Store, Supplier,
  Unit, UnitConversion, UserRole,
} from '../../database/entities/index.js';
import { PaginationDto, type AuthUser } from '../../common/index.js';
import { createTestDataSource } from '../../../test/helpers/test-datasource.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { ProductsService } from './products.service.js';
import { QueryProductDto } from './dto/query-product.dto.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const PRODUCT_COUNT = 40;
const DISTINCT_TIMESTAMPS = 8;
const PAGE_SIZE = 7;

function fakeUser(role: UserRole, storeId: number): AuthUser {
  return { id: 0, email: '', role, storeId };
}

function queryDto(page: number, limit: number, extra: Partial<QueryProductDto> = {}): QueryProductDto {
  return Object.assign(new QueryProductDto(), { page, limit, ...extra });
}

function paginationDto(page: number, limit: number): PaginationDto {
  return Object.assign(new PaginationDto(), { page, limit });
}

describe('PAG-01 — sahifalash barqarorligi (takroriy/yo\'qolgan qator yo\'q)', () => {
  let dataSource: DataSource;
  let service: ProductsService;
  let productRepo: Repository<Product>;
  let categoryRepo: Repository<Category>;
  let unitRepo: Repository<Unit>;
  let storeRepo: Repository<Store>;

  let storeId: number;
  let categoryId: number;
  let unitId: number;
  let productIds: number[] = [];

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    productRepo = dataSource.getRepository(Product);
    categoryRepo = dataSource.getRepository(Category);
    unitRepo = dataSource.getRepository(Unit);
    storeRepo = dataSource.getRepository(Store);

    service = new ProductsService(
      productRepo, categoryRepo, unitRepo, dataSource.getRepository(Supplier),
      dataSource.getRepository(Stock), dataSource.getRepository(OrderItem),
      dataSource.getRepository(StockMovement), dataSource.getRepository(UnitConversion),
      dataSource.getRepository(ProductPrice), dataSource,
      new AuditLogsService(dataSource.getRepository(AuditLog)), new ConfigService(),
    );

    const store = await storeRepo.save(storeRepo.create({ name: `PAG01 do'kon ${SUFFIX}` }));
    storeId = store.id;
    const category = await categoryRepo.save(
      categoryRepo.create({ store_id: storeId, name: `PAG01 kategoriya ${SUFFIX}`, slug: `pag01-${SUFFIX}` }),
    );
    categoryId = category.id;
    const unit = await unitRepo.save(
      unitRepo.create({ name: `PAG01 birlik ${SUFFIX}`, short_name: `p${SUFFIX}`.slice(0, 12) }),
    );
    unitId = unit.id;

    const products = await productRepo.save(
      Array.from({ length: PRODUCT_COUNT }, (_, i) =>
        productRepo.create({
          store_id: storeId,
          sku: `PAG01-${SUFFIX}-${i}`,
          name: `PAG01 mahsulot ${SUFFIX}-${i}`,
          category_id: categoryId,
          unit_id: unitId,
          base_unit_id: unitId,
          purchase_price: 100,
          sale_price: 200,
          min_stock: 5,
        }),
      ),
    );
    productIds = products.map((p) => p.id);

    await dataSource.query(
      `UPDATE products
          SET created_at = timestamptz '2026-01-01 00:00:00+00' + ((id % $2) * interval '1 hour')
        WHERE store_id = $1`,
      [storeId, DISTINCT_TIMESTAMPS],
    );
  }, 60_000);

  afterAll(async () => {
    if (productIds.length > 0) await productRepo.delete(productIds);
    if (categoryId) await categoryRepo.delete(categoryId);
    if (storeId) await storeRepo.delete(storeId);
    if (unitId) await unitRepo.delete(unitId);
    await dataSource.destroy();
  }, 60_000);

  it('fixture haqiqatan TENG `created_at` qiymatlariga ega (nuqson sharti)', async () => {
    const [row] = await dataSource.query<{ n: string; distinct_ts: string }[]>(
      'SELECT count(*) AS n, count(DISTINCT created_at) AS distinct_ts FROM products WHERE store_id = $1',
      [storeId],
    );
    expect(Number(row?.n)).toBe(PRODUCT_COUNT);
    expect(Number(row?.distinct_ts)).toBe(DISTINCT_TIMESTAMPS);
    expect(PRODUCT_COUNT % PAGE_SIZE).not.toBe(0);
  });

  it("barcha sahifalar birlashmasi har bir `id`ni ANIQ BIR MARTA o'z ichiga oladi — sahifalar orasida jadval o'zgarsa ham", async () => {
    const seen: number[] = [];
    const totalPages = Math.ceil(PRODUCT_COUNT / PAGE_SIZE);

    for (let page = 1; page <= totalPages; page++) {
      const result = await service.findAll(queryDto(page, PAGE_SIZE), fakeUser(UserRole.ADMIN, storeId));
      expect(result.meta.total).toBe(PRODUCT_COUNT);
      seen.push(...result.data.map((row) => row.id));

      await dataSource.query(
        'UPDATE products SET description = md5(random()::text) WHERE store_id = $1 AND (id % 3) = $2',
        [storeId, page % 3],
      );
    }

    expect(seen).toHaveLength(PRODUCT_COUNT);
    expect(new Set(seen).size).toBe(PRODUCT_COUNT);
    expect([...seen].sort((a, b) => a - b)).toEqual([...productIds].sort((a, b) => a - b));
  }, 60_000);

  it("`findLowStock` ham barqaror — kamomad ifodasi teng bo'lgan qatorlarda", async () => {
    const seen: number[] = [];
    const totalPages = Math.ceil(PRODUCT_COUNT / PAGE_SIZE);

    for (let page = 1; page <= totalPages; page++) {
      const result = await service.findLowStock(paginationDto(page, PAGE_SIZE), fakeUser(UserRole.ADMIN, storeId));
      seen.push(...result.data.map((row) => row.id));
      await dataSource.query(
        'UPDATE products SET description = md5(random()::text) WHERE store_id = $1 AND (id % 3) = $2',
        [storeId, page % 3],
      );
    }

    expect(seen).toHaveLength(PRODUCT_COUNT);
    expect(new Set(seen).size).toBe(PRODUCT_COUNT);
  }, 60_000);

  it("har bir `sortBy` qiymati uchun ham barqaror (`sortBy=id` da yo'nalish BUZILMAYDI)", async () => {
    for (const sortBy of ['id', 'name', 'sku', 'sale_price', 'created_at']) {
      const seen: number[] = [];
      const totalPages = Math.ceil(PRODUCT_COUNT / PAGE_SIZE);
      for (let page = 1; page <= totalPages; page++) {
        const dto = queryDto(page, PAGE_SIZE, { sortBy, sortOrder: 'DESC' });
        const result = await service.findAll(dto, fakeUser(UserRole.ADMIN, storeId));
        seen.push(...result.data.map((row) => row.id));
      }
      expect(new Set(seen).size, `sortBy=${sortBy}`).toBe(PRODUCT_COUNT);
    }

    const firstPage = await service.findAll(
      queryDto(1, PAGE_SIZE, { sortBy: 'id', sortOrder: 'DESC' }),
      fakeUser(UserRole.ADMIN, storeId),
    );
    const expectedTop = [...productIds].sort((a, b) => b - a).slice(0, PAGE_SIZE);
    expect(firstPage.data.map((row) => row.id)).toEqual(expectedTop);
  }, 60_000);
});
