import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';

export type LimitKind = 'users' | 'warehouses' | 'products';

export const TARIFF_LIMIT_REACHED_CODE = 'TARIFF_LIMIT_REACHED';

export interface TariffLimits {
  max_users: number | null;
  max_warehouses: number | null;
  max_products: number | null;
}

export interface StoreUsage {
  users: number;
  warehouses: number;
  products: number;
}

const LABELS: Record<LimitKind, string> = {
  users: 'xodimlar',
  warehouses: 'omborlar',
  products: 'mahsulotlar',
};

const COUNT_SQL: Record<LimitKind, string> = {
  users: `SELECT count(*)::int AS c FROM user_stores us JOIN users u ON u.id = us.user_id
          WHERE us.store_id = $1 AND u.is_active = true`,
  warehouses: 'SELECT count(*)::int AS c FROM warehouses WHERE store_id = $1 AND is_active = true',
  products: 'SELECT count(*)::int AS c FROM products WHERE store_id = $1 AND is_active = true',
};

/**
 * ADR-15 — enforces the tariff limits (`max_users`, `max_warehouses`, `max_products`; NULL =
 * unlimited). Called by the three create paths (`UsersService`, `WarehousesService`,
 * `ProductsService`) BEFORE inserting; at the limit it answers 409 `TARIFF_LIMIT_REACHED`.
 * A store without a subscription row (or with NULL limits) is unlimited.
 */
@Injectable()
export class SubscriptionLimitsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getLimits(storeId: number): Promise<TariffLimits | null> {
    return runWithTenantContext({ storeId, bypass: false }, async () => {
      const rows: TariffLimits[] = await this.dataSource.query(
        `SELECT t.max_users, t.max_warehouses, t.max_products
           FROM store_subscriptions s JOIN tariffs t ON t.id = s.tariff_id
          WHERE s.store_id = $1`,
        [storeId],
      );
      return rows[0] ?? null;
    });
  }

  async getUsage(storeId: number): Promise<StoreUsage> {
    return runWithTenantContext({ storeId, bypass: false }, async () => {
      const [users, warehouses, products] = await Promise.all(
        (['users', 'warehouses', 'products'] as const).map((kind) => this.count(kind, storeId)),
      );
      return { users: users!, warehouses: warehouses!, products: products! };
    });
  }

  /**
   * Throws 409 `TARIFF_LIMIT_REACHED` when one more `kind` would exceed the tariff limit.
   *
   * With `manager` (the open transaction of the create) the store's `store_subscriptions` row is
   * locked `FOR UPDATE` first and the count runs on the same connection: two concurrent creates
   * serialize on that row, so the limit cannot be overshot by a race. Without `manager` it is a
   * plain best-effort check (reactivation paths).
   */
  async assertCanAdd(storeId: number, kind: LimitKind, manager?: EntityManager): Promise<void> {
    const limits = manager ? await this.lockLimits(manager, storeId) : await this.getLimits(storeId);
    const max = limits?.[`max_${kind}` as keyof TariffLimits] ?? null;
    if (max === null) return;
    const used = manager
      ? await this.count(kind, storeId, manager)
      : await runWithTenantContext({ storeId, bypass: false }, () => this.count(kind, storeId));
    if (used >= max) {
      throw new ConflictException({
        message: `Tarif limiti to'ldi: ${LABELS[kind]} soni ${max} tadan oshmasligi kerak. Tarifni almashtiring.`,
        error: 'Conflict',
        code: TARIFF_LIMIT_REACHED_CODE,
      });
    }
  }

  private async lockLimits(manager: EntityManager, storeId: number): Promise<TariffLimits | null> {
    const rows: TariffLimits[] = await manager.query(
      `SELECT t.max_users, t.max_warehouses, t.max_products
         FROM store_subscriptions s JOIN tariffs t ON t.id = s.tariff_id
        WHERE s.store_id = $1
          FOR UPDATE OF s`,
      [storeId],
    );
    return rows[0] ?? null;
  }

  private async count(kind: LimitKind, storeId: number, manager?: EntityManager): Promise<number> {
    const rows: { c: number }[] = await (manager ?? this.dataSource).query(COUNT_SQL[kind], [storeId]);
    return rows[0]?.c ?? 0;
  }
}
