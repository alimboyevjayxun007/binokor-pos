import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, MoreThan, Repository } from 'typeorm';
import { SubscriptionLimitsService } from '../subscription/subscription-limits.service.js';
import {
  Order, Product, Stock, StockMovement, User, UserStore, Warehouse,
} from '../../database/entities/index.js';
import {
  addStableOrder, isWarehouseInScope, paginated, resolveOwnWarehouseIds, warehouseScopeSql, type AuthUser, type ListMeta,
} from '../../common/index.js';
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
    @InjectRepository(UserStore) private readonly userStores: Repository<UserStore>,
    private readonly dataSource: DataSource,
    // ADR-15 — optional so that direct construction in unit tests keeps working.
    @Optional() private readonly limits?: SubscriptionLimitsService,
  ) {}

  async findAll(query: WarehouseQueryDto, currentUser: AuthUser): Promise<{ data: WarehouseResponse[]; meta: ListMeta }> {
    const qb = this.warehouses
      .createQueryBuilder('warehouse')
      .leftJoinAndSelect('warehouse.manager', 'manager')
      .where('warehouse.store_id = :storeId', { storeId: currentUser.storeId });

    // ADR-12 — OMBORCHI sees only the warehouses he manages.
    const scope = await resolveOwnWarehouseIds(this.dataSource.manager, currentUser);
    if (scope !== null) qb.andWhere(warehouseScopeSql('warehouse.id', scope));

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
      addStableOrder(qb, 'warehouse.id', query.sortOrder ?? 'ASC');
    } else if (query.sortBy === 'created_at') {
      qb.orderBy('warehouse.created_at', query.sortOrder ?? 'DESC');
      addStableOrder(qb, 'warehouse.id', query.sortOrder ?? 'DESC');
    } else {
      qb.orderBy('warehouse.id', 'ASC');
    }
    qb.skip(query.skip).take(query.limit ?? 20);

    const [rows, total] = await qb.getManyAndCount();
    return paginated(rows.map(toResponse), total, query);
  }

  async findOne(id: number, currentUser: AuthUser): Promise<WarehouseResponse> {
    const warehouse = await this.warehouses.findOne({
      where: { id, store_id: currentUser.storeId ?? -1 },
      relations: { manager: true },
    });
    if (!warehouse) throw new NotFoundException('Ombor topilmadi');
    // ADR-12 — a warehouse outside the keeper's own does not exist for him (404).
    const scope = await resolveOwnWarehouseIds(this.dataSource.manager, currentUser);
    if (!isWarehouseInScope(scope, warehouse.id)) throw new NotFoundException('Ombor topilmadi');
    return toResponse(warehouse);
  }

  async create(dto: CreateWarehouseDto, currentUser: AuthUser): Promise<WarehouseResponse> {
    const storeId = currentUser.storeId!;
    if (dto.manager_id !== undefined) await this.assertManagerBelongsToStore(dto.manager_id, storeId);

    const savedId = await this.dataSource.transaction(async (manager) => {
      // M3 — limit check under the `store_subscriptions` row lock, same transaction as the insert.
      await this.limits?.assertCanAdd(storeId, 'warehouses', manager);
      const warehouse = manager.create(Warehouse, {
        store_id: storeId,
        name: dto.name.trim(),
        address: dto.address?.trim() ?? null,
        manager_id: dto.manager_id ?? null,
        is_active: dto.is_active ?? true,
      });
      const saved = await manager.save(warehouse);

      // Yangi omborda barcha mavjud mahsulotlar uchun 0 qoldiqli qator ochiladi
      // (brief 4.7 — `stock` har bir mahsulot/ombor juftligi uchun yagona qator).
      // MT-01/MT-03 — FAQAT shu DO'KONNING mahsulotlari (boshqa do'konning
      // mahsulotiga bu yangi ombor uchun qoldiq qatori OCHILMAYDI).
      const products = await manager.find(Product, { where: { store_id: storeId }, select: { id: true } });
      if (products.length > 0) {
        const stockRows = products.map((product) =>
          manager.create(Stock, { store_id: storeId, product_id: product.id, warehouse_id: saved.id, quantity: 0 }),
        );
        await manager.save(Stock, stockRows);
      }

      return saved.id;
    });

    return this.findOne(savedId, currentUser);
  }

  async update(id: number, dto: UpdateWarehouseDto, currentUser: AuthUser): Promise<WarehouseResponse> {
    const storeId = currentUser.storeId ?? -1;
    const warehouse = await this.warehouses.findOne({ where: { id, store_id: storeId } });
    if (!warehouse) throw new NotFoundException('Ombor topilmadi');

    if (dto.manager_id !== undefined) await this.assertManagerBelongsToStore(dto.manager_id, storeId);

    if (dto.is_active === true && !warehouse.is_active) await this.limits?.assertCanAdd(storeId, 'warehouses');

    Object.assign(warehouse, {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.address !== undefined ? { address: dto.address?.trim() ?? null } : {}),
      ...(dto.manager_id !== undefined ? { manager_id: dto.manager_id } : {}),
      ...(dto.is_active !== undefined ? { is_active: dto.is_active } : {}),
    });

    await this.warehouses.save(warehouse);
    return this.findOne(id, currentUser);
  }

  async remove(id: number, currentUser: AuthUser): Promise<void> {
    const warehouse = await this.warehouses.findOne({ where: { id, store_id: currentUser.storeId ?? -1 } });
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

  /**
   * MT-04 (ACCEPTANCE-2.md) — `manager_id` berilgan foydalanuvchi AYNAN shu
   * `storeId`ga biriktirilganligini tekshiradi ("boshqa do'kon xodimini
   * ombor menejeri qilib tayinlash" — izolyatsiya teshigi).
   */
  private async assertManagerBelongsToStore(managerId: number | undefined, storeId: number): Promise<void> {
    if (managerId === undefined || managerId === null) return;
    const exists = await this.userRepo.exists({ where: { id: managerId } });
    if (!exists) throw new NotFoundException('Menejer topilmadi');
    const belongs = await this.userStores.exists({ where: { user_id: managerId, store_id: storeId } });
    if (!belongs) {
      throw new BadRequestException('Bu foydalanuvchi ushbu do\'konga biriktirilmagan');
    }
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
