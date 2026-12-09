import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type { AuthUser } from '../../common/index.js';
import {
  addStableOrder, canSeeMoney, isWarehouseInScope, paginated, resolveOwnWarehouseIds, warehouseScopeSql,
  type ListMeta,
} from '../../common/index.js';
import {
  Product, Stock, StockMovement, Unit, User, Warehouse,
} from '../../database/entities/index.js';
import { MovementType } from '../../database/entities/enums.js';
import type { CreateStockMovementDto } from './dto/create-stock-movement.dto.js';
import type { StockMovementQueryDto } from './dto/stock-movement-query.dto.js';

/* ===== Javobda ko'rsatiladigan qisqartirilgan bog'lanishlar ===== */

type MovementProductBrief = Pick<Product, 'id' | 'name' | 'sku'> & {
  unit?: Pick<Unit, 'id' | 'name' | 'short_name'>;
};
type MovementWarehouseBrief = Pick<Warehouse, 'id' | 'name'>;
type MovementUserBrief = Pick<User, 'id' | 'full_name'>;

/**
 * `GET`/`POST /stock-movements` javobi.
 *
 * SEC-02 (ACCEPTANCE.md, B-bo'lim) — `movement.product`ni to'liq entity
 * sifatida qaytarish `purchase_price`ni BARCHA rollarga (shu jumladan
 * OMBORCHI/SOTUVCHI, chunki ular ham shu endpointdan foydalanadi) oshkor
 * qilib yuborardi. `orders.service.ts` dagi `ProductBrief` bilan BIR XIL
 * g'oyada mahsulot faqat `{id,name,sku,unit}` gacha qisqartiriladi — rolga
 * qarab emas, chunki tannarx bu yerda umuman kerak emas.
 */
export interface StockMovementListItem {
  id: number;
  product_id: number;
  warehouse_id: number;
  type: StockMovement['type'];
  quantity: number;
  /** ADR-12 — omitted for OMBORCHI (no money). */
  unit_price?: number;
  reference_type: StockMovement['reference_type'];
  reference_id: number | null;
  note: string | null;
  user_id: number;
  created_at: Date;
  /** RET-07 — faqat `KORREKSIYA` uchun ma'noga ega (qarang: `create()`). */
  is_increase: boolean | null;
  product?: MovementProductBrief;
  warehouse?: MovementWarehouseBrief;
  user?: MovementUserBrief;
}

/** Mahsulotni qisqartirib qoladi — `purchase_price` HECH QACHON chiqarilmaydi. */
function pickMovementProduct(product: Product): MovementProductBrief {
  return {
    id: product.id,
    name: product.name,
    sku: product.sku,
    unit: product.unit
      ? { id: product.unit.id, name: product.unit.name, short_name: product.unit.short_name }
      : undefined,
  };
}

function pickMovementWarehouse(warehouse: Warehouse): MovementWarehouseBrief {
  return { id: warehouse.id, name: warehouse.name };
}

function pickMovementUser(user: User): MovementUserBrief {
  return { id: user.id, full_name: user.full_name };
}

function toMovementListItem(movement: StockMovement, withMoney: boolean): StockMovementListItem {
  const item: StockMovementListItem = {
    id: movement.id,
    product_id: movement.product_id,
    warehouse_id: movement.warehouse_id,
    type: movement.type,
    quantity: movement.quantity,
    unit_price: movement.unit_price,
    reference_type: movement.reference_type,
    reference_id: movement.reference_id,
    note: movement.note,
    user_id: movement.user_id,
    created_at: movement.created_at,
    is_increase: movement.is_increase,
    product: movement.product ? pickMovementProduct(movement.product) : undefined,
    warehouse: movement.warehouse ? pickMovementWarehouse(movement.warehouse) : undefined,
    user: movement.user ? pickMovementUser(movement.user) : undefined,
  };
  if (!withMoney) delete item.unit_price;
  return item;
}

@Injectable()
export class StockMovementsService {
  constructor(
    @InjectRepository(StockMovement) private readonly movements: Repository<StockMovement>,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(query: StockMovementQueryDto, currentUser: AuthUser): Promise<{ data: StockMovementListItem[]; meta: ListMeta }> {
    const qb = this.movements
      .createQueryBuilder('movement')
      .leftJoinAndSelect('movement.product', 'product')
      .leftJoinAndSelect('product.unit', 'unit')
      .leftJoinAndSelect('movement.warehouse', 'warehouse')
      .leftJoinAndSelect('movement.user', 'user')
      // MT-02/MT-03 — `storeId` FAQAT tokendan.
      .where('movement.store_id = :storeId', { storeId: currentUser.storeId });

    // ADR-12 — OMBORCHI sees only the movements of the warehouses he manages.
    const scope = await resolveOwnWarehouseIds(this.dataSource.manager, currentUser);
    if (scope !== null) qb.andWhere(warehouseScopeSql('movement.warehouse_id', scope));

    if (query.type) qb.andWhere('movement.type = :type', { type: query.type });
    if (query.warehouseId !== undefined) qb.andWhere('movement.warehouse_id = :warehouseId', { warehouseId: query.warehouseId });
    if (query.productId !== undefined) qb.andWhere('movement.product_id = :productId', { productId: query.productId });
    if (query.from) qb.andWhere('movement.created_at >= :from', { from: new Date(`${query.from}T00:00:00.000Z`) });
    if (query.to) qb.andWhere('movement.created_at <= :to', { to: new Date(`${query.to}T23:59:59.999Z`) });
    if (query.search) {
      qb.andWhere('(product.name ILIKE :q OR product.sku ILIKE :q)', { q: `%${query.search}%` });
    }

    qb.orderBy('movement.created_at', 'DESC');
    addStableOrder(qb, 'movement.id', 'DESC');
    qb.skip(query.skip).take(query.limit ?? 20);

    const [rows, total] = await qb.getManyAndCount();
    const withMoney = canSeeMoney(currentUser.role);
    return paginated(rows.map((row) => toMovementListItem(row, withMoney)), total, query);
  }

  /**
   * Kirim/chiqim/korreksiya yaratadi — brief 5.1-5.3 va vazifa ko'rsatmasiga
   * ko'ra BUTUNLAY bitta tranzaksiya ichida:
   *  1) mahsulot va ombor mavjudligini tekshiradi;
   *  2) `stock` qatorini `pessimistic_write` lock bilan o'qiydi (yo'q bo'lsa
   *     0 qoldiq bilan yaratadi) — parallel so'rovlar bir-birini buzmasligi
   *     uchun;
   *  3) KIRIM qoldiqni oshiradi, CHIQIM/KORREKSIYA kamaytiradi;
   *  4) natija manfiy bo'lsa — `ConflictException`, tranzaksiya bekor qilinadi;
   *  5) `stock` yangilanadi va `stock_movements`ga yozuv qo'shiladi.
   */
  async create(dto: CreateStockMovementDto, actor: AuthUser): Promise<StockMovementListItem> {
    const storeId = actor.storeId ?? -1;
    const savedId = await this.dataSource.transaction(async (manager) => {
      const product = await manager.findOne(Product, { where: { id: dto.product_id, store_id: storeId } });
      if (!product) throw new NotFoundException('Mahsulot topilmadi');

      const warehouse = await manager.findOne(Warehouse, { where: { id: dto.warehouse_id, store_id: storeId } });
      if (!warehouse) throw new NotFoundException('Ombor topilmadi');

      // ADR-12 — OMBORCHI may only move stock of a warehouse he manages.
      const scope = await resolveOwnWarehouseIds(manager, actor);
      if (!isWarehouseInScope(scope, warehouse.id)) {
        throw new ForbiddenException('Bu ombor sizga biriktirilmagan');
      }

      let stock = await manager
        .createQueryBuilder(Stock, 'stock')
        .setLock('pessimistic_write')
        .where('stock.product_id = :productId AND stock.warehouse_id = :warehouseId', {
          productId: dto.product_id,
          warehouseId: dto.warehouse_id,
        })
        .getOne();

      if (!stock) {
        stock = await manager.save(
          manager.create(Stock, { store_id: storeId, product_id: dto.product_id, warehouse_id: dto.warehouse_id, quantity: 0 }),
        );
      }

      // RET-07 (ACCEPTANCE.md, D-bo'lim): ilgari `KORREKSIYA` doim `sign=-1`
      // edi — inventarizatsiyada chiqqan ORTIQCHA tovarni musbat korreksiya
      // bilan kiritib bo'lmasdi. Endi `KORREKSIYA` uchun yo'nalishni
      // `dto.is_increase` aniqlaydi (`true` -> qo'shish), berilmasa `false`
      // bilan bir xil — eski xatti-harakat (faqat ayirish) o'ZGARMAYDI.
      // `KIRIM`/`CHIQIM` uchun bu maydon e'tiborga olinmaydi.
      const isIncreasingCorrection = dto.type === MovementType.KORREKSIYA && dto.is_increase === true;
      const sign = dto.type === MovementType.KIRIM || isIncreasingCorrection ? 1 : -1;
      const nextQuantity = Number(stock.quantity) + sign * dto.quantity;

      if (nextQuantity < 0) {
        throw new ConflictException(`Omborda yetarli qoldiq yo'q: ${product.name}`);
      }

      stock.quantity = nextQuantity;
      await manager.save(stock);

      const movement = manager.create(StockMovement, {
        store_id: storeId,
        product_id: dto.product_id,
        warehouse_id: dto.warehouse_id,
        type: dto.type,
        quantity: dto.quantity,
        unit_price: dto.unit_price ?? 0,
        reference_type: dto.reference_type ?? null,
        reference_id: null,
        note: dto.note ?? null,
        user_id: actor.id,
        is_increase: dto.type === MovementType.KORREKSIYA ? (dto.is_increase ?? false) : null,
      });
      const saved = await manager.save(movement);
      return saved.id;
    });

    const saved = await this.movements.findOne({
      where: { id: savedId, store_id: storeId },
      relations: { product: { unit: true }, warehouse: true, user: true },
    });
    // Yangi saqlangan yozuv — topilmasligi mumkin emas, lekin `NotFoundException`
    // bilan (shovqinli `!` o'rniga) aniqroq xato berish uchun tekshiriladi.
    if (!saved) throw new NotFoundException('Ombor harakati topilmadi');
    return toMovementListItem(saved, canSeeMoney(actor.role));
  }
}
