import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Product, Stock, Warehouse } from '../../database/entities/index.js';
import { paginated, type ListMeta } from '../../common/index.js';
import { productStockLevel, warehouseStockLevel, type StockLevel } from '../../common/index.js';
import type { StockQueryDto, StockSummaryQueryDto } from './dto/stock-query.dto.js';

/** `GET /stock` qatori — mahsulot kesimida, har bir ombordagi qoldiq bilan. */
export interface StockRow {
  product_id: number;
  sku: string;
  name: string;
  unit: string;
  min_stock: number;
  per_warehouse: { warehouse_id: number; warehouse_name: string; quantity: number }[];
  total: number;
  level: StockLevel;
  value: number;
}

export interface StockSummary {
  warehouses: { warehouse_id: number; name: string; address: string | null; product_count: number; value: number }[];
  total_value: number;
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

  async findAll(query: StockQueryDto): Promise<{ data: StockRow[]; meta: ListMeta }> {
    const warehouses = await this.warehouseRepo.find({ order: { id: 'ASC' } });

    // warehouseId berilgan taqdirda, faqat o'sha ombor bo'yicha agregatsiya qilinadi.
    // Berilmagan taqdirda, barcha omborlar bo'yicha yig'indi va eng kichik qoldiq olinadi.
    const stockAggSql = query.warehouseId !== undefined
      ? `SELECT product_id, SUM(quantity) AS total, MIN(quantity) AS worst FROM stock WHERE warehouse_id = :warehouseId GROUP BY product_id`
      : `SELECT product_id, SUM(quantity) AS total, MIN(quantity) AS worst FROM stock GROUP BY product_id`;

    const qb = this.productRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.unit', 'unit')
      .leftJoin(`(${stockAggSql})`, 'sa', 'sa.product_id = p.id')
      .addSelect(TOTAL_SQL, 'total_stock')
      .addSelect(LEVEL_SQL, 'stock_level');

    if (query.warehouseId !== undefined) {
      qb.setParameter('warehouseId', query.warehouseId);
    }

    if (query.search) {
      qb.andWhere('(p.name ILIKE :search OR p.sku ILIKE :search)', { search: `%${query.search}%` });
    }

    if (query.stockLevel) {
      qb.andWhere(`${LEVEL_SQL} = :stockLevel`, { stockLevel: query.stockLevel });
    }

    const sortColumn = query.sortBy && SORTABLE_COLUMNS.has(query.sortBy) ? query.sortBy : 'name';
    const sortOrder = query.sortBy && SORTABLE_COLUMNS.has(query.sortBy) ? (query.sortOrder ?? 'ASC') : 'ASC';
    qb.orderBy(`p.${sortColumn}`, sortOrder);

    // `getCount()` limit/offset ni hisobga olmaydi — umumiy son to'g'ri chiqadi
    const total = await qb.getCount();
    qb.offset(query.skip).limit(query.limit ?? 20);

    const { entities, raw } = await qb.getRawAndEntities<ComputedStockRaw>();

    if (entities.length === 0) {
      return paginated([], total, query);
    }

    // Sahifadagi mahsulotlar uchun per_warehouse qatorlarini to'ldirish
    const productIds = entities.map((p) => p.id);
    const pageStockRows = await this.stockRepo.find({
      where: { product_id: In(productIds) },
    });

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

      return {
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
    });

    return paginated(rows, total, query);
  }

  async summary(query: StockSummaryQueryDto): Promise<StockSummary> {
    const warehouses = await this.warehouseRepo.find({ order: { id: 'ASC' } });
    const products = await this.productRepo.find();
    const stockRows = await this.stockRepo.find();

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
        const perWarehouse = warehouses.map((warehouse) => ({
          warehouse_id: warehouse.id,
          quantity: stockRows.find(
            (s) => s.product_id === product.id && s.warehouse_id === warehouse.id,
          )?.quantity ?? 0,
        }));

        const level = query.warehouseId !== undefined
          ? warehouseStockLevel(
              perWarehouse.find((p) => p.warehouse_id === query.warehouseId)?.quantity ?? 0,
              product.min_stock,
            )
          : productStockLevel(perWarehouse.map((row) => row.quantity), product.min_stock);

        acc[level] += 1;
        return acc;
      },
      { KRITIK: 0, KAM: 0, YETARLI: 0 },
    );

    return {
      warehouses: warehouseSummaries,
      total_value: warehouseSummaries.reduce((sum, w) => sum + w.value, 0),
      product_count: products.length,
      levels,
    };
  }
}
