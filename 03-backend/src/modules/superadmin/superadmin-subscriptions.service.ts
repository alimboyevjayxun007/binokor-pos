import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  PaymeTransaction, Store, StoreSubscription, Tariff,
} from '../../database/entities/index.js';
import { paginated, type ListMeta } from '../../common/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import {
  DAY_MS, daysLeft, isSubscriptionLive, liftExpiredRestriction, restrictForExpiry,
} from '../subscription/subscription-billing.util.js';
import { SubscriptionLimitsService, type StoreUsage, type TariffLimits } from '../subscription/subscription-limits.service.js';
import { toTariffView, type TariffView } from '../subscription/subscription.service.js';
import type {
  AssignSubscriptionDto, QueryPaymentDto, QuerySubscriptionDto,
} from './dto/subscription-admin.dto.js';

export interface SubscriptionListItem {
  id: number;
  store_id: number;
  store_name: string;
  store_is_active: boolean;
  access_restricted: boolean;
  restricted_reason: Store['restricted_reason'];
  tariff_id: number;
  tariff_code: string;
  tariff_name: string;
  status: StoreSubscription['status'];
  trial_ends_at: Date | null;
  period_start: Date;
  period_end: Date;
  days_left: number;
}

export interface StoreSubscriptionDetail extends Omit<SubscriptionListItem, 'tariff_code' | 'tariff_name'> {
  tariff: TariffView;
  limits: TariffLimits;
  usage: StoreUsage;
}

export interface StoreRestrictionResult {
  /** The store id (the resource). */
  id: number;
  store_id: number;
  access_restricted: boolean;
  restricted_reason: Store['restricted_reason'];
  restricted_at: Date | null;
}

export interface PaymentListItem {
  id: number;
  store_id: number;
  store_name: string;
  invoice_id: number;
  tariff_name: string;
  payme_id: string;
  /** UZS (so'm) — `amount_tiyin / 100`. */
  amount: number;
  amount_tiyin: number;
  state: number;
  reason: number | null;
  create_time: number;
  perform_time: number;
  cancel_time: number;
  created_at: Date;
}

/**
 * ADR-15/16 — SUPERADMIN: assign tariffs and periods to stores, restrict/unrestrict access
 * manually, list all subscriptions and Payme payments. The tables are under RLS, so every query
 * runs in the explicit bypass context (a SUPERADMIN legitimately sees all stores).
 */
@Injectable()
export class SuperadminSubscriptionsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly limits: SubscriptionLimitsService,
  ) {}

  private bypass<T>(fn: () => Promise<T>): Promise<T> {
    return runWithTenantContext({ storeId: null, bypass: true }, fn);
  }

  async getForStore(storeId: number, now: Date = new Date()): Promise<StoreSubscriptionDetail> {
    return this.bypass(async () => {
      const store = await this.dataSource.getRepository(Store).findOneBy({ id: storeId });
      if (!store) throw new NotFoundException("Do'kon topilmadi");
      const sub = await this.dataSource.getRepository(StoreSubscription).findOne({
        where: { store_id: storeId },
        relations: { tariff: true },
      });
      if (!sub) throw new NotFoundException("Do'konda obuna yo'q");
      return this.toDetail(store, sub, now);
    });
  }

  /**
   * Assigns a tariff and/or moves the period/status. A NEW subscription needs `tariff_id`;
   * `period_end` defaults to `now + tariff.period_days`, `status` to ACTIVE. Moving a running
   * period (or setting TRIAL/ACTIVE with a future end) lifts a SUBSCRIPTION_EXPIRED restriction;
   * a MANUAL restriction stays until `unrestrict`.
   */
  async assign(storeId: number, dto: AssignSubscriptionDto, now: Date = new Date()): Promise<StoreSubscriptionDetail> {
    if (dto.tariff_id === undefined && dto.period_end === undefined && dto.status === undefined) {
      throw new BadRequestException('Kamida bitta maydon (tariff_id, period_end, status) kerak');
    }
    const { store: freshStore, sub: fresh } = await this.bypass(() => this.dataSource.transaction(async (m) => {
      const store = await m.getRepository(Store).findOneBy({ id: storeId });
      if (!store) throw new NotFoundException("Do'kon topilmadi");

      let tariff: Tariff | null = null;
      if (dto.tariff_id !== undefined) {
        tariff = await m.getRepository(Tariff).findOneBy({ id: dto.tariff_id });
        if (!tariff) throw new NotFoundException('Tarif topilmadi');
      }

      const repo = m.getRepository(StoreSubscription);
      let sub = await repo.createQueryBuilder('s').setLock('pessimistic_write')
        .where('s.store_id = :storeId', { storeId }).getOne();
      const periodEnd = dto.period_end ? new Date(dto.period_end) : null;

      if (!sub) {
        if (!tariff) throw new BadRequestException("Do'konda obuna yo'q: tariff_id majburiy");
        const end = periodEnd ?? new Date(now.getTime() + tariff.period_days * DAY_MS);
        sub = repo.create({
          store_id: storeId,
          tariff_id: tariff.id,
          status: dto.status ?? 'ACTIVE',
          trial_ends_at: (dto.status ?? 'ACTIVE') === 'TRIAL' ? end : null,
          period_start: now,
          period_end: end,
          last_reminder_days: null,
          expired_at: null,
        });
      } else {
        if (tariff) sub.tariff_id = tariff.id;
        if (periodEnd) {
          sub.period_end = periodEnd;
          sub.last_reminder_days = null;
        }
        if (dto.status) sub.status = dto.status;
        if (sub.status === 'TRIAL' && periodEnd) sub.trial_ends_at = periodEnd;
        sub.expired_at = sub.status === 'EXPIRED' ? (sub.expired_at ?? now) : null;
      }
      const saved = await repo.save(sub);

      // M2: a live subscription lifts an expiry restriction; EXPIRED / PAST_DUE or a past end restricts the
      // store right away (no waiting for the cron). A MANUAL restriction is never touched here.
      if (isSubscriptionLive(saved, now) && saved.period_end.getTime() > now.getTime()) {
        await liftExpiredRestriction(m, storeId);
      } else {
        await restrictForExpiry(m, storeId, now);
      }
      const fresh = await m.getRepository(StoreSubscription).findOneOrFail({
        where: { id: saved.id }, relations: { tariff: true },
      });
      const freshStore = await m.getRepository(Store).findOneByOrFail({ id: storeId });
      return { store: freshStore, sub: fresh };
    }));
    // L5: `getUsage` opens its own connections — never while the transaction above is open.
    return this.bypass(() => this.toDetail(freshStore, fresh, now));
  }

  async restrict(storeId: number): Promise<StoreRestrictionResult> {
    return this.bypass(async () => {
      const repo = this.dataSource.getRepository(Store);
      const store = await repo.findOneBy({ id: storeId });
      if (!store) throw new NotFoundException("Do'kon topilmadi");
      store.access_restricted = true;
      store.restricted_reason = 'MANUAL';
      store.restricted_at = new Date();
      return this.toRestriction(await repo.save(store));
    });
  }

  async unrestrict(storeId: number): Promise<StoreRestrictionResult> {
    return this.bypass(async () => {
      const repo = this.dataSource.getRepository(Store);
      const store = await repo.findOneBy({ id: storeId });
      if (!store) throw new NotFoundException("Do'kon topilmadi");
      // M1: opening a store whose subscription is not live would be undone by the very next request
      // (lazy restriction) and mislead the operator — extend the period first.
      const sub = await this.dataSource.getRepository(StoreSubscription).findOneBy({ store_id: storeId });
      if (sub && !isSubscriptionLive(sub, new Date())) {
        throw new ConflictException("Obuna muddati tugagan: avval muddatni uzaytiring, so'ng cheklovni olib tashlang");
      }
      store.access_restricted = false;
      store.restricted_reason = null;
      store.restricted_at = null;
      return this.toRestriction(await repo.save(store));
    });
  }

  async findAll(dto: QuerySubscriptionDto, now: Date = new Date()): Promise<{ data: SubscriptionListItem[]; meta: ListMeta }> {
    return this.bypass(async () => {
      const qb = this.dataSource.getRepository(StoreSubscription).createQueryBuilder('s')
        .innerJoinAndSelect('s.store', 'st')
        .innerJoinAndSelect('s.tariff', 't');
      if (dto.status) qb.andWhere('s.status = :status', { status: dto.status });
      if (dto.search) qb.andWhere('st.name ILIKE :search', { search: `%${dto.search}%` });
      qb.orderBy('s.period_end', dto.sortOrder === 'DESC' && dto.sortBy === 'period_end' ? 'DESC' : 'ASC')
        .addOrderBy('s.id', 'ASC')
        .skip(dto.skip)
        .take(dto.limit ?? 20);
      const [rows, total] = await qb.getManyAndCount();
      return paginated(rows.map((row) => this.toListItem(row.store, row, now)), total, dto);
    });
  }

  async findPayments(dto: QueryPaymentDto): Promise<{ data: PaymentListItem[]; meta: ListMeta }> {
    return this.bypass(async () => {
      const qb = this.dataSource.getRepository(PaymeTransaction).createQueryBuilder('p')
        .innerJoinAndSelect('p.store', 'st')
        .innerJoinAndSelect('p.invoice', 'inv')
        .innerJoinAndSelect('inv.tariff', 't');
      if (dto.store_id !== undefined) qb.andWhere('p.store_id = :storeId', { storeId: dto.store_id });
      if (dto.state !== undefined) qb.andWhere('p.state = :state', { state: dto.state });
      qb.orderBy('p.id', 'DESC').skip(dto.skip).take(dto.limit ?? 20);
      const [rows, total] = await qb.getManyAndCount();
      return paginated(rows.map((p) => ({
        id: p.id,
        store_id: p.store_id,
        store_name: p.store.name,
        invoice_id: p.invoice_id,
        tariff_name: p.invoice.tariff.name,
        payme_id: p.payme_id,
        amount: p.amount_tiyin / 100,
        amount_tiyin: p.amount_tiyin,
        state: p.state,
        reason: p.reason,
        create_time: p.create_time,
        perform_time: p.perform_time,
        cancel_time: p.cancel_time,
        created_at: p.created_at,
      })), total, dto);
    });
  }

  private toRestriction(store: Store): StoreRestrictionResult {
    return {
      id: store.id,
      store_id: store.id,
      access_restricted: store.access_restricted,
      restricted_reason: store.restricted_reason,
      restricted_at: store.restricted_at,
    };
  }

  private toListItem(store: Store, sub: StoreSubscription, now: Date): SubscriptionListItem {
    return {
      id: sub.id,
      store_id: sub.store_id,
      store_name: store.name,
      store_is_active: store.is_active,
      access_restricted: store.access_restricted,
      restricted_reason: store.restricted_reason,
      tariff_id: sub.tariff_id,
      tariff_code: sub.tariff.code,
      tariff_name: sub.tariff.name,
      status: sub.status,
      trial_ends_at: sub.trial_ends_at,
      period_start: sub.period_start,
      period_end: sub.period_end,
      days_left: daysLeft(sub.period_end, now) ?? 0,
    };
  }

  private async toDetail(store: Store, sub: StoreSubscription, now: Date): Promise<StoreSubscriptionDetail> {
    const { tariff_code: _code, tariff_name: _name, ...base } = this.toListItem(store, sub, now);
    return {
      ...base,
      tariff: toTariffView(sub.tariff),
      limits: {
        max_users: sub.tariff.max_users,
        max_warehouses: sub.tariff.max_warehouses,
        max_products: sub.tariff.max_products,
      },
      usage: await this.limits.getUsage(store.id),
    };
  }
}
