import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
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

@Injectable()
export class StockService {
  constructor(
    @InjectRepository(Stock) private readonly stockRepo: Repository<Stock>,
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
    @InjectRepository(Warehouse) private readonly warehouseRepo: Repository<Warehouse>,
  ) {}

  async findAll(query: StockQueryDto): Promise<{ data: StockRow[]; meta: ListMeta }> {
    const warehouses = await this.warehouseRepo.find({ order: { id: 'ASC' } });

    const productsQb = this.productRepo.createQueryBuilder('product').leftJoinAndSelect('product.unit', 'unit');
    if (query.search) {
      productsQb.andWhere('(product.name ILIKE :q OR product.sku ILIKE :q)', { q: `%${query.search}%` });
    }
    productsQb.orderBy('product.name', 'ASC');
    const products = await productsQb.getMany();

    const stockRows = await this.stockRepo.find();

    let rows: StockRow[] = products.map((product) => {
      const perWarehouse = warehouses.map((warehouse) => ({
        warehouse_id: warehouse.id,
        warehouse_name: warehouse.name,
        quantity: stockRows.find(
          (s) => s.product_id === product.id && s.warehouse_id === warehouse.id,
        )?.quantity ?? 0,
      }));

      const total = query.warehouseId !== undefined
        ? perWarehouse.find((p) => p.warehouse_id === query.warehouseId)?.quantity ?? 0
        : perWarehouse.reduce((sum, p) => sum + p.quantity, 0);

      const level = query.warehouseId !== undefined
        ? warehouseStockLevel(total, product.min_stock)
        : productStockLevel(perWarehouse.map((row) => row.quantity), product.min_stock);

      return {
        product_id: product.id,
        sku: product.sku,
        name: product.name,
        unit: product.unit?.short_name ?? '',
        min_stock: product.min_stock,
        per_warehouse: perWarehouse,
        total,
        level,
        value: total * product.purchase_price,
      };
    });

    if (query.stockLevel) rows = rows.filter((r) => r.level === query.stockLevel);

    const total = rows.length;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const start = (page - 1) * limit;
    const paged = rows.slice(start, start + limit);

    return paginated(paged, total, query);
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
