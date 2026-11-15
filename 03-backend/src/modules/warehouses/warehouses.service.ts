import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, MoreThan, Repository } from 'typeorm';
import {
  Order, Product, Stock, StockMovement, User, Warehouse,
} from '../../database/entities/index.js';
import { paginated, type ListMeta } from '../../common/index.js';
import type { CreateWarehouseDto, UpdateWarehouseDto, WarehouseQueryDto } from './dto/warehouse.dto.js';

/** API javobida ko'rinadigan ombor shakli — `manager` faqat id + full_name. */
export interface WarehouseResponse {
  id: number;
  name: string;
  address: string | null;
  manager_id: number | null;
  is_active: boolean;
  created_at: Date;
  manager: { id: number; full_name: string } | null;
}

@Injectable()
export class WarehousesService {
  constructor(
    @InjectRepository(Warehouse) private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(Stock) private readonly stockRepo: Repository<Stock>,
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(StockMovement) private readonly movementRepo: Repository<StockMovement>,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(query: WarehouseQueryDto): Promise<{ data: WarehouseResponse[]; meta: ListMeta }> {
    const qb = this.warehouses.createQueryBuilder('warehouse').leftJoinAndSelect('warehouse.manager', 'manager');

    if (query.search) {
      qb.andWhere('(warehouse.name ILIKE :q OR warehouse.address ILIKE :q)', { q: `%${query.search}%` });
    }
    if (query.isActive !== undefined) {
      qb.andWhere('warehouse.is_active = :isActive', { isActive: query.isActive });
    }

    // Omborlar — ma'lumotnoma ro'yxati, shuning uchun standart tartib
    // yaratilish ketma-ketligi (id ASC): Markaziy ombor birinchi bo'ladi.
    // `created_at DESC` bu yerda noto'g'ri bo'lardi — eng yangi filial
    // ro'yxat boshida turib, formalarda standart tanlov bo'lib qolardi.
    if (query.sortBy === 'name') {
      qb.orderBy('warehouse.name', query.sortOrder ?? 'ASC');
    } else if (query.sortBy === 'created_at') {
      qb.orderBy('warehouse.created_at', query.sortOrder ?? 'DESC');
    } else {
      qb.orderBy('warehouse.id', 'ASC');
    }
    qb.skip(query.skip).take(query.limit ?? 20);

    const [rows, total] = await qb.getManyAndCount();
    return paginated(rows.map(toResponse), total, query);
  }

  async findOne(id: number): Promise<WarehouseResponse> {
    const warehouse = await this.warehouses.findOne({ where: { id }, relations: { manager: true } });
    if (!warehouse) throw new NotFoundException('Ombor topilmadi');
    return toResponse(warehouse);
  }

  async create(dto: CreateWarehouseDto): Promise<WarehouseResponse> {
    if (dto.manager_id !== undefined) await this.assertManagerExists(dto.manager_id);

    const savedId = await this.dataSource.transaction(async (manager) => {
      const warehouse = manager.create(Warehouse, {
        name: dto.name.trim(),
        address: dto.address?.trim() ?? null,
        manager_id: dto.manager_id ?? null,
        is_active: dto.is_active ?? true,
      });
      const saved = await manager.save(warehouse);

      // Yangi omborda barcha mavjud mahsulotlar uchun 0 qoldiqli qator ochiladi
      // (brief 4.7 — `stock` har bir mahsulot/ombor juftligi uchun yagona qator).
      const products = await manager.find(Product, { select: { id: true } });
      if (products.length > 0) {
        const stockRows = products.map((product) =>
          manager.create(Stock, { product_id: product.id, warehouse_id: saved.id, quantity: 0 }),
        );
        await manager.save(Stock, stockRows);
      }

      return saved.id;
    });

    return this.findOne(savedId);
  }

  async update(id: number, dto: UpdateWarehouseDto): Promise<WarehouseResponse> {
    const warehouse = await this.warehouses.findOne({ where: { id } });
    if (!warehouse) throw new NotFoundException('Ombor topilmadi');

    if (dto.manager_id !== undefined) await this.assertManagerExists(dto.manager_id);

    Object.assign(warehouse, {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.address !== undefined ? { address: dto.address?.trim() ?? null } : {}),
      ...(dto.manager_id !== undefined ? { manager_id: dto.manager_id } : {}),
      ...(dto.is_active !== undefined ? { is_active: dto.is_active } : {}),
    });

    await this.warehouses.save(warehouse);
    return this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    const warehouse = await this.warehouses.findOne({ where: { id } });
    if (!warehouse) throw new NotFoundException('Ombor topilmadi');

    // DAT-05 — `stock_movements.warehouse_id` FK `ON DELETE RESTRICT`: qoldiq
    // hozir 0 bo'lsa ham (`hasStock`), ombor avval biror KIRIM/CHIQIM
    // harakatida ishtirok etgan bo'lishi mumkin. Oldindan tekshirilmasa,
    // bazadagi FK cheklovi 500 bilan qulardi — o'rniga aniq 409.
    const [hasStock, hasOrders, hasMovements] = await Promise.all([
      this.stockRepo.exists({ where: { warehouse_id: id, quantity: MoreThan(0) } }),
      this.orderRepo.exists({ where: { warehouse_id: id } }),
      this.movementRepo.exists({ where: { warehouse_id: id } }),
    ]);

    if (hasStock || hasOrders || hasMovements) {
      throw new ConflictException("Bu omborda qoldiq, sotuvlar yoki harakatlar tarixi bor — o'chirib bo'lmaydi");
    }

    await this.warehouses.delete(id);
  }

  private async assertManagerExists(managerId: number | undefined): Promise<void> {
    if (managerId === undefined || managerId === null) return;
    const exists = await this.userRepo.exists({ where: { id: managerId } });
    if (!exists) throw new NotFoundException('Menejer topilmadi');
  }
}

function toResponse(warehouse: Warehouse): WarehouseResponse {
  return {
    id: warehouse.id,
    name: warehouse.name,
    address: warehouse.address,
    manager_id: warehouse.manager_id,
    is_active: warehouse.is_active,
    created_at: warehouse.created_at,
    manager: warehouse.manager ? { id: warehouse.manager.id, full_name: warehouse.manager.full_name } : null,
  };
}
