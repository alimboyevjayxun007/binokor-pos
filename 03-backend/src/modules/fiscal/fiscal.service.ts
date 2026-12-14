import { ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { In, LessThan, Not, Repository, type EntityManager } from 'typeorm';
import {
  FiscalEnforcement, FiscalReceipt, FiscalReceiptType, FiscalStatus, Order, OrderStatus,
} from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { ShopEnvFallback } from '../shop-config/seller-requisites.util.js';
import { NullFiscalAdapter } from './null-fiscal.adapter.js';
import { DEFAULT_FISCAL_OPERATOR, selectFiscalAdapter } from './fiscal-adapter.registry.js';
import {
  findSuccessfulSaleReceipt, fiscalizeOnce, loadFiscalContext, preflightFailure, type FiscalContext,
} from './fiscal-payload.js';
import type { FiscalAdapter, FiscalizeResult } from './fiscal-adapter.interface.js';

/**
 * ACCEPTANCE.md POS-05 — "timeout/5xx -> KUTILMOQDA + fon-job qayta
 * urinishi (≥3 marta)". To'liq fon-job/navbat infratuzilmasi (masalan
 * cron/queue kutubxonasi) bu bosqichda qo'shilmadi — shuning uchun bu
 * ICHKI urinish soni: yangi sotuv yaratilganda darhol (sinxron, lekin
 * HTTP javobidan TASHQARIDA) ketma-ket 3 martagacha urinadi. Agar hammasi
 * vaqtinchalik xato bilan tugasa, holat `KUTILMOQDA`da qoladi va
 * `POST /fiscal/orders/:id/retry` (ADMIN/MENEJER/SOTUVCHI) orqali QO'LDA
 * yana urinish mumkin — bu ACCEPTANCE "qayta urinish mumkin bo'lsin"
 * talabini qondiradi, lekin haqiqiy fon-job/avtomatik qayta-qayta urinish
 * (masalan har 10 daqiqada) keyingi bosqichda alohida job-runner bilan
 * qo'shilishi kerak (hisobotda ochiq band sifatida qayd etilgan).
 */
const MAX_INLINE_ATTEMPTS = 3;

const EMPTY_SHOP_ENV: ShopEnvFallback = { legalName: '', inn: '', address: '', phone: '', fiscalModuleNumber: '' };

/** Audit actions (all shorter than `audit_logs.action` VARCHAR(30)). */
const AUDIT_ACTIONS: Record<FiscalReceiptType, { sent: string; pending: string; failed: string; null: string }> = {
  [FiscalReceiptType.SALE]: {
    sent: 'FISCAL_SENT', pending: 'FISCAL_PENDING', failed: 'FISCAL_FAILED', null: 'FISCAL_NULL_ADAPTER',
  },
  [FiscalReceiptType.REFUND]: {
    sent: 'FISCAL_REFUND_SENT', pending: 'FISCAL_REFUND_PENDING', failed: 'FISCAL_REFUND_FAILED', null: 'FISCAL_REFUND_NULL',
  },
};

@Injectable()
export class FiscalService {
  private readonly logger = new Logger(FiscalService.name);
  private readonly adapter: FiscalAdapter;
  private readonly enforcement: FiscalEnforcement;

  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(FiscalReceipt) private readonly receipts: Repository<FiscalReceipt>,
    private readonly config: ConfigService,
    private readonly auditLogs: AuditLogsService,
    private readonly nullAdapter: NullFiscalAdapter,
  ) {
    const apiKey = this.config.get<string>('fiscal.operatorApiKey') ?? '';
    const baseUrl = this.config.get<string>('fiscal.operatorBaseUrl') ?? '';
    const operator = this.config.get<string>('fiscal.operator') ?? DEFAULT_FISCAL_OPERATOR;
    this.enforcement = (this.config.get<string>('fiscal.enforcement') as FiscalEnforcement) ?? FiscalEnforcement.OFF;

    // BRIEF.md 6-qoida — IKKISI HAM (kalit VA manzil) bo'lmasa, haqiqiy
    // adapter UMUMAN yaratilmaydi; tashqi tarmoqqa hech qachon so'rov yo'q.
    // ADR-14 — which real adapter: the `FISCAL_OPERATOR` registry entry.
    this.adapter = selectFiscalAdapter(operator, { apiKey, baseUrl }, this.nullAdapter);
  }

  /** `true` — a real operator adapter is configured (`FISCAL_OPERATOR` registry). */
  get isConfigured(): boolean {
    return this.adapter.isReal;
  }

  get enforcementMode(): FiscalEnforcement {
    return this.enforcement;
  }

  /**
   * `POST /orders`dan OLDIN chaqiriladi (`OrdersService.create`).
   * `BLOCK` rejimida, operator ulanmagan holatda — yangi sotuv butunlay
   * to'xtatiladi (ACCEPTANCE.md POS-05: ko'rish/bekor qilish bloklanmaydi,
   * FAQAT yangi sotuv yaratish).
   */
  async assertOrderCreationAllowed(): Promise<void> {
    if (this.enforcement === FiscalEnforcement.BLOCK && !this.isConfigured) {
      throw new ServiceUnavailableException(
        "Fiskal operator ulanmagan — savdo vaqtincha to'xtatilgan",
      );
    }
  }

  /**
   * Yangi sotuv yaratilgandan KEYIN, tranzaksiyadan TASHQARIDA chaqiriladi
   * (`OrdersService.create`). Fiskal operator sekin/ishlamay qolsa ham
   * sotuvning o'zi allaqachon yakunlangan (`OFF`/`WARN` rejimda sotuv
   * davom etadi — `BLOCK` esa `assertOrderCreationAllowed` orqali OLDINDAN
   * to'xtatilgan bo'lardi).
   */
  async handleNewOrder(orderId: number, actor: Pick<AuthUser, 'id' | 'role'>): Promise<void> {
    await this.attemptSale(orderId, actor);
  }

  /**
   * ADR-14 — called by `OrdersService.updateStatus` AFTER a cancel commits,
   * fire-and-forget like `handleNewOrder`. A refund receipt is issued only
   * when the sale has a successful (`MUVAFFAQIYATLI`) sale receipt; a sale
   * that was never fiscalized gets none. `orders.fiscal_status` keeps the
   * SALE status; the refund lives in its own `fiscal_receipts` rows.
   */
  async handleCancelledOrder(orderId: number, actor: Pick<AuthUser, 'id' | 'role'>): Promise<void> {
    await this.attemptRefund(orderId, actor);
  }

  /**
   * `POST /fiscal/orders/:id/retry` — qo'lda qayta urinish. ADR-14:
   * - a cancelled order is never sent as a SALE; if its sale was fiscalized
   *   the REFUND receipt is retried (409 once the refund succeeded), otherwise 409;
   * - a sale that already has a successful SALE receipt is not resent (409);
   * - otherwise the sale is retried.
   */
  async retry(orderId: number, actor: AuthUser): Promise<{ fiscal_status: FiscalStatus }> {
    const order = await this.orders.findOne({ where: { id: orderId, store_id: actor.storeId ?? -1 } });
    if (!order) throw new NotFoundException('Sotuv topilmadi');

    const sale = await findSuccessfulSaleReceipt(this.orders.manager, orderId);
    if (order.status === OrderStatus.BEKOR_QILINGAN) {
      if (!sale) throw new ConflictException("Bekor qilingan sotuv fiskal operatorga yuborilmaydi (sotuv cheki chiqmagan)");
      if (await this.findRefund(this.orders.manager, orderId, [FiscalStatus.MUVAFFAQIYATLI])) {
        throw new ConflictException('Qaytarish cheki allaqachon chiqarilgan');
      }
      await this.attemptRefund(orderId, actor, true);
    } else {
      if (sale) throw new ConflictException('Sotuv allaqachon fiskallashtirilgan');
      await this.attemptSale(orderId, actor, true);
    }

    const refreshed = await this.orders.findOneOrFail({ where: { id: orderId } });
    return { fiscal_status: refreshed.fiscal_status };
  }

  /**
   * `GET /fiscal/offline-warnings` (ADMIN/MENEJER) — E1, ACCEPTANCE.md
   * POS-05 "chekka holatlar" (943-son Qaror, 48 soatlik offlayn-urinish
   * oynasi): belgilangan muddatdan (`FISCAL_OFFLINE_WINDOW_HOURS`, standart
   * 48 soat) ko'p vaqt o'tib hamon `MUVAFFAQIYATLI` bo'lmagan sotuvlar —
   * ALOHIDA, aniq ko'rinadigan ro'yxat (ACCEPTANCE "hisobotda yoki alohida
   * endpointda ro'yxat" talabining ikkinchi variantini qondiradi — yangi
   * fiskal holat qiymati QO'SHILMAGAN, mavjud holatlar kifoya).
   */
  async listOfflineWarnings(currentUser: AuthUser): Promise<{
    offline_window_hours: number;
    orders: {
      id: number;
      order_number: string;
      fiscal_status: FiscalStatus;
      fiscal_retry_count: number;
      total_amount: number;
      created_at: Date;
    }[];
  }> {
    const offlineWindowHours = this.config.get<number>('fiscal.offlineWindowHours') ?? 48;
    const threshold = new Date(Date.now() - offlineWindowHours * 60 * 60 * 1000);

    const orders = await this.orders.find({
      where: {
        store_id: currentUser.storeId ?? -1,
        fiscal_status: Not(In([FiscalStatus.MUVAFFAQIYATLI, FiscalStatus.URINISH_TUGADI])),
        created_at: LessThan(threshold),
      },
      order: { created_at: 'ASC' },
    });

    return {
      offline_window_hours: offlineWindowHours,
      orders: orders.map((order) => ({
        id: order.id,
        order_number: order.order_number,
        fiscal_status: order.fiscal_status,
        fiscal_retry_count: order.fiscal_retry_count,
        total_amount: order.total_amount,
        created_at: order.created_at,
      })),
    };
  }

  /** `GET /fiscal/orders/:id` — joriy holat + urinishlar tarixi. */
  async getStatus(orderId: number, currentUser: AuthUser): Promise<{
    order_id: number;
    fiscal_status: FiscalStatus;
    receipts: FiscalReceipt[];
  }> {
    const order = await this.orders.findOne({ where: { id: orderId, store_id: currentUser.storeId ?? -1 } });
    if (!order) throw new NotFoundException('Sotuv topilmadi');

    const receipts = await this.receipts.find({
      where: { order_id: orderId, store_id: currentUser.storeId ?? -1 },
      order: { created_at: 'DESC' },
    });

    return { order_id: orderId, fiscal_status: order.fiscal_status, receipts };
  }

  /**
   * SALE receipt. ADR-14: a cancelled order is never sent as a sale — the
   * status is read when the payload is loaded and again before every inline
   * retry. If the sale succeeds and the order turns out to be cancelled
   * meanwhile (the cancel's own refund hook found no successful sale yet), the
   * refund is issued here.
   */
  private async attemptSale(
    orderId: number,
    actor: Pick<AuthUser, 'id' | 'role'>,
    isManualRetry = false,
  ): Promise<void> {
    const context = await loadFiscalContext(this.orders.manager, orderId, FiscalReceiptType.SALE, this.shopEnv());
    if (!context || context.order.status === OrderStatus.BEKOR_QILINGAN) return;

    const outcome = await this.send(context, () => this.isCancelled(orderId));
    if (!outcome) return;
    await this.persistOutcome(this.receipts, context, FiscalReceiptType.SALE, outcome.result, outcome.attempts);
    await this.orders.update(context.order.id, { fiscal_status: outcome.result.status });
    await this.recordAudit(
      context.order, actor, this.auditAction(FiscalReceiptType.SALE, outcome, isManualRetry),
      outcome.result, FiscalReceiptType.SALE,
    );

    if (outcome.result.status === FiscalStatus.MUVAFFAQIYATLI && (await this.isCancelled(orderId))) {
      await this.attemptRefund(orderId, actor);
    }
  }

  /**
   * REFUND receipt, serialized per order: the whole check-send-record runs in
   * one transaction holding `SELECT … FOR UPDATE` on the order row, so two
   * triggers (the cancel hook and a late sale success, or a manual retry)
   * cannot both send. An automatic trigger also skips while a refund is
   * `KUTILMOQDA` (left for a manual retry); a manual retry skips only a
   * successful one. The row lock is held during the operator call, like the
   * `fiscal:retry` job; the order is cancelled, so nothing else edits it.
   */
  private async attemptRefund(
    orderId: number,
    actor: Pick<AuthUser, 'id' | 'role'>,
    isManualRetry = false,
  ): Promise<void> {
    const done = await this.orders.manager.transaction(async (manager) => {
      const locked = await manager.findOne(Order, { where: { id: orderId }, lock: { mode: 'pessimistic_write' } });
      if (!locked) return null;
      const blocking = isManualRetry
        ? [FiscalStatus.MUVAFFAQIYATLI]
        : [FiscalStatus.MUVAFFAQIYATLI, FiscalStatus.KUTILMOQDA];
      if (await this.findRefund(manager, orderId, blocking)) return null;

      const context = await loadFiscalContext(manager, orderId, FiscalReceiptType.REFUND, this.shopEnv());
      if (!context) return null;
      const outcome = await this.send(context);
      if (!outcome) return null;
      await this.persistOutcome(
        manager.getRepository(FiscalReceipt), context, FiscalReceiptType.REFUND, outcome.result, outcome.attempts,
      );
      return { context, outcome };
    });
    if (!done) return;
    await this.recordAudit(
      done.context.order, actor, this.auditAction(FiscalReceiptType.REFUND, done.outcome, isManualRetry),
      done.outcome.result, FiscalReceiptType.REFUND,
    );
  }

  /**
   * One receipt: Null adapter (SOZLANMAGAN), or pre-flight (XATOLIK, nothing
   * sent), or up to 3 inline attempts while the result is transient. `stop`
   * is checked before each retry; `null` = stopped before anything was sent.
   */
  private async send(
    context: FiscalContext,
    stop?: () => Promise<boolean>,
  ): Promise<{ result: FiscalizeResult; attempts: number; viaNull: boolean } | null> {
    // Kalit/manzil yo'q — NullFiscalAdapter: hech qachon muvaffaqiyat emas,
    // aniq SOZLANMAGAN holat bilan to'xtaydi (BRIEF.md 6-qoida).
    if (!this.isConfigured) {
      return { result: await this.nullAdapter.fiscalize(context.input), attempts: 0, viaNull: true };
    }
    // ADR-14 pre-flight: an incomplete payload is not sent; XATOLIK (non-transient).
    const rejected = preflightFailure(context.input);
    if (rejected) return { result: rejected, attempts: 0, viaNull: false };

    let lastResult: FiscalizeResult | undefined;
    let attemptsUsed = 0;
    for (let attemptNo = 1; attemptNo <= MAX_INLINE_ATTEMPTS; attemptNo++) {
      if (attemptNo > 1 && stop && (await stop())) break;
      attemptsUsed = attemptNo;
      lastResult = await fiscalizeOnce(this.adapter, context.input);
      // Vaqtinchalik xato — oxirgi urinish bo'lmasa, yana bir marta urinadi.
      if (lastResult.status !== FiscalStatus.KUTILMOQDA) break;
    }
    if (!lastResult) return null;
    return { result: lastResult, attempts: attemptsUsed, viaNull: false };
  }

  private auditAction(
    receiptType: FiscalReceiptType,
    outcome: { result: FiscalizeResult; viaNull: boolean },
    isManualRetry: boolean,
  ): string {
    const actions = AUDIT_ACTIONS[receiptType];
    if (outcome.viaNull) return actions.null;
    if (isManualRetry) return 'FISCAL_RETRIED';
    if (outcome.result.status === FiscalStatus.MUVAFFAQIYATLI) return actions.sent;
    if (outcome.result.status === FiscalStatus.KUTILMOQDA) return actions.pending;
    return actions.failed;
  }

  private async isCancelled(orderId: number): Promise<boolean> {
    const order = await this.orders.findOne({ where: { id: orderId }, select: { id: true, status: true } });
    return order?.status === OrderStatus.BEKOR_QILINGAN;
  }

  private shopEnv(): ShopEnvFallback {
    return this.config.get<ShopEnvFallback>('shop') ?? EMPTY_SHOP_ENV;
  }

  private async findRefund(
    manager: EntityManager,
    orderId: number,
    statuses: FiscalStatus[],
  ): Promise<FiscalReceipt | null> {
    return manager.findOne(FiscalReceipt, {
      where: { order_id: orderId, receipt_type: FiscalReceiptType.REFUND, status: In(statuses) },
    });
  }

  /**
   * One `fiscal_receipts` row per receipt attempt (the caller updates
   * `orders.fiscal_status` for a SALE); a REFUND row points at the sale
   * receipt it reverses.
   */
  private async persistOutcome(
    repo: Repository<FiscalReceipt>,
    context: FiscalContext,
    receiptType: FiscalReceiptType,
    result: FiscalizeResult,
    attemptCount: number,
  ): Promise<void> {
    const { order } = context;
    await repo.save(
      repo.create({
        store_id: order.store_id,
        order_id: order.id,
        receipt_type: receiptType,
        refund_of_receipt_id: receiptType === FiscalReceiptType.REFUND ? context.saleReceipt?.id ?? null : null,
        status: result.status,
        fiscal_sign: result.fiscalSign ?? null,
        qr_url: result.qrUrl ?? null,
        receipt_number: result.receiptNumber ?? null,
        error_message: result.errorMessage ?? null,
        attempt_count: attemptCount,
        total_amount: order.total_amount,
      }),
    );
  }

  /**
   * SYS-02 — bu amal `OrdersService.create()` ichidan (HTTP so'rovdan
   * TASHQARI, fire-and-forget) yoki `FiscalController`dan chaqirilganda
   * ham audit jurnaliga tushadi. `AuditInterceptor` faqat HTTP so'rovlarini
   * ko'radi — ichki (`handleNewOrder`) chaqiruv uchun qo'lda yoziladi
   * (`ProductsService.applyIncomingSupply` bilan BIR XIL naqsh). `action`
   * nomlari 30 belgidan QISQA (`audit_logs.action` VARCHAR(30)).
   */
  private async recordAudit(
    order: Order,
    actor: Pick<AuthUser, 'id' | 'role'>,
    action: string,
    result: FiscalizeResult,
    receiptType: FiscalReceiptType,
  ): Promise<void> {
    const subject = receiptType === FiscalReceiptType.REFUND ? 'qaytarish cheki' : 'fiskal holat';
    await this.auditLogs.record({
      user_id: actor.id,
      user_role: actor.role,
      action,
      entity: 'orders',
      entity_id: String(order.id),
      method: 'POST',
      path: '/fiscal',
      status_code: result.status === FiscalStatus.MUVAFFAQIYATLI ? 200 : 202,
      ip_address: null,
      user_agent: null,
      summary: `Sotuv ${order.order_number}: ${subject} -> ${result.status}${result.errorMessage ? ` (${result.errorMessage})` : ''}`.slice(0, 1000),
      old_value: null,
      new_value: receiptType === FiscalReceiptType.REFUND
        ? { receipt_type: receiptType, status: result.status }
        : { fiscal_status: result.status },
    });
  }
}
