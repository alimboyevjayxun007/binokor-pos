import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { In, LessThan, Not, Repository } from 'typeorm';
import { FiscalEnforcement, FiscalReceipt, FiscalStatus, Order } from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { NullFiscalAdapter } from './null-fiscal.adapter.js';
import { FiscalTransientError, RealFiscalAdapter } from './real-fiscal.adapter.js';
import type { FiscalAdapter, FiscalizeOrderInput, FiscalizeResult } from './fiscal-adapter.interface.js';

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

interface OrderForFiscal {
  id: number;
  order_number: string;
  total_amount: number;
  vat_total: number;
  items: { quantity: number; unit_price: number; vat_percent: number; product?: { name: string } }[];
}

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
    this.enforcement = (this.config.get<string>('fiscal.enforcement') as FiscalEnforcement) ?? FiscalEnforcement.OFF;

    // BRIEF.md 6-qoida — IKKISI HAM (kalit VA manzil) bo'lmasa, haqiqiy
    // adapter UMUMAN yaratilmaydi; tashqi tarmoqqa hech qachon so'rov yo'q.
    this.adapter = apiKey.length > 0 && baseUrl.length > 0
      ? new RealFiscalAdapter(baseUrl, apiKey)
      : this.nullAdapter;
  }

  /** `true` — haqiqiy operator sozlangan (`RealFiscalAdapter` ishlatiladi). */
  get isConfigured(): boolean {
    return this.adapter.name === 'real';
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
    await this.attempt(orderId, actor);
  }

  /** `POST /fiscal/orders/:id/retry` — qo'lda qayta urinish. */
  async retry(orderId: number, actor: AuthUser): Promise<{ fiscal_status: FiscalStatus }> {
    const order = await this.orders.findOne({ where: { id: orderId, store_id: actor.storeId ?? -1 } });
    if (!order) throw new NotFoundException('Sotuv topilmadi');

    await this.attempt(orderId, actor, true);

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

  private async attempt(
    orderId: number,
    actor: Pick<AuthUser, 'id' | 'role'>,
    isManualRetry = false,
  ): Promise<void> {
    const order = await this.orders.findOne({
      where: { id: orderId },
      relations: { items: { product: true } },
    });
    if (!order) return;

    // Kalit/manzil yo'q — NullFiscalAdapter: hech qachon muvaffaqiyat emas,
    // aniq SOZLANMAGAN holat bilan to'xtaydi (BRIEF.md 6-qoida).
    if (!this.isConfigured) {
      const result = await this.nullAdapter.fiscalize(this.buildInput(order as unknown as OrderForFiscal));
      await this.persistOutcome(order, result, 0);
      await this.recordAudit(order, actor, 'FISCAL_NULL_ADAPTER', result);
      return;
    }

    const input = this.buildInput(order as unknown as OrderForFiscal);
    let lastResult: FiscalizeResult | undefined;
    let attemptsUsed = 0;

    for (let attemptNo = 1; attemptNo <= MAX_INLINE_ATTEMPTS; attemptNo++) {
      attemptsUsed = attemptNo;
      try {
        lastResult = await this.adapter.fiscalize(input);
        break;
      } catch (err) {
        if (!(err instanceof FiscalTransientError)) {
          lastResult = {
            status: FiscalStatus.XATOLIK,
            errorMessage: err instanceof Error ? err.message : String(err),
          };
          break;
        }
        // Vaqtinchalik xato — oxirgi urinish bo'lmasa, yana bir marta urinadi.
        lastResult = {
          status: FiscalStatus.KUTILMOQDA,
          errorMessage: err.message,
        };
      }
    }

    const finalResult = lastResult ?? { status: FiscalStatus.XATOLIK, errorMessage: "Noma'lum xato" };
    await this.persistOutcome(order, finalResult, attemptsUsed);

    const action = finalResult.status === FiscalStatus.MUVAFFAQIYATLI
      ? 'FISCAL_SENT'
      : finalResult.status === FiscalStatus.KUTILMOQDA
        ? 'FISCAL_PENDING'
        : 'FISCAL_FAILED';
    await this.recordAudit(order, actor, isManualRetry ? 'FISCAL_RETRIED' : action, finalResult);
  }

  private buildInput(order: OrderForFiscal): FiscalizeOrderInput {
    return {
      orderId: order.id,
      orderNumber: order.order_number,
      totalAmount: order.total_amount,
      vatTotal: order.vat_total,
      items: (order.items ?? []).map((item) => ({
        name: item.product?.name ?? "Noma'lum mahsulot",
        quantity: item.quantity,
        unitPrice: item.unit_price,
        vatPercent: item.vat_percent,
      })),
    };
  }

  private async persistOutcome(order: Order, result: FiscalizeResult, attemptCount: number): Promise<void> {
    await this.receipts.save(
      this.receipts.create({
        store_id: order.store_id,
        order_id: order.id,
        status: result.status,
        fiscal_sign: result.fiscalSign ?? null,
        qr_url: result.qrUrl ?? null,
        receipt_number: result.receiptNumber ?? null,
        error_message: result.errorMessage ?? null,
        attempt_count: attemptCount,
        total_amount: order.total_amount,
      }),
    );
    await this.orders.update(order.id, { fiscal_status: result.status });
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
  ): Promise<void> {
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
      summary: `Sotuv ${order.order_number}: fiskal holat -> ${result.status}${result.errorMessage ? ` (${result.errorMessage})` : ''}`.slice(0, 1000),
      old_value: null,
      new_value: { fiscal_status: result.status },
    });
  }
}
