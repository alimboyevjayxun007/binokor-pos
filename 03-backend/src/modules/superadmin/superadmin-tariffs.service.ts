import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tariff } from '../../database/entities/index.js';
import { addStableOrder, paginated, type ListMeta } from '../../common/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import type { CreateTariffDto, QueryTariffDto, UpdateTariffDto } from './dto/tariff.dto.js';

const SORTABLE_COLUMNS = new Set(['id', 'code', 'name', 'price', 'sort_order', 'created_at']);

export interface TariffAdminItem extends Tariff {
  /** Stores currently subscribed to this tariff. */
  subscriptions_count: number;
}

/**
 * ADR-15 — SUPERADMIN tariff management. `tariffs` is a GLOBAL table (no RLS), so plain
 * repository queries are safe. Tariffs are never deleted, only deactivated; `code` is immutable.
 */
@Injectable()
export class SuperadminTariffsService {
  constructor(@InjectRepository(Tariff) private readonly tariffs: Repository<Tariff>) {}

  async findAll(dto: QueryTariffDto): Promise<{ data: TariffAdminItem[]; meta: ListMeta }> {
    const qb = this.tariffs.createQueryBuilder('t');
    if (dto.search) qb.andWhere('(t.name ILIKE :s OR t.code ILIKE :s)', { s: `%${dto.search}%` });
    if (dto.isActive !== undefined) qb.andWhere('t.is_active = :active', { active: dto.isActive });

    const sortColumn = dto.sortBy && SORTABLE_COLUMNS.has(dto.sortBy) ? dto.sortBy : 'sort_order';
    const sortOrder = dto.sortOrder && dto.sortBy ? dto.sortOrder : 'ASC';
    addStableOrder(qb.orderBy(`t.${sortColumn}`, sortOrder), 't.id', sortOrder)
      .skip(dto.skip)
      .take(dto.limit ?? 20);

    const [rows, total] = await qb.getManyAndCount();
    const counts = await this.subscriptionCounts(rows.map((r) => r.id));
    const items = rows.map((row) => Object.assign(row, { subscriptions_count: counts.get(row.id) ?? 0 }));
    return paginated(items, total, dto);
  }

  async findOne(id: number): Promise<TariffAdminItem> {
    const tariff = await this.tariffs.findOneBy({ id });
    if (!tariff) throw new NotFoundException('Tarif topilmadi');
    const counts = await this.subscriptionCounts([id]);
    return Object.assign(tariff, { subscriptions_count: counts.get(id) ?? 0 });
  }

  async create(dto: CreateTariffDto): Promise<Tariff> {
    if (await this.tariffs.findOneBy({ code: dto.code })) {
      throw new ConflictException('Bu kodli tarif allaqachon mavjud');
    }
    return this.tariffs.save(this.tariffs.create({
      code: dto.code,
      name: dto.name,
      description: dto.description ?? null,
      price: dto.price,
      period_days: dto.period_days,
      trial_days: dto.trial_days ?? 0,
      max_users: dto.max_users ?? null,
      max_warehouses: dto.max_warehouses ?? null,
      max_products: dto.max_products ?? null,
      features: dto.features ?? {},
      is_active: dto.is_active ?? true,
      sort_order: dto.sort_order ?? 0,
    }));
  }

  async update(id: number, dto: UpdateTariffDto): Promise<Tariff> {
    const tariff = await this.tariffs.findOneBy({ id });
    if (!tariff) throw new NotFoundException('Tarif topilmadi');
    // `undefined` keeps the value; an explicit `null` limit means "unlimited".
    const patch: Partial<Tariff> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.price !== undefined) patch.price = dto.price;
    if (dto.period_days !== undefined) patch.period_days = dto.period_days;
    if (dto.trial_days !== undefined) patch.trial_days = dto.trial_days;
    if (dto.max_users !== undefined) patch.max_users = dto.max_users;
    if (dto.max_warehouses !== undefined) patch.max_warehouses = dto.max_warehouses;
    if (dto.max_products !== undefined) patch.max_products = dto.max_products;
    if (dto.features !== undefined) patch.features = dto.features;
    if (dto.is_active !== undefined) patch.is_active = dto.is_active;
    if (dto.sort_order !== undefined) patch.sort_order = dto.sort_order;
    return this.tariffs.save(Object.assign(tariff, patch));
  }

  async setActive(id: number, isActive: boolean): Promise<Tariff> {
    const tariff = await this.tariffs.findOneBy({ id });
    if (!tariff) throw new NotFoundException('Tarif topilmadi');
    tariff.is_active = isActive;
    return this.tariffs.save(tariff);
  }

  /** One grouped query (no N+1); `store_subscriptions` is under RLS, so the bypass is explicit. */
  private async subscriptionCounts(tariffIds: number[]): Promise<Map<number, number>> {
    const counts = new Map<number, number>();
    if (tariffIds.length === 0) return counts;
    const rows = await runWithTenantContext({ storeId: null, bypass: true }, () =>
      this.tariffs.manager.query(
        'SELECT tariff_id, count(*)::int AS c FROM store_subscriptions WHERE tariff_id = ANY($1::int[]) GROUP BY tariff_id',
        [tariffIds],
      ) as Promise<{ tariff_id: number; c: number }[]>,
    );
    for (const row of rows) counts.set(row.tariff_id, row.c);
    return counts;
  }
}
