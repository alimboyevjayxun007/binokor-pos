import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Product, Stock, Warehouse } from '../../database/entities/index.js';
import {
  addStableOrder, canSeeMoney, canSeePurchasePrice, isWarehouseInScope, paginated, resolveOwnWarehouseIds,
  warehouseScopeSql, type AuthUser, type ListMeta,
} from '../../common/index.js';
import type { StockLevel } from '../../common/index.js';
import type { StockQueryDto, StockSummaryQueryDto } from './dto/stock-query.dto.js';

/**
 * `GET /stock` qatori — mahsulot kesimida, har bir ombordagi qoldiq bilan.
 *
 * SEC-02: `value` tannarxdan hisoblanadi, shuning uchun `purchase_price`
 * bilan bir xil qoidaga bo'ysunadi — OMBORCHI/SOTUVCHI uchun maydon
 * BUTUNLAY olib tashlanadi.
 */
export interface StockRow {
  product_id: number;
  sku: string;
  name: string;
  unit: string;
  min_stock: number;
  per_warehouse: { warehouse_id: number; warehouse_name: string; quantity: number }[];
  total: number;
  level: StockLevel;
  value?: number;
}

export interface StockSummary {
  warehouses: {
    warehouse_id: number; name: string; address: string | null; product_count: number; value?: number;
  }[];
  total_value?: number;
  product_count: number;
  levels: Record<StockLevel, number>;
}

/** `getRawAndEntities()` qaytaradigan hisoblangan ustunlar. */
interface ComputedStockRaw {
  total_stock: string | number | null;
  stock_level: StockLevel;
}

const SORTABLE_COLUMNS = new Set(['id', 'name', 'sku', 'purchase_price', 'sale_price', 'min_stock', 'created_at']);

/**
 * Qoldiq darajasi — `common/stock-level.util.ts` dagi qoidaning SQL varianti.
 * Daraja funksiyasi qoldiq miqdoriga nisbatan monoton, shuning uchun eng yomon
 * ombor = `MIN(quantity)`.
 */
const LEVEL_SQL = `CASE
  WHEN p.min_stock <= 0 THEN 'YETARLI'
  WHEN COALESCE(sa.worst, 0) <= p.min_stock THEN 'KRITIK'
  WHEN COALESCE(sa.worst, 0) <= p.min_stock * 1.25 THEN 'KAM'
  ELSE 'YETARLI'
END`;

const TOTAL_SQL = 'COALESCE(sa.total, 0)';

@Injectable()
export class StockService {
  constructor(
    @InjectRepository(Stock) private readonly stockRepo: Repository<Stock>,
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
    @InjectRepository(Warehouse) private readonly warehouseRepo: Repository<Warehouse>,
  ) {}

  async findAll(query: StockQueryDto, currentUser: AuthUser): Promise<{ data: StockRow[]; meta: ListMeta }> {
    const role = currentUser.role;
    const storeId = currentUser.storeId;
    const canSeeValue = canSeePurchasePrice(role);
    // ADR-12 — OMBORCHI: only the warehouses he manages (`null` = unrestricted).
    const scope = await resolveOwnWarehouseIds(this.warehouseRepo.manager, currentUser);
    const scopeSql = warehouseScopeSql('warehouse_id', scope);
    const warehouses = (await this.warehouseRepo.find({ where: { store_id: storeId ?? -1 }, order: { id: 'ASC' } }))
      .filter((warehouse) => isWarehouseInScope(scope, warehouse.id));

    // warehouseId berilgan taqdirda, faqat o'sha ombor bo'yicha agregatsiya qilinadi.
    // Berilmagan taqdirda, barcha omborlar bo'yicha yig'indi va eng kichik qoldiq olinadi.
    const stockAggSql = query.warehouseId !== undefined
      ? `SELECT product_id, SUM(quantity) AS total, MIN(quantity) AS worst FROM stock WHERE warehouse_id = :warehouseId AND store_id = :storeId AND ${scopeSql} GROUP BY product_id`
      : `SELECT product_id, SUM(quantity) AS total, MIN(quantity) AS worst FROM stock WHERE store_id = :storeId AND ${scopeSql} GROUP BY product_id`;

    const qb = this.productRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.unit', 'unit')
      .leftJoin(`(${stockAggSql})`, 'sa', 'sa.product_id = p.id')
      .addSelect(TOTAL_SQL, 'total_stock')
      .addSelect(LEVEL_SQL, 'stock_level')
      // MT-02/MT-03 — `storeId` FAQAT tokendan.
      .where('p.store_id = :storeId', { storeId });

    if (query.warehouseId !== undefined) {
      qb.setParameter('warehouseId', query.warehouseId);
    } else {
      qb.setParameter('storeId', storeId);
    }

    if (query.search) {
      qb.andWhere('(p.name ILIKE :search OR p.sku ILIKE :search)', { search: `%${query.search}%` });
    }

    if (query.stockLevel) {
      qb.andWhere(`${LEVEL_SQL} = :stockLevel`, { stockLevel: query.stockLevel });
    }

    // Qo'shimcha (soha mutaxassisi auditi) — `purchase_price` bo'yicha
    // saralash FAQAT `canSeeValue` (`canSeePurchasePrice(role)`) bo'lganlarga
    // ruxsat etiladi: `value` maydoni javobdan olib tashlansa ham, saralash
    // TARTIBI orqali nisbiy tannarx tartibini xulosa qilish mumkin edi.
    // ADR-12: the same holds for `sale_price` and a role that sees no money.
    const sortByAllowed = query.sortBy === 'purchase_price' ? canSeeValue
      : query.sortBy === 'sale_price' ? canSeeMoney(role) : true;
    const isSortable = Boolean(query.sortBy && sortByAllowed && SORTABLE_COLUMNS.has(query.sortBy));
    const sortColumn = isSortable ? query.sortBy! : 'name';
    const sortOrder = isSortable ? (query.sortOrder ?? 'ASC') : 'ASC';
    qb.orderBy(`p.${sortColumn}`, sortOrder);
    addStableOrder(qb, 'p.id', sortOrder);

    // `getCount()` limit/offset ni hisobga olmaydi — umumiy son to'g'ri chiqadi
    const total = await qb.getCount();
    qb.offset(query.skip).limit(query.limit ?? 20);

    const { entities, raw } = await qb.getRawAndEntities<ComputedStockRaw>();

    if (entities.length === 0) {
      return paginated([], total, query);
    }

    // Sahifadagi mahsulotlar uchun per_warehouse qatorlarini to'ldirish
    const productIds = entities.map((p) => p.id);
    const pageStockRows = (await this.stockRepo.find({
      where: { product_id: In(productIds), store_id: storeId ?? -1 },
    })).filter((row) => isWarehouseInScope(scope, row.warehouse_id));

    const stockMap = new Map<string, number>();
    for (const s of pageStockRows) {
      stockMap.set(`${s.product_id}_${s.warehouse_id}`, s.quantity);
    }

    const rows: StockRow[] = entities.map((product, index) => {
      const perWarehouse = warehouses.map((warehouse) => ({
        warehouse_id: warehouse.id,
        warehouse_name: warehouse.name,
        quantity: stockMap.get(`${product.id}_${warehouse.id}`) ?? 0,
      }));

      const totalStock = Number(raw[index]?.total_stock ?? 0);
      const level = (raw[index]?.stock_level as StockLevel) ?? 'KRITIK';

      const row: StockRow = {
        product_id: product.id,
        sku: product.sku,
        name: product.name,
        unit: product.unit?.short_name ?? '',
        min_stock: product.min_stock,
        per_warehouse: perWarehouse,
        total: totalStock,
        level,
        value: totalStock * Number(product.purchase_price),
      };
      if (!canSeeValue) delete row.value;
      return row;
    });

    return paginated(rows, total, query);
  }

  /**
   * DAT-01 — ilgari bu metod `warehouseRepo.find()`/`productRepo.find()`/
   * `stockRepo.find()` orqali BUTUN jadvallarni (10 ombor × 8000 SKU = 88k
   * yozuv) Node xotirasiga tortib, ichma-ich `Array.find`/`filter` bilan
   * O(N×M) hisoblardi — katta bazada Event Loop 20-30 soniyaga qulflanib,
   * backend OOM bilan qulagan.
   *
   * Endi hisob-kitob ikkita agregatsion SQL ga ko'chirilgan:
   *  1) ombor bo'yicha qiymat/mahsulot soni — `GROUP BY warehouse_id` +
   *     `JOIN products` (PROBLEM_FIX_27_10_2026.md DAT-01 yechimi bilan bir xil).
   *  2) mahsulot bo'yicha qoldiq darajasi taqsimoti — `findAll()`dagi bilan
   *     bir xil `LEVEL_SQL`/`stockAggSql` naqshi (`warehouseId` berilsa shu
   *     ombor bo'yicha, aks holda eng yomon ombor bo'yicha — daraja hisobi
   *     ESKI MANTIQ bilan bir xil saqlanadi).
   * Omborlar ro'yxati (`warehouseRepo.find()`) qoldirilgan — bu jadval
   * O(omborlar soni) (odatda o'ndan kam), N (SKU soni)ga BOG'LIQ emas.
   */
  async summary(query: StockSummaryQueryDto, currentUser: AuthUser): Promise<StockSummary> {
    const role = currentUser.role;
    const storeId = currentUser.storeId;
    const canSeeValue = canSeePurchasePrice(role);
    // ADR-12 — OMBORCHI: only the warehouses he manages (`null` = unrestricted).
    const scope = await resolveOwnWarehouseIds(this.warehouseRepo.manager, currentUser);
    const warehouses = (await this.warehouseRepo.find({ where: { store_id: storeId ?? -1 }, order: { id: 'ASC' } }))
      .filter((warehouse) => isWarehouseInScope(scope, warehouse.id));

    // 1) Ombor bo'yicha qiymat + mahsulot soni — bitta SQL (GROUP BY + JOIN).
    // MT-02/MT-03 — `storeId` FAQAT tokendan.
    const warehouseAggRows = await this.stockRepo
      .createQueryBuilder('s')
      .innerJoin('s.product', 'p')
      .where('s.store_id = :storeId', { storeId })
      .andWhere(warehouseScopeSql('s.warehouse_id', scope))
      .select('s.warehouse_id', 'warehouse_id')
      .addSelect('COUNT(DISTINCT s.product_id) FILTER (WHERE s.quantity > 0)', 'product_count')
      .addSelect('COALESCE(SUM(s.quantity * p.purchase_price), 0)', 'value')
      .groupBy('s.warehouse_id')
      .getRawMany<{ warehouse_id: number; product_count: string; value: string }>();

    const warehouseAggMap = new Map(warehouseAggRows.map((row) => [Number(row.warehouse_id), row]));

    const warehouseSummaries = warehouses.map((warehouse) => {
      const agg = warehouseAggMap.get(warehouse.id);
      const warehouseSummary: StockSummary['warehouses'][number] = {
        warehouse_id: warehouse.id,
        name: warehouse.name,
        address: warehouse.address,
        // Bo'sh `stock` (omborda hali hech narsa bo'lmasa) → `COALESCE(...,0)`, NULL emas.
        product_count: Number(agg?.product_count ?? 0),
        value: Number(agg?.value ?? 0),
      };
      if (!canSeeValue) delete warehouseSummary.value;
      return warehouseSummary;
    });

    const totalValue = warehouseAggRows.reduce((sum, row) => sum + Number(row.value), 0);

    // 2) Qoldiq darajalari taqsimoti — `findAll()` dagi AYNAN bir xil
    // `LEVEL_SQL`/`stockAggSql` naqshi: `warehouseId` berilsa shu ombor
    // bo'yicha (chekka holat — daraja hisobi saqlanadi), aks holda eng
    // yomon ombor bo'yicha.
    const scopeSql = warehouseScopeSql('warehouse_id', scope);
    const stockAggSql = query.warehouseId !== undefined
      ? `SELECT product_id, SUM(quantity) AS total, MIN(quantity) AS worst FROM stock WHERE warehouse_id = :warehouseId AND store_id = :storeId AND ${scopeSql} GROUP BY product_id`
      : `SELECT product_id, SUM(quantity) AS total, MIN(quantity) AS worst FROM stock WHERE store_id = :storeId AND ${scopeSql} GROUP BY product_id`;

    const levelQb = this.productRepo
      .createQueryBuilder('p')
      .leftJoin(`(${stockAggSql})`, 'sa', 'sa.product_id = p.id')
      .where('p.store_id = :storeId', { storeId })
      .select(LEVEL_SQL, 'stock_level')
      .addSelect('COUNT(*)', 'count')
      .groupBy(LEVEL_SQL);
    levelQb.setParameter('storeId', storeId);
    if (query.warehouseId !== undefined) levelQb.setParameter('warehouseId', query.warehouseId);

    const [levelRows, productCount] = await Promise.all([
      levelQb.getRawMany<{ stock_level: StockLevel; count: string }>(),
      this.productRepo.count({ where: { store_id: storeId ?? -1 } }),
    ]);

    const levels: Record<StockLevel, number> = { KRITIK: 0, KAM: 0, YETARLI: 0 };
    for (const row of levelRows) levels[row.stock_level] = Number(row.count);

    const summary: StockSummary = {
      warehouses: warehouseSummaries,
      total_value: totalValue,
      product_count: productCount,
      levels,
    };
    if (!canSeeValue) delete summary.total_value;
    return summary;
  }
}
