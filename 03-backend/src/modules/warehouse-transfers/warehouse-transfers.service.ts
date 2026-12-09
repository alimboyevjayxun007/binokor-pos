import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import type { AuthUser } from '../../common/index.js';
import {
  addStableOrder, isWarehouseInScope, paginated, resolveOwnWarehouseIds, warehouseScopeSql, type ListMeta,
} from '../../common/index.js';
import {
  MovementReference, MovementType, Product, Stock, StockMovement, TransferStatus, Unit, User,
  Warehouse, WarehouseTransfer, WarehouseTransferItem,
} from '../../database/entities/index.js';
import type { CreateTransferDto } from './dto/create-transfer.dto.js';
import type { ReceiveTransferDto } from './dto/receive-transfer.dto.js';
import type { QueryTransferDto } from './dto/query-transfer.dto.js';

/* ===== Javobda ko'rsatiladigan qisqartirilgan bog'lanishlar ===== */

type WarehouseBrief = Pick<Warehouse, 'id' | 'name'>;
type UserBrief = Pick<User, 'id' | 'full_name'>;
// `stock-movements.service.ts`dagi `MovementProductBrief` bilan BIR XIL
// naqsh — bu yerda narx umuman kerak emas, shuning uchun rolga qaramasdan
// har doim shu to'rt maydonga qisqartiriladi.
type ProductBrief = Pick<Product, 'id' | 'name' | 'sku'> & { unit?: Pick<Unit, 'id' | 'name' | 'short_name'> };

export interface TransferItemDetail {
  id: number;
  transfer_id: number;
  product_id: number;
  quantity: number;
  received_quantity: number | null;
  product?: ProductBrief;
}

export interface TransferListItem {
  id: number;
  from_warehouse_id: number;
  to_warehouse_id: number;
  status: TransferStatus;
  sent_by: number;
  received_by: number | null;
  sent_at: Date;
  received_at: Date | null;
  note: string | null;
  from_warehouse?: WarehouseBrief;
  to_warehouse?: WarehouseBrief;
  sender?: UserBrief;
  receiver?: UserBrief | null;
  item_count: number;
}

export interface TransferDetail extends Omit<TransferListItem, 'item_count'> {
  items: TransferItemDetail[];
}

const TRANSFER_NOT_FOUND = "Ko'chirish hujjati topilmadi";

/** ADR-12 — a transfer is visible when the source OR the target warehouse is in scope. */
function touchesScope(scope: readonly number[] | null, fromId: number, toId: number): boolean {
  return isWarehouseInScope(scope, fromId) || isWarehouseInScope(scope, toId);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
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

function toListItem(transfer: WarehouseTransfer, itemCount: number): TransferListItem {
  return {
    id: transfer.id,
    from_warehouse_id: transfer.from_warehouse_id,
    to_warehouse_id: transfer.to_warehouse_id,
    status: transfer.status,
    sent_by: transfer.sent_by,
    received_by: transfer.received_by,
    sent_at: transfer.sent_at,
    received_at: transfer.received_at,
    note: transfer.note,
    from_warehouse: transfer.from_warehouse ? pickWarehouse(transfer.from_warehouse) : undefined,
    to_warehouse: transfer.to_warehouse ? pickWarehouse(transfer.to_warehouse) : undefined,
    sender: transfer.sender ? pickUser(transfer.sender) : undefined,
    receiver: transfer.receiver ? pickUser(transfer.receiver) : null,
    item_count: itemCount,
  };
}

function toDetail(transfer: WarehouseTransfer): TransferDetail {
  return {
    id: transfer.id,
    from_warehouse_id: transfer.from_warehouse_id,
    to_warehouse_id: transfer.to_warehouse_id,
    status: transfer.status,
    sent_by: transfer.sent_by,
    received_by: transfer.received_by,
    sent_at: transfer.sent_at,
    received_at: transfer.received_at,
    note: transfer.note,
    from_warehouse: transfer.from_warehouse ? pickWarehouse(transfer.from_warehouse) : undefined,
    to_warehouse: transfer.to_warehouse ? pickWarehouse(transfer.to_warehouse) : undefined,
    sender: transfer.sender ? pickUser(transfer.sender) : undefined,
    receiver: transfer.receiver ? pickUser(transfer.receiver) : null,
    items: (transfer.items ?? []).map((item) => ({
      id: item.id,
      transfer_id: item.transfer_id,
      product_id: item.product_id,
      quantity: item.quantity,
      received_quantity: item.received_quantity,
      product: item.product ? pickProduct(item.product) : undefined,
    })),
  };
}

/**
 * RET-06 — filiallararo tovar ko'chirish.
 *
 * `TransferStatus.YUBORILDI` — yaratilgandan qabul qilinguncha (yoki bekor
 * qilinguncha) bo'lgan yagona "yo'lda" holati. ACCEPTANCE.md'ning "chekka
 * holatlar" bandi buni so'zma-so'z "YOLDA holatni bekor qilish" deb
 * ataydi — kodda alohida `YOLDA` o'tishi YO'Q (faktik enum qiymatida
 * saqlanib qolgan, lekin hech bir amal uni ishlatmaydi): yuborilgan
 * zahoti tovar jismonan yo'lda, shuning uchun "yuborildi" va "yo'lda" bu
 * yerda bitta bosqich.
 */
@Injectable()
export class WarehouseTransfersService {
  constructor(
    @InjectRepository(WarehouseTransfer) private readonly transfers: Repository<WarehouseTransfer>,
    @InjectRepository(WarehouseTransferItem) private readonly transferItems: Repository<WarehouseTransferItem>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async findAll(query: QueryTransferDto, currentUser: AuthUser): Promise<{ data: TransferListItem[]; meta: ListMeta }> {
    const qb = this.transfers
      .createQueryBuilder('t')
      .leftJoinAndSelect('t.from_warehouse', 'from_warehouse')
      .leftJoinAndSelect('t.to_warehouse', 'to_warehouse')
      .leftJoinAndSelect('t.sender', 'sender')
      .leftJoinAndSelect('t.receiver', 'receiver')
      // MT-02/MT-03 — `storeId` FAQAT tokendan.
      .where('t.store_id = :storeId', { storeId: currentUser.storeId });

    // ADR-12 — OMBORCHI sees a transfer when he manages its source OR target warehouse.
    const scope = await resolveOwnWarehouseIds(this.dataSource.manager, currentUser);
    if (scope !== null) {
      qb.andWhere(`(${warehouseScopeSql('t.from_warehouse_id', scope)} OR ${warehouseScopeSql('t.to_warehouse_id', scope)})`);
    }

    if (query.fromWarehouseId !== undefined) qb.andWhere('t.from_warehouse_id = :v', { v: query.fromWarehouseId });
    if (query.toWarehouseId !== undefined) qb.andWhere('t.to_warehouse_id = :v', { v: query.toWarehouseId });
    if (query.status) qb.andWhere('t.status = :status', { status: query.status });

    qb.orderBy('t.sent_at', 'DESC').skip(query.skip).take(query.limit ?? 20);
    addStableOrder(qb, 't.id', 'DESC');

    const [rows, total] = await qb.getManyAndCount();
    const counts = await this.itemCountsFor(rows.map((row) => row.id));
    const data = rows.map((row) => toListItem(row, counts.get(row.id) ?? 0));
    return paginated(data, total, query);
  }

  async findOne(id: number, currentUser: AuthUser): Promise<TransferDetail> {
    const transfer = await this.loadDetail(this.dataSource.manager, id, currentUser.storeId);
    // ADR-12 — a transfer touching none of the keeper's warehouses does not exist for him (404).
    const scope = await resolveOwnWarehouseIds(this.dataSource.manager, currentUser);
    if (!touchesScope(scope, transfer.from_warehouse_id, transfer.to_warehouse_id)) {
      throw new NotFoundException(TRANSFER_NOT_FOUND);
    }
    return transfer;
  }

  /**
   * `POST /warehouse-transfers` — darhol `from_warehouse_id`dan CHIQIM,
   * status `YUBORILDI`. `to_warehouse_id`ga hali KIRIM YO'Q — tovar yo'lda.
   */
  async create(dto: CreateTransferDto, actor: AuthUser): Promise<TransferDetail> {
    if (dto.from_warehouse_id === dto.to_warehouse_id) {
      throw new BadRequestException("Bir xil ombordan o'ziga ko'chirish mumkin emas");
    }

    const storeId = actor.storeId!;
    const savedId = await this.dataSource.transaction(async (manager) => {
      // MT-05 (ACCEPTANCE-2.md) — IKKI tomon HAM so'rov egasining
      // `storeId`siga tegishli ekani tekshiriladi: ikkisi ham AYNAN SHU
      // `storeId` bilan izlanadi, shuning uchun bir-biriga ham avtomatik
      // mos (boshqa do'konga "ko'chirish" tushunchasi UMUMAN yo'q).
      const fromWarehouse = await manager.findOne(Warehouse, { where: { id: dto.from_warehouse_id, store_id: storeId } });
      if (!fromWarehouse) throw new NotFoundException("Jo'natuvchi ombor topilmadi");

      const toWarehouse = await manager.findOne(Warehouse, { where: { id: dto.to_warehouse_id, store_id: storeId } });
      if (!toWarehouse) throw new NotFoundException('Qabul qiluvchi ombor topilmadi');

      // ADR-12 — OMBORCHI may send only from a warehouse he manages.
      const scope = await resolveOwnWarehouseIds(manager, actor);
      if (!isWarehouseInScope(scope, fromWarehouse.id)) {
        throw new ForbiddenException("Jo'natuvchi ombor sizga biriktirilmagan");
      }

      const prepared: { product: Product; stock: Stock; quantity: number }[] = [];
      for (const item of dto.items) {
        const product = await manager.findOne(Product, { where: { id: item.product_id, store_id: storeId } });
        // MT-03 (ACCEPTANCE-2.md) — `orders.service.ts` bilan BIR XIL:
        // boshqa do'konning (yoki umuman mavjud bo'lmagan) mahsuloti 404
        // qaytaradi, 400 EMAS. Tenant chegarasida "mavjudligini oshkor
        // qilmaslik" qoidasi butun kod bazasida izchil bo'lishi kerak —
        // ORD navbatida `orders` tuzatilganda bu ikki servis doiradan
        // tashqarida qolib, yangi izchilsizlik hosil qilgan edi.
        if (!product) throw new NotFoundException(`Mahsulot topilmadi: ID ${item.product_id}`);

        const stock = await manager
          .createQueryBuilder(Stock, 'stock')
          .setLock('pessimistic_write')
          .where('stock.product_id = :productId AND stock.warehouse_id = :warehouseId', {
            productId: product.id,
            warehouseId: fromWarehouse.id,
          })
          .getOne();

        const available = stock?.quantity ?? 0;
        if (available < item.quantity) {
          throw new ConflictException(`Omborda yetarli qoldiq yo'q: ${product.name}`);
        }
        prepared.push({ product, stock: stock as Stock, quantity: item.quantity });
      }

      const transfer = await manager.save(
        manager.create(WarehouseTransfer, {
          store_id: storeId,
          from_warehouse_id: fromWarehouse.id,
          to_warehouse_id: toWarehouse.id,
          status: TransferStatus.YUBORILDI,
          sent_by: actor.id,
          received_by: null,
          received_at: null,
          note: dto.note ?? null,
        }),
      );

      await manager.save(
        WarehouseTransferItem,
        prepared.map((line) => manager.create(WarehouseTransferItem, {
          transfer_id: transfer.id,
          product_id: line.product.id,
          quantity: line.quantity,
          received_quantity: null,
        })),
      );

      for (const line of prepared) {
        line.stock.quantity = round3(line.stock.quantity - line.quantity);
        await manager.save(Stock, line.stock);

        await manager.save(
          StockMovement,
          manager.create(StockMovement, {
            store_id: storeId,
            product_id: line.product.id,
            warehouse_id: fromWarehouse.id,
            type: MovementType.CHIQIM,
            quantity: line.quantity,
            unit_price: 0,
            reference_type: MovementReference.TRANSFER,
            reference_id: transfer.id,
            note: `Ko'chirish #${transfer.id} -> ${toWarehouse.name}`,
            user_id: actor.id,
          }),
        );
      }

      return transfer.id;
    });

    return this.findOne(savedId, actor);
  }

  /**
   * `PATCH /warehouse-transfers/:id/receive` — qabul qiluvchi omborga
   * KIRIM yozadi. Qabul qilingan miqdor yuborilganidan KAM bo'lsa, farq
   * yo'qotish sifatida qoladi — HECH QACHON qaytarilmaydi (`from`ga yana
   * KIRIM yozilmaydi), faqat `received_quantity` qatorida qoladi. Kim
   * yuborgani (`sent_by`) va kim qabul qilgani (`received_by`) hujjatda
   * saqlanadi.
   */
  async receive(id: number, dto: ReceiveTransferDto, actor: AuthUser): Promise<TransferDetail> {
    await this.dataSource.transaction(async (manager) => {
      // Nachalnik ko'rigi (RET-06, parallel receive bug): avval `transfer`
      // qatorining O'ZINI `pessimistic_write` bilan qulflaymiz, STATUS
      // TEKSHIRUVIDAN OLDIN. Aks holda ikki bir vaqtdagi `/receive` so'rovi
      // ikkisi ham status hali `YUBORILDI` ekanini ko'rib (birinchisi hali
      // commit qilmagan) tekshiruvdan o'tib ketadi va faqat keyingi `Stock`
      // qulfida navbatga turadi — natijada qoldiq BIR NECHA MAROTABA
      // oshadi (o'lchandi: 8 parallel so'rov -> 4 marta muvaffaqiyatli,
      // qoldiq 4x oshgan). `items` munosabati bilan birga `findOne`
      // chaqirilganda TypeORM `LEFT JOIN`ga `FOR UPDATE` qo'shib bo'lmaydi
      // (Postgres xatosi), shuning uchun avval faqat `transfer`ni qulflab
      // o'qiymiz, qatorlarni alohida so'rov bilan olamiz.
      const transfer = await manager
        .createQueryBuilder(WarehouseTransfer, 't')
        .setLock('pessimistic_write')
        .where('t.id = :id', { id })
        .andWhere('t.store_id = :storeId', { storeId: actor.storeId ?? -1 })
        .getOne();
      if (!transfer) throw new NotFoundException(TRANSFER_NOT_FOUND);

      // ADR-12 — OMBORCHI receives only into a warehouse he manages.
      const scope = await resolveOwnWarehouseIds(manager, actor);
      if (!touchesScope(scope, transfer.from_warehouse_id, transfer.to_warehouse_id)) {
        throw new NotFoundException(TRANSFER_NOT_FOUND);
      }
      if (!isWarehouseInScope(scope, transfer.to_warehouse_id)) {
        throw new ForbiddenException('Qabul qiluvchi ombor sizga biriktirilmagan');
      }

      if (transfer.status !== TransferStatus.YUBORILDI) {
        throw new ConflictException("Bu hujjat allaqachon qabul qilingan yoki bekor qilingan");
      }

      const items = await manager.find(WarehouseTransferItem, { where: { transfer_id: id } });

      const overrides = new Map((dto.items ?? []).map((item) => [item.product_id, item.received_quantity]));

      for (const item of items) {
        const requested = overrides.has(item.product_id) ? overrides.get(item.product_id)! : item.quantity;
        if (requested > item.quantity) {
          throw new BadRequestException(
            `Qabul qilingan miqdor yuborilganidan ko'p bo'lishi mumkin emas (mahsulot ID ${item.product_id})`,
          );
        }
        const receivedQty = round3(requested);
        item.received_quantity = receivedQty;
        await manager.save(item);

        if (receivedQty > 0) {
          let stock = await manager
            .createQueryBuilder(Stock, 'stock')
            .setLock('pessimistic_write')
            .where('stock.product_id = :productId AND stock.warehouse_id = :warehouseId', {
              productId: item.product_id,
              warehouseId: transfer.to_warehouse_id,
            })
            .getOne();

          if (!stock) {
            stock = await manager.save(
              manager.create(Stock, {
                store_id: transfer.store_id, product_id: item.product_id, warehouse_id: transfer.to_warehouse_id, quantity: 0,
              }),
            );
          }
          stock.quantity = round3(stock.quantity + receivedQty);
          await manager.save(stock);

          await manager.save(
            StockMovement,
            manager.create(StockMovement, {
              store_id: transfer.store_id,
              product_id: item.product_id,
              warehouse_id: transfer.to_warehouse_id,
              type: MovementType.KIRIM,
              quantity: receivedQty,
              unit_price: 0,
              reference_type: MovementReference.TRANSFER,
              reference_id: transfer.id,
              note: `Ko'chirish #${transfer.id} qabul qilindi`,
              user_id: actor.id,
            }),
          );
        }
      }

      transfer.status = TransferStatus.QABUL_QILINDI;
      transfer.received_by = actor.id;
      transfer.received_at = new Date();
      await manager.save(transfer);
    });

    return this.findOne(id, actor);
  }

  /** `PATCH /warehouse-transfers/:id/cancel` — faqat `YUBORILDI` (yo'lda) holatda. `from`ga ortga KIRIM. */
  async cancel(id: number, actor: AuthUser): Promise<TransferDetail> {
    await this.dataSource.transaction(async (manager) => {
      // Xuddi `receive()`dagi kabi — `transfer` qatori STATUS
      // TEKSHIRUVIDAN OLDIN qulflanadi. Shu bir xil qulf tufayli bir vaqtda
      // kelgan `receive` va `cancel` so'rovlari (manager ko'rigi, 1b-band)
      // ham endi bir-birini kutadi: ikkinchisi birinchisi commit qilgandan
      // keyingi (allaqachon o'zgargan) statusni ko'radi va mos `409` oladi.
      const transfer = await manager
        .createQueryBuilder(WarehouseTransfer, 't')
        .setLock('pessimistic_write')
        .where('t.id = :id', { id })
        .andWhere('t.store_id = :storeId', { storeId: actor.storeId ?? -1 })
        .getOne();
      if (!transfer) throw new NotFoundException(TRANSFER_NOT_FOUND);

      // ADR-12 — cancelling needs one of the transfer's warehouses to be his.
      const scope = await resolveOwnWarehouseIds(manager, actor);
      if (!touchesScope(scope, transfer.from_warehouse_id, transfer.to_warehouse_id)) {
        throw new NotFoundException(TRANSFER_NOT_FOUND);
      }

      if (transfer.status !== TransferStatus.YUBORILDI) {
        throw new ConflictException("Faqat yo'ldagi (hali qabul qilinmagan) hujjatni bekor qilish mumkin");
      }

      const items = await manager.find(WarehouseTransferItem, { where: { transfer_id: id } });

      for (const item of items) {
        let stock = await manager
          .createQueryBuilder(Stock, 'stock')
          .setLock('pessimistic_write')
          .where('stock.product_id = :productId AND stock.warehouse_id = :warehouseId', {
            productId: item.product_id,
            warehouseId: transfer.from_warehouse_id,
          })
          .getOne();

        if (!stock) {
          stock = await manager.save(
            manager.create(Stock, {
              store_id: transfer.store_id, product_id: item.product_id, warehouse_id: transfer.from_warehouse_id, quantity: 0,
            }),
          );
        }
        stock.quantity = round3(stock.quantity + item.quantity);
        await manager.save(stock);

        await manager.save(
          StockMovement,
          manager.create(StockMovement, {
            store_id: transfer.store_id,
            product_id: item.product_id,
            warehouse_id: transfer.from_warehouse_id,
            type: MovementType.KIRIM,
            quantity: item.quantity,
            unit_price: 0,
            reference_type: MovementReference.TRANSFER,
            reference_id: transfer.id,
            note: `Ko'chirish #${transfer.id} bekor qilindi`,
            user_id: actor.id,
          }),
        );
      }

      transfer.status = TransferStatus.BEKOR_QILINGAN;
      await manager.save(transfer);
    });

    return this.findOne(id, actor);
  }

  private async loadDetail(manager: EntityManager, id: number, storeId: number | null): Promise<TransferDetail> {
    const transfer = await manager.findOne(WarehouseTransfer, {
      where: { id, store_id: storeId ?? -1 },
      relations: {
        from_warehouse: true, to_warehouse: true, sender: true, receiver: true,
        items: { product: { unit: true } },
      },
    });
    if (!transfer) throw new NotFoundException(TRANSFER_NOT_FOUND);
    return toDetail(transfer);
  }

  private async itemCountsFor(transferIds: number[]): Promise<Map<number, number>> {
    if (transferIds.length === 0) return new Map();
    const rows = await this.transferItems
      .createQueryBuilder('ti')
      .select('ti.transfer_id', 'transfer_id')
      .addSelect('COUNT(*)', 'count')
      .where('ti.transfer_id IN (:...ids)', { ids: transferIds })
      .groupBy('ti.transfer_id')
      .getRawMany<{ transfer_id: number; count: string }>();
    return new Map(rows.map((row) => [Number(row.transfer_id), Number(row.count)]));
  }
}
