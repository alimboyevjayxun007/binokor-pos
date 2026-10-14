import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type { AuthUser } from '../../common/index.js';
import { paginated, type ListMeta } from '../../common/index.js';
import {
  Product, Stock, StockMovement, Warehouse,
} from '../../database/entities/index.js';
import { MovementType } from '../../database/entities/enums.js';
import type { CreateStockMovementDto } from './dto/create-stock-movement.dto.js';
import type { StockMovementQueryDto } from './dto/stock-movement-query.dto.js';

@Injectable()
export class StockMovementsService {
  constructor(
    @InjectRepository(StockMovement) private readonly movements: Repository<StockMovement>,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(query: StockMovementQueryDto): Promise<{ data: StockMovement[]; meta: ListMeta }> {
    const qb = this.movements
      .createQueryBuilder('movement')
      .leftJoinAndSelect('movement.product', 'product')
      .leftJoinAndSelect('product.unit', 'unit')
      .leftJoinAndSelect('movement.warehouse', 'warehouse')
      .leftJoinAndSelect('movement.user', 'user');

    if (query.type) qb.andWhere('movement.type = :type', { type: query.type });
    if (query.warehouseId !== undefined) qb.andWhere('movement.warehouse_id = :warehouseId', { warehouseId: query.warehouseId });
    if (query.productId !== undefined) qb.andWhere('movement.product_id = :productId', { productId: query.productId });
    if (query.from) qb.andWhere('movement.created_at >= :from', { from: new Date(`${query.from}T00:00:00.000Z`) });
    if (query.to) qb.andWhere('movement.created_at <= :to', { to: new Date(`${query.to}T23:59:59.999Z`) });
    if (query.search) {
      qb.andWhere('(product.name ILIKE :q OR product.sku ILIKE :q)', { q: `%${query.search}%` });
    }

    qb.orderBy('movement.created_at', 'DESC');
    qb.skip(query.skip).take(query.limit ?? 20);

    const [rows, total] = await qb.getManyAndCount();
    return paginated(rows, total, query);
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
  async create(dto: CreateStockMovementDto, actor: AuthUser): Promise<StockMovement> {
    const savedId = await this.dataSource.transaction(async (manager) => {
      const product = await manager.findOne(Product, { where: { id: dto.product_id } });
      if (!product) throw new NotFoundException('Mahsulot topilmadi');

      const warehouse = await manager.findOne(Warehouse, { where: { id: dto.warehouse_id } });
      if (!warehouse) throw new NotFoundException('Ombor topilmadi');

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
          manager.create(Stock, { product_id: dto.product_id, warehouse_id: dto.warehouse_id, quantity: 0 }),
        );
      }

      const sign = dto.type === MovementType.KIRIM ? 1 : -1;
      const nextQuantity = Number(stock.quantity) + sign * dto.quantity;

      if (nextQuantity < 0) {
        throw new ConflictException(`Omborda yetarli qoldiq yo'q: ${product.name}`);
      }

      stock.quantity = nextQuantity;
      await manager.save(stock);

      const movement = manager.create(StockMovement, {
        product_id: dto.product_id,
        warehouse_id: dto.warehouse_id,
        type: dto.type,
        quantity: dto.quantity,
        unit_price: dto.unit_price ?? 0,
        reference_type: dto.reference_type ?? null,
        reference_id: null,
        note: dto.note ?? null,
        user_id: actor.id,
      });
      const saved = await manager.save(movement);
      return saved.id;
    });

    return (await this.movements.findOne({
      where: { id: savedId },
      relations: { product: { unit: true }, warehouse: true, user: true },
    }))!;
  }
}
