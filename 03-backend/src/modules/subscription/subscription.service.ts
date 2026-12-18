import {
  BadRequestException, Injectable, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  StoreSubscription, SubscriptionInvoice, Tariff, Store,
} from '../../database/entities/index.js';
import {
  paginated, type AuthUser, type ListMeta, type PaginationDto,
} from '../../common/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import { buildCheckoutUrl, toTiyin } from '../payme/payme-checkout.util.js';
import { PaymeSettingsService } from '../payme/payme-settings.service.js';
import { PAYME_NOT_CONFIGURED_MESSAGE, PaymeSubscribeClient } from '../payme/payme-subscribe.client.js';
import { daysLeft, effectiveRestriction } from './subscription-billing.util.js';
import {
  SubscriptionLimitsService, type StoreUsage, type TariffLimits,
} from './subscription-limits.service.js';

/** Tariff fields shown to a store. */
export interface TariffView {
  id: number;
  code: string;
  name: string;
  description: string | null;
  price: number;
  period_days: number;
  trial_days: number;
  max_users: number | null;
  max_warehouses: number | null;
  max_products: number | null;
  features: Record<string, unknown>;
  is_active: boolean;
  sort_order: number;
}

export function toTariffView(t: Tariff): TariffView {
  return {
    id: t.id, code: t.code, name: t.name, description: t.description, price: t.price,
    period_days: t.period_days, trial_days: t.trial_days, max_users: t.max_users,
    max_warehouses: t.max_warehouses, max_products: t.max_products, features: t.features,
    is_active: t.is_active, sort_order: t.sort_order,
  };
}

export interface CurrentSubscription {
  store_id: number;
  /** `null` when the store has no subscription row (never restricted by the expiry job). */
  status: StoreSubscription['status'] | null;
  tariff: TariffView | null;
  trial_ends_at: Date | null;
  period_start: Date | null;
  period_end: Date | null;
  /** Whole days left (rounded up, never negative); `null` without a subscription. */
  days_left: number | null;
  access_restricted: boolean;
  restricted_reason: Store['restricted_reason'];
  restricted_at: Date | null;
  limits: TariffLimits;
  usage: StoreUsage;
}

export interface InvoiceView {
  id: number;
  tariff_id: number;
  tariff_name: string;
  amount: number;
  period_days: number;
  status: SubscriptionInvoice['status'];
  paid_at: Date | null;
  created_at: Date;
  /** Present for PENDING invoices when Payme checkout is configured. */
  checkout_url: string | null;
}

/** ADR-15/16 — the store-side view of the subscription (ADMIN pays, MENEJER reads). */
@Injectable()
export class SubscriptionService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly limits: SubscriptionLimitsService,
    private readonly settings: PaymeSettingsService,
    private readonly subscribe: PaymeSubscribeClient,
  ) {}

  async getCurrent(user: AuthUser, now: Date = new Date()): Promise<CurrentSubscription> {
    const storeId = user.storeId!;
    return runWithTenantContext({ storeId, bypass: false }, async () => {
      const store = await this.dataSource.getRepository(Store).findOneBy({ id: storeId });
      if (!store) throw new NotFoundException("Do'kon topilmadi");
      const sub = await this.dataSource.getRepository(StoreSubscription).findOne({
        where: { store_id: storeId },
        relations: { tariff: true },
      });
      const usagePromise = this.limits.getUsage(storeId);
      const effective = effectiveRestriction(store, sub, now);
      return {
        store_id: storeId,
        status: sub?.status ?? null,
        tariff: sub ? toTariffView(sub.tariff) : null,
        trial_ends_at: sub?.trial_ends_at ?? null,
        period_start: sub?.period_start ?? null,
        period_end: sub?.period_end ?? null,
        days_left: sub ? daysLeft(sub.period_end, now) : null,
        // M1: the effective value (stored flag OR an already-lapsed subscription, even before the cron ran).
        access_restricted: effective.restricted,
        restricted_reason: effective.reason,
        restricted_at: store.restricted_at,
        limits: {
          max_users: sub?.tariff.max_users ?? null,
          max_warehouses: sub?.tariff.max_warehouses ?? null,
          max_products: sub?.tariff.max_products ?? null,
        },
        usage: await usagePromise,
      };
    });
  }

  async listTariffs(): Promise<TariffView[]> {
    const rows = await this.dataSource.getRepository(Tariff).find({
      where: { is_active: true },
      order: { sort_order: 'ASC', id: 'ASC' },
    });
    return rows.map(toTariffView);
  }

  /** Creates a PENDING invoice and the Payme hosted-checkout link for it. */
  async createInvoice(user: AuthUser, tariffId: number): Promise<InvoiceView> {
    if (!this.settings.checkoutConfigured) throw new ServiceUnavailableException(PAYME_NOT_CONFIGURED_MESSAGE);
    const tariff = await this.dataSource.getRepository(Tariff).findOneBy({ id: tariffId, is_active: true });
    if (!tariff) throw new NotFoundException('Tarif topilmadi');
    if (tariff.price <= 0) throw new BadRequestException("Bepul tarif uchun to'lov talab qilinmaydi");

    const invoice = await runWithTenantContext({ storeId: user.storeId!, bypass: false }, () => {
      const repo = this.dataSource.getRepository(SubscriptionInvoice);
      return repo.save(repo.create({
        store_id: user.storeId!,
        tariff_id: tariff.id,
        amount: tariff.price,
        period_days: tariff.period_days,
        status: 'PENDING',
        paid_at: null,
      }));
    });
    return this.toInvoiceView(invoice, tariff.name);
  }

  async listInvoices(user: AuthUser, dto: PaginationDto): Promise<{ data: InvoiceView[]; meta: ListMeta }> {
    return runWithTenantContext({ storeId: user.storeId!, bypass: false }, async () => {
      const [rows, total] = await this.dataSource.getRepository(SubscriptionInvoice).findAndCount({
        where: { store_id: user.storeId! },
        relations: { tariff: true },
        order: { created_at: 'DESC', id: 'DESC' },
        skip: dto.skip,
        take: dto.limit ?? 20,
      });
      return paginated(rows.map((row) => this.toInvoiceView(row, row.tariff.name)), total, dto);
    });
  }

  // ---- card payments (Subscribe API) -------------------------------------------------------

  /** `cards.create` — the token is returned to the browser, NEVER stored. */
  createCard(input: { number: string; expire: string }) {
    return this.subscribe.cardsCreate(input);
  }

  cardVerifyCode(token: string) {
    return this.subscribe.cardsGetVerifyCode(token);
  }

  cardVerify(token: string, code: string) {
    return this.subscribe.cardsVerify(token, code);
  }

  /**
   * `receipts.create` + `receipts.pay`. Payme then calls our Merchant API (Check/Create/Perform),
   * which marks the invoice PAID and extends the subscription; the answer reflects that final state.
   */
  async payByCard(user: AuthUser, invoiceId: number, token: string): Promise<{ paid: boolean; invoice: InvoiceView }> {
    const invoice = await runWithTenantContext({ storeId: user.storeId!, bypass: false }, () =>
      this.dataSource.getRepository(SubscriptionInvoice).findOne({
        where: { id: invoiceId, store_id: user.storeId! },
        relations: { tariff: true },
      }),
    );
    if (!invoice) throw new NotFoundException('Hisob-faktura topilmadi');
    if (invoice.status !== 'PENDING') throw new BadRequestException("Bu hisob-faktura to'lanishi mumkin emas");

    const receipt = await this.subscribe.receiptsCreate(toTiyin(invoice.amount), invoice.id);
    await this.subscribe.receiptsPay(receipt.receiptId, token);

    const fresh = await runWithTenantContext({ storeId: user.storeId!, bypass: false }, () =>
      this.dataSource.getRepository(SubscriptionInvoice).findOneOrFail({
        where: { id: invoice.id },
        relations: { tariff: true },
      }),
    );
    return { paid: fresh.status === 'PAID', invoice: this.toInvoiceView(fresh, fresh.tariff.name) };
  }

  private toInvoiceView(invoice: SubscriptionInvoice, tariffName: string): InvoiceView {
    const checkoutUrl = invoice.status === 'PENDING' && this.settings.checkoutConfigured
      ? buildCheckoutUrl(this.settings.cfg, invoice.id, toTiyin(invoice.amount))
      : null;
    return {
      id: invoice.id,
      tariff_id: invoice.tariff_id,
      tariff_name: tariffName,
      amount: invoice.amount,
      period_days: invoice.period_days,
      status: invoice.status,
      paid_at: invoice.paid_at,
      created_at: invoice.created_at,
      checkout_url: checkoutUrl,
    };
  }
}
