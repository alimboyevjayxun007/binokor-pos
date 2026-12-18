import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';
import {
  PaymeTransaction, SubscriptionInvoice, Tariff,
} from '../../database/entities/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import {
  applyInvoicePayment, revertInvoicePayment, writeSystemAudit,
} from '../subscription/subscription-billing.util.js';
import { checkPaymeBasicAuth } from './payme-auth.util.js';
import { toTiyin } from './payme-checkout.util.js';
import { PaymeSettingsService } from './payme-settings.service.js';
import {
  PAYME_ERROR, PaymeError, paymeErrorBody, type JsonRpcErrorBody,
} from './payme.errors.js';

/** A created (state 1) transaction not performed within 12 hours is cancelled (reason 4). */
export const PAYME_TIMEOUT_MS = 43_200_000;
/** Payme cancel reason "timeout". */
export const PAYME_REASON_TIMEOUT = 4;
/** GetStatement returns at most this many rows (the earliest ones in the range). */
export const PAYME_STATEMENT_LIMIT = 10_000;

export interface JsonRpcSuccess {
  jsonrpc: '2.0';
  id: unknown;
  result: unknown;
}
export type JsonRpcResponse = JsonRpcSuccess | JsonRpcErrorBody;

type Params = Record<string, unknown>;
/** Results are returned, expected Payme errors are RETURNED (not thrown) so that already-made writes commit. */
type Outcome<T> = { ok: T } | { err: PaymeError };

const PG_UNIQUE_VIOLATION = '23505';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseInvoiceId(params: Params): number | null {
  const account = params.account;
  if (!isRecord(account)) return null;
  const raw = account.invoice_id;
  const text = typeof raw === 'number' ? String(raw) : raw;
  if (typeof text !== 'string' || !/^\d{1,9}$/.test(text)) return null;
  return Number(text);
}

function parseAmount(params: Params): number | null {
  const amount = params.amount;
  return typeof amount === 'number' && Number.isInteger(amount) && amount > 0 ? amount : null;
}

function invoiceNotFound(): PaymeError {
  return new PaymeError(PAYME_ERROR.INVOICE_NOT_FOUND, 'invoice_id');
}

/**
 * ADR-16 — Payme Merchant API (JSON-RPC 2.0) over `POST /payme`.
 *
 * - No user exists on this route, so every query runs in the explicit RLS bypass context.
 * - `invoice` and `payme_transactions` rows are locked (`SELECT ... FOR UPDATE`) and each
 *   method is ONE database transaction (payment + subscription extension commit together).
 * - Idempotent: a repeated Create/Perform/Cancel returns the stored result.
 * - Every state change writes an audit row (`PAYME_CREATE|PAYME_PERFORM|PAYME_CANCEL`);
 *   no card data ever reaches this API.
 */
@Injectable()
export class PaymeService {
  private readonly logger = new Logger(PaymeService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly settings: PaymeSettingsService,
  ) {}

  /** Entry point: authenticates, validates, dispatches. Never throws; always a JSON-RPC body. */
  async handle(body: unknown, authHeader: string | undefined, nowMs: number = Date.now()): Promise<JsonRpcResponse> {
    const id = isRecord(body) && 'id' in body ? body.id : null;
    try {
      const cfg = this.settings.cfg;
      if (!checkPaymeBasicAuth(authHeader, cfg.login, this.settings.merchantKey)) {
        throw new PaymeError(PAYME_ERROR.AUTH);
      }
      if (!isRecord(body) || typeof body.method !== 'string' || !('id' in body)) {
        throw new PaymeError(PAYME_ERROR.INVALID_REQUEST);
      }
      const params = body.params === undefined ? {} : body.params;
      if (!isRecord(params)) throw new PaymeError(PAYME_ERROR.INVALID_REQUEST);

      const result = await runWithTenantContext({ storeId: null, bypass: true }, () =>
        this.dispatch(body.method as string, params, nowMs),
      );
      return { jsonrpc: '2.0', id, result };
    } catch (error) {
      if (error instanceof PaymeError) return paymeErrorBody(id, error);
      this.logger.error(`Payme so'rovi xatosi: ${error instanceof Error ? error.message : String(error)}`);
      return paymeErrorBody(id, new PaymeError(PAYME_ERROR.SYSTEM));
    }
  }

  private async dispatch(method: string, params: Params, nowMs: number): Promise<unknown> {
    switch (method) {
      case 'CheckPerformTransaction': return this.checkPerformTransaction(params);
      case 'CreateTransaction': return this.createTransaction(params, nowMs);
      case 'PerformTransaction': return this.performTransaction(params, nowMs);
      case 'CancelTransaction': return this.cancelTransaction(params, nowMs);
      case 'CheckTransaction': return this.checkTransaction(params);
      case 'GetStatement': return this.getStatement(params);
      default: throw new PaymeError(PAYME_ERROR.METHOD_NOT_FOUND, method);
    }
  }

  private unwrap<T>(outcome: Outcome<T>): T {
    if ('err' in outcome) throw outcome.err;
    return outcome.ok;
  }

  // ---------------------------------------------------------------------------
  // CheckPerformTransaction
  // ---------------------------------------------------------------------------
  private async checkPerformTransaction(params: Params): Promise<unknown> {
    const invoiceId = parseInvoiceId(params);
    if (invoiceId === null) throw invoiceNotFound();
    const invoice = await this.dataSource.getRepository(SubscriptionInvoice).findOneBy({ id: invoiceId });
    this.assertPayable(invoice, parseAmount(params));
    const tariff = await this.dataSource.getRepository(Tariff).findOneBy({ id: invoice!.tariff_id });
    const cfg = this.settings.cfg;
    return {
      allow: true,
      detail: {
        receipt_type: 0,
        items: [
          {
            title: `BINOKOR obunasi: ${tariff?.name ?? 'tarif'}`.slice(0, 128),
            price: toTiyin(invoice!.amount),
            count: 1,
            code: cfg.ikpuCode,
            package_code: cfg.packageCode,
            vat_percent: cfg.vatPercent,
          },
        ],
      },
    };
  }

  /** Invoice must exist and be PENDING (-31050), then the amount must match (-31001). */
  private assertPayable(invoice: SubscriptionInvoice | null, amount: number | null): asserts invoice is SubscriptionInvoice {
    if (!invoice || invoice.status !== 'PENDING') throw invoiceNotFound();
    if (amount === null || amount !== toTiyin(invoice.amount)) throw new PaymeError(PAYME_ERROR.WRONG_AMOUNT);
  }

  // ---------------------------------------------------------------------------
  // CreateTransaction
  // ---------------------------------------------------------------------------
  private async createTransaction(params: Params, nowMs: number): Promise<unknown> {
    const paymeId = typeof params.id === 'string' && params.id.length > 0 && params.id.length <= 24 ? params.id : null;
    const paymeTime = typeof params.time === 'number' && Number.isFinite(params.time) ? params.time : null;
    if (paymeId === null || paymeTime === null) throw new PaymeError(PAYME_ERROR.INVALID_REQUEST);

    // Two concurrent creates of the same Payme id: the loser hits the UNIQUE index and simply re-runs.
    for (let attempt = 0; ; attempt += 1) {
      try {
        return this.unwrap(await this.dataSource.transaction((m) => this.createInTx(m, params, paymeId, paymeTime, nowMs)));
      } catch (error) {
        const duplicate = error instanceof QueryFailedError
          && (error.driverError as { code?: string }).code === PG_UNIQUE_VIOLATION;
        if (!duplicate || attempt >= 2) throw error;
      }
    }
  }

  private async createInTx(
    m: EntityManager, params: Params, paymeId: string, paymeTime: number, nowMs: number,
  ): Promise<Outcome<unknown>> {
    // Lock order is ALWAYS invoice -> transaction (H1; Perform/Cancel use the same order), so two
    // methods on one invoice can never wait for each other. The invoice id comes from the stored
    // transaction when it exists (read without a lock), else from the request.
    const known = await m.getRepository(PaymeTransaction).findOneBy({ payme_id: paymeId });
    const invoiceId = known ? known.invoice_id : parseInvoiceId(params);
    const invoice = invoiceId === null ? null : await this.lockInvoice(m, invoiceId);

    const existing = await this.lockByPaymeId(m, paymeId);
    if (existing) {
      if (existing.state !== 1) return { err: new PaymeError(PAYME_ERROR.INVALID_STATE) };
      if (nowMs - existing.create_time > PAYME_TIMEOUT_MS) {
        await this.cancelByTimeout(m, existing, nowMs);
        return { err: new PaymeError(PAYME_ERROR.INVALID_STATE) };
      }
      return { ok: this.createResult(existing) };
    }

    if (!invoice || invoice.status !== 'PENDING') return { err: invoiceNotFound() };
    const amount = parseAmount(params);
    if (amount === null || amount !== toTiyin(invoice.amount)) return { err: new PaymeError(PAYME_ERROR.WRONG_AMOUNT) };

    // Another live transaction of the same invoice blocks a new one; a stale (>12h) one is cancelled first.
    const others = await m.getRepository(PaymeTransaction).createQueryBuilder('t')
      .setLock('pessimistic_write')
      .where('t.invoice_id = :invoiceId AND t.state = 1', { invoiceId: invoice.id })
      .getMany();
    let blocked = false;
    for (const other of others) {
      if (nowMs - other.create_time > PAYME_TIMEOUT_MS) await this.cancelByTimeout(m, other, nowMs);
      else blocked = true;
    }
    if (blocked) return { err: new PaymeError(PAYME_ERROR.INVALID_STATE) };

    const repo = m.getRepository(PaymeTransaction);
    const tx = await repo.save(repo.create({
      store_id: invoice.store_id,
      invoice_id: invoice.id,
      payme_id: paymeId,
      payme_time: paymeTime,
      amount_tiyin: amount,
      state: 1,
      reason: null,
      create_time: nowMs,
      perform_time: 0,
      cancel_time: 0,
    }));
    await this.audit(m, 'PAYME_CREATE', tx, `Payme tranzaksiya yaratildi: hisob-faktura ${invoice.id}`);
    return { ok: this.createResult(tx) };
  }

  private createResult(tx: PaymeTransaction) {
    return { create_time: tx.create_time, transaction: String(tx.id), state: tx.state };
  }

  // ---------------------------------------------------------------------------
  // PerformTransaction
  // ---------------------------------------------------------------------------
  private async performTransaction(params: Params, nowMs: number): Promise<unknown> {
    const paymeId = typeof params.id === 'string' ? params.id : null;
    if (paymeId === null) throw new PaymeError(PAYME_ERROR.TX_NOT_FOUND);
    return this.unwrap(await this.dataSource.transaction(async (m): Promise<Outcome<unknown>> => {
      const tx = await this.lockTxInvoiceFirst(m, paymeId);
      if (!tx) return { err: new PaymeError(PAYME_ERROR.TX_NOT_FOUND) };
      if (tx.state === 2) return { ok: this.performResult(tx) };
      if (tx.state !== 1) return { err: new PaymeError(PAYME_ERROR.INVALID_STATE) };

      if (nowMs - tx.create_time > PAYME_TIMEOUT_MS) {
        await this.cancelByTimeout(m, tx, nowMs);
        return { err: new PaymeError(PAYME_ERROR.INVALID_STATE) };
      }

      // Already locked by `lockTxInvoiceFirst` (same transaction): this just reads the row back.
      const invoice = await this.lockInvoice(m, tx.invoice_id);
      if (!invoice || invoice.status !== 'PENDING') return { err: new PaymeError(PAYME_ERROR.INVALID_STATE) };

      const now = new Date(nowMs);
      invoice.status = 'PAID';
      invoice.paid_at = now;
      await m.getRepository(SubscriptionInvoice).save(invoice);
      await applyInvoicePayment(m, invoice, now);

      tx.state = 2;
      tx.perform_time = nowMs;
      await m.getRepository(PaymeTransaction).save(tx);
      await this.audit(m, 'PAYME_PERFORM', tx, `Payme to'lovi bajarildi: hisob-faktura ${invoice.id}`);
      return { ok: this.performResult(tx) };
    }));
  }

  private performResult(tx: PaymeTransaction) {
    return { transaction: String(tx.id), perform_time: tx.perform_time, state: tx.state };
  }

  // ---------------------------------------------------------------------------
  // CancelTransaction
  // ---------------------------------------------------------------------------
  private async cancelTransaction(params: Params, nowMs: number): Promise<unknown> {
    const paymeId = typeof params.id === 'string' ? params.id : null;
    if (paymeId === null) throw new PaymeError(PAYME_ERROR.TX_NOT_FOUND);
    const reason = typeof params.reason === 'number' && Number.isInteger(params.reason) ? params.reason : null;

    return this.unwrap(await this.dataSource.transaction(async (m): Promise<Outcome<unknown>> => {
      const tx = await this.lockTxInvoiceFirst(m, paymeId);
      if (!tx) return { err: new PaymeError(PAYME_ERROR.TX_NOT_FOUND) };
      if (tx.state === -1 || tx.state === -2) return { ok: this.cancelResult(tx) };

      const repo = m.getRepository(PaymeTransaction);
      if (tx.state === 1) {
        tx.state = -1;
        tx.reason = reason;
        tx.cancel_time = nowMs;
        await repo.save(tx);
        await this.audit(m, 'PAYME_CANCEL', tx, `Payme tranzaksiya bekor qilindi (sabab ${reason ?? '-'})`);
        return { ok: this.cancelResult(tx) };
      }

      // state 2 — a refund of a performed payment: revert the subscription if it is still unused.
      const invoice = await this.lockInvoice(m, tx.invoice_id);
      if (!invoice) return { err: new PaymeError(PAYME_ERROR.CANNOT_CANCEL) };
      const reverted = await revertInvoicePayment(m, invoice, new Date(nowMs), {
        graceMs: this.settings.refundGraceMs, reason,
      });
      // `consumed`: this invoice's paid block is already in use.
      if (reverted !== 'reverted') return { err: new PaymeError(PAYME_ERROR.CANNOT_CANCEL) };

      invoice.status = 'CANCELLED';
      await m.getRepository(SubscriptionInvoice).save(invoice);
      tx.state = -2;
      tx.reason = reason;
      tx.cancel_time = nowMs;
      await repo.save(tx);
      await this.audit(m, 'PAYME_CANCEL', tx, `Payme to'lovi qaytarildi (sabab ${reason ?? '-'}): hisob-faktura ${invoice.id}`);
      return { ok: this.cancelResult(tx) };
    }));
  }

  private cancelResult(tx: PaymeTransaction) {
    return { transaction: String(tx.id), cancel_time: tx.cancel_time, state: tx.state };
  }

  // ---------------------------------------------------------------------------
  // CheckTransaction / GetStatement
  // ---------------------------------------------------------------------------
  private async checkTransaction(params: Params): Promise<unknown> {
    const paymeId = typeof params.id === 'string' ? params.id : null;
    const tx = paymeId === null ? null : await this.dataSource.getRepository(PaymeTransaction).findOneBy({ payme_id: paymeId });
    if (!tx) throw new PaymeError(PAYME_ERROR.TX_NOT_FOUND);
    return {
      create_time: tx.create_time,
      perform_time: tx.perform_time,
      cancel_time: tx.cancel_time,
      transaction: String(tx.id),
      state: tx.state,
      reason: tx.reason,
    };
  }

  private async getStatement(params: Params): Promise<unknown> {
    const from = params.from;
    const to = params.to;
    if (typeof from !== 'number' || typeof to !== 'number' || !Number.isFinite(from) || !Number.isFinite(to)) {
      throw new PaymeError(PAYME_ERROR.INVALID_REQUEST);
    }
    const rows = await this.dataSource.getRepository(PaymeTransaction).createQueryBuilder('t')
      .where('t.create_time >= :from AND t.create_time <= :to', { from, to })
      .orderBy('t.create_time', 'ASC')
      .addOrderBy('t.id', 'ASC')
      .take(PAYME_STATEMENT_LIMIT)
      .getMany();
    return {
      transactions: rows.map((tx) => ({
        id: tx.payme_id,
        time: tx.payme_time,
        amount: tx.amount_tiyin,
        account: { invoice_id: String(tx.invoice_id) },
        create_time: tx.create_time,
        perform_time: tx.perform_time,
        cancel_time: tx.cancel_time,
        transaction: String(tx.id),
        state: tx.state,
        reason: tx.reason,
      })),
    };
  }

  // ---------------------------------------------------------------------------
  // helpers
  // ---------------------------------------------------------------------------
  private lockInvoice(m: EntityManager, id: number): Promise<SubscriptionInvoice | null> {
    return m.getRepository(SubscriptionInvoice).createQueryBuilder('i')
      .setLock('pessimistic_write')
      .where('i.id = :id', { id })
      .getOne();
  }

  /**
   * H1 — the deadlock-free lock order: read the transaction WITHOUT a lock to learn its invoice,
   * lock the invoice, then lock the transaction row (re-read under the lock).
   */
  private async lockTxInvoiceFirst(m: EntityManager, paymeId: string): Promise<PaymeTransaction | null> {
    const known = await m.getRepository(PaymeTransaction).findOneBy({ payme_id: paymeId });
    if (!known) return null;
    await this.lockInvoice(m, known.invoice_id);
    return this.lockByPaymeId(m, paymeId);
  }

  private lockByPaymeId(m: EntityManager, paymeId: string): Promise<PaymeTransaction | null> {
    return m.getRepository(PaymeTransaction).createQueryBuilder('t')
      .setLock('pessimistic_write')
      .where('t.payme_id = :paymeId', { paymeId })
      .getOne();
  }

  /** state 1 -> -1 with reason 4 (timeout). The invoice stays PENDING and can be paid again. */
  private async cancelByTimeout(m: EntityManager, tx: PaymeTransaction, nowMs: number): Promise<void> {
    tx.state = -1;
    tx.reason = PAYME_REASON_TIMEOUT;
    tx.cancel_time = nowMs;
    await m.getRepository(PaymeTransaction).save(tx);
    await this.audit(m, 'PAYME_CANCEL', tx, 'Payme tranzaksiya 12 soat ichida bajarilmadi — bekor qilindi (sabab 4)');
  }

  private audit(m: EntityManager, action: string, tx: PaymeTransaction, summary: string): Promise<void> {
    return writeSystemAudit(m, {
      store_id: tx.store_id,
      action,
      entity: 'payme_transactions',
      entity_id: String(tx.id),
      method: 'POST',
      path: '/payme',
      summary,
      new_value: {
        payme_id: tx.payme_id, invoice_id: tx.invoice_id, amount_tiyin: tx.amount_tiyin,
        state: tx.state, reason: tx.reason,
      },
    });
  }
}
