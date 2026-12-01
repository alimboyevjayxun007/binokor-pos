import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type { AuthUser } from '../../common/index.js';
import { addStableOrder, paginated, type ListMeta } from '../../common/index.js';
import {
  MovementReference, MovementType, Product, Stock, StockMovement, Supplier,
  Supply, SupplyItem, SupplyStatus, Unit, User, Warehouse,
} from '../../database/entities/index.js';
import type { CreateSupplyDto } from './dto/create-supply.dto.js';
import type { QuerySupplyDto } from './dto/query-supply.dto.js';
import { ProductsService } from '../products/products.service.js';

/* ===== Javobda ko'rsatiladigan qisqartirilgan bog'lanishlar ===== */

type SupplierBrief = Pick<Supplier, 'id' | 'name'>;
type WarehouseBrief = Pick<Warehouse, 'id' | 'name'>;
type UserBrief = Pick<User, 'id' | 'full_name'>;
type ProductBrief = Pick<Product, 'id' | 'name' | 'sku'> & { unit?: Pick<Unit, 'id' | 'name' | 'short_name'> };

export interface SupplyItemDetail {
  id: number;
  supply_id: number;
  product_id: number;
  quantity: number;
  purchase_price: number;
  total_price: number;
  product?: ProductBrief;
}

export interface SupplyListItem {
  id: number;
  supplier_id: number;
  warehouse_id: number;
  invoice_number: string;
  total_amount: number;
  paid_amount: number;
  status: SupplyStatus;
  note: string | null;
  created_by: number;
  created_at: Date;
  supplier?: SupplierBrief;
  warehouse?: WarehouseBrief;
  created_by_user?: UserBrief;
  item_count: number;
}

export interface SupplyDetail extends Omit<SupplyListItem, 'item_count'> {
  items: SupplyItemDetail[];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function pickSupplier(supplier: Supplier): SupplierBrief {
  return { id: supplier.id, name: supplier.name };
}
function pickWarehouse(warehouse: Warehouse): WarehouseBrief {
  return { id: warehouse.id, name: warehouse.name };
}
function pickUser(user: User): UserBrief {
  return { id: user.id, full_name: user.full_name };
}
function pickProduct(product: Product): ProductBrief {
  return {
    id: product.id,
    name: product.name,
    sku: product.sku,
    unit: product.unit
      ? { id: product.unit.id, name: product.unit.name, short_name: product.unit.short_name }
      : undefined,
  };
}

function toListItem(supply: Supply, itemCount: number): SupplyListItem {
  return {
    id: supply.id,
    supplier_id: supply.supplier_id,
    warehouse_id: supply.warehouse_id,
    invoice_number: supply.invoice_number,
    total_amount: supply.total_amount,
    paid_amount: supply.paid_amount,
    status: supply.status,
    note: supply.note,
    created_by: supply.created_by,
    created_at: supply.created_at,
    supplier: supply.supplier ? pickSupplier(supply.supplier) : undefined,
    warehouse: supply.warehouse ? pickWarehouse(supply.warehouse) : undefined,
    created_by_user: supply.created_by_user ? pickUser(supply.created_by_user) : undefined,
    item_count: itemCount,
  };
}

function toDetail(supply: Supply): SupplyDetail {
  return {
    id: supply.id,
    supplier_id: supply.supplier_id,
    warehouse_id: supply.warehouse_id,
    invoice_number: supply.invoice_number,
    total_amount: supply.total_amount,
    paid_amount: supply.paid_amount,
    status: supply.status,
    note: supply.note,
    created_by: supply.created_by,
    created_at: supply.created_at,
    supplier: supply.supplier ? pickSupplier(supply.supplier) : undefined,
    warehouse: supply.warehouse ? pickWarehouse(supply.warehouse) : undefined,
    created_by_user: supply.created_by_user ? pickUser(supply.created_by_user) : undefined,
    items: (supply.items ?? []).map((item) => ({
      id: item.id,
      supply_id: item.supply_id,
      product_id: item.product_id,
      quantity: item.quantity,
      purchase_price: item.purchase_price,
      total_price: item.total_price,
      product: item.product ? pickProduct(item.product) : undefined,
    })),
  };
}

/**
 * RET-05 — ta'minotchi fakturalari.
 *
 * Faqat ADMIN/MENEJER ga ochiq (controller darajasida) — tannarx/qarz
 * ma'lumoti shu bilan avtomatik himoyalanadi, alohida maydon niqoblash
 * shart emas (SEC-03 bilan bir xil mantiq: `suppliers.controller.ts`).
 */
@Injectable()
export class SuppliesService {
  constructor(
    @InjectRepository(Supply) private readonly supplies: Repository<Supply>,
    @InjectRepository(SupplyItem) private readonly supplyItems: Repository<SupplyItem>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly productsService: ProductsService,
  ) {}

  async findAll(query: QuerySupplyDto, currentUser: AuthUser): Promise<{ data: SupplyListItem[]; meta: ListMeta }> {
    const qb = this.supplies
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.supplier', 'supplier')
      .leftJoinAndSelect('s.warehouse', 'warehouse')
      .leftJoinAndSelect('s.created_by_user', 'created_by_user')
      // MT-02/MT-03 — `storeId` FAQAT tokendan.
      .where('s.store_id = :storeId', { storeId: currentUser.storeId });

    if (query.supplierId !== undefined) qb.andWhere('s.supplier_id = :supplierId', { supplierId: query.supplierId });
    if (query.warehouseId !== undefined) qb.andWhere('s.warehouse_id = :warehouseId', { warehouseId: query.warehouseId });
    if (query.status) qb.andWhere('s.status = :status', { status: query.status });
    if (query.search) {
      qb.andWhere('(s.invoice_number ILIKE :q OR supplier.name ILIKE :q)', { q: `%${query.search}%` });
    }

    qb.orderBy('s.created_at', 'DESC').skip(query.skip).take(query.limit ?? 20);
    addStableOrder(qb, 's.id', 'DESC');

    const [rows, total] = await qb.getManyAndCount();
    const counts = await this.itemCountsFor(rows.map((row) => row.id));
    const data = rows.map((row) => toListItem(row, counts.get(row.id) ?? 0));
    return paginated(data, total, query);
  }

  async findOne(id: number, currentUser: AuthUser): Promise<SupplyDetail> {
    const supply = await this.supplies.findOne({
      where: { id, store_id: currentUser.storeId ?? -1 },
      relations: {
        supplier: true, warehouse: true, created_by_user: true, items: { product: { unit: true } },
      },
    });
    if (!supply) throw new NotFoundException('Faktura topilmadi');
    return toDetail(supply);
  }

  /**
   * `POST /supplies` — RET-05: faktura yaratish. Alohida "tasdiqlash" bosqichi
   * YO'Q — yaratilishning o'zi qabul qilinganini bildiradi, shuning uchun
   * bitta tranzaksiya ichida: faktura + qatorlar + har bir qator uchun
   * qoldiqni oshirish va `stock_movements`ga `KIRIM` yozish.
   */
  async create(dto: CreateSupplyDto, actor: AuthUser): Promise<SupplyDetail> {
    const storeId = actor.storeId!;
    const savedId = await this.dataSource.transaction(async (manager) => {
      const supplier = await manager.findOne(Supplier, { where: { id: dto.supplier_id, store_id: storeId } });
      if (!supplier) throw new NotFoundException("Ta'minotchi topilmadi");

      const warehouse = await manager.findOne(Warehouse, { where: { id: dto.warehouse_id, store_id: storeId } });
      if (!warehouse) throw new NotFoundException('Ombor topilmadi');

      const existing = await manager.findOne(Supply, {
        where: { supplier_id: dto.supplier_id, invoice_number: dto.invoice_number, store_id: storeId },
      });
      if (existing) {
        throw new BadRequestException("Bu ta'minotchi uchun shu faktura raqami allaqachon kiritilgan");
      }

      const products = new Map<number, Product>();
      for (const item of dto.items) {
        if (products.has(item.product_id)) continue;
        const product = await manager.findOne(Product, { where: { id: item.product_id, store_id: storeId } });
        // MT-03 (ACCEPTANCE-2.md) — `orders.service.ts` bilan BIR XIL:
        // boshqa do'konning (yoki umuman mavjud bo'lmagan) mahsuloti 404
        // qaytaradi, 400 EMAS. Tenant chegarasida "mavjudligini oshkor
        // qilmaslik" qoidasi butun kod bazasida izchil bo'lishi kerak —
        // ORD navbatida `orders` tuzatilganda bu ikki servis doiradan
        // tashqarida qolib, yangi izchilsizlik hosil qilgan edi.
        if (!product) throw new NotFoundException(`Mahsulot topilmadi: ID ${item.product_id}`);
        products.set(item.product_id, product);
      }

      const itemRows = dto.items.map((item) => ({
        product_id: item.product_id,
        quantity: item.quantity,
        purchase_price: item.purchase_price,
        total_price: round2(item.quantity * item.purchase_price),
      }));
      const totalAmount = round2(itemRows.reduce((sum, row) => sum + row.total_price, 0));

      const supply = await manager.save(
        manager.create(Supply, {
          store_id: storeId,
          supplier_id: supplier.id,
          warehouse_id: warehouse.id,
          invoice_number: dto.invoice_number,
          total_amount: totalAmount,
          paid_amount: 0,
          status: SupplyStatus.OCHIQ,
          note: dto.note ?? null,
          created_by: actor.id,
        }),
      );

      await manager.save(
        SupplyItem,
        itemRows.map((row) => manager.create(SupplyItem, { ...row, supply_id: supply.id })),
      );

      for (const row of itemRows) {
        // NACHALNIK KO'RIGI (DAT-02/RET-05 kelishmovchiligi) — faktura
        // tasdiqlanganda `products.purchase_price` o'rtacha og'irlikli
        // usulda qayta hisoblanadi (mantiq `ProductsService` ichida,
        // `products.service.ts`dagi `applyIncomingSupply()`ga qarang).
        // Stock qatori hali YANGILANMAGAN bo'lishi SHART — shu metod
        // "shu partiyadan oldingi" qoldiqni o'qiydi.
        await this.productsService.applyIncomingSupply(manager, row.product_id, row.quantity, row.purchase_price, actor);

        let stock = await manager
          .createQueryBuilder(Stock, 'stock')
          .setLock('pessimistic_write')
          .where('stock.product_id = :productId AND stock.warehouse_id = :warehouseId', {
            productId: row.product_id,
            warehouseId: warehouse.id,
          })
          .getOne();

        if (!stock) {
          stock = await manager.save(
            manager.create(Stock, { store_id: storeId, product_id: row.product_id, warehouse_id: warehouse.id, quantity: 0 }),
          );
        }
        stock.quantity = Math.round((Number(stock.quantity) + row.quantity) * 1000) / 1000;
        await manager.save(stock);

        await manager.save(
          StockMovement,
          manager.create(StockMovement, {
            store_id: storeId,
            product_id: row.product_id,
            warehouse_id: warehouse.id,
            type: MovementType.KIRIM,
            quantity: row.quantity,
            unit_price: row.purchase_price,
            reference_type: MovementReference.SUPPLY,
            reference_id: supply.id,
            note: `Faktura ${dto.invoice_number}`,
            user_id: actor.id,
          }),
        );
      }

      return supply.id;
    });

    return this.findOne(savedId, actor);
  }

  private async itemCountsFor(supplyIds: number[]): Promise<Map<number, number>> {
    if (supplyIds.length === 0) return new Map();
    const rows = await this.supplyItems
      .createQueryBuilder('si')
      .select('si.supply_id', 'supply_id')
      .addSelect('COUNT(*)', 'count')
      .where('si.supply_id IN (:...ids)', { ids: supplyIds })
      .groupBy('si.supply_id')
      .getRawMany<{ supply_id: number; count: string }>();
    return new Map(rows.map((row) => [Number(row.supply_id), Number(row.count)]));
  }
}
