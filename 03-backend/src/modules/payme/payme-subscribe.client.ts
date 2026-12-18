import {
  BadGatewayException, BadRequestException, Inject, Injectable, ServiceUnavailableException,
} from '@nestjs/common';
import { PaymeSettingsService } from './payme-settings.service.js';

/** Injection token of the HTTP transport (the global `fetch` by default; tests replace it). */
export const PAYME_FETCH = 'PAYME_FETCH';

export interface FetchLikeResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}
export type FetchLike = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<FetchLikeResponse>;

export const PAYME_NOT_CONFIGURED_MESSAGE = 'Payme sozlanmagan';
const REQUEST_TIMEOUT_MS = 15_000;

export interface PaymeCard {
  number: string;
  expire: string;
  token: string;
  recurrent: boolean;
  verify: boolean;
}

interface RpcSuccess<T> { result: T }
interface RpcFailure { error: { code?: number; message?: unknown; data?: unknown } }

function pickMessage(message: unknown): string {
  if (typeof message === 'string') return message;
  if (message && typeof message === 'object') {
    const localized = message as Record<string, unknown>;
    for (const lang of ['uz', 'ru', 'en']) {
      if (typeof localized[lang] === 'string') return localized[lang];
    }
  }
  return "To'lov tizimi so'rovni rad etdi";
}

/**
 * Payme Subscribe API client (cards + receipts). The HTTP transport is injected
 * so tests never touch the network. Card numbers, SMS codes and tokens are only
 * passed through — never stored, never logged.
 *
 * `cards.*` methods authenticate with `X-Auth: <id>`, `receipts.*` with
 * `X-Auth: <id>:<key>`.
 */
@Injectable()
export class PaymeSubscribeClient {
  private requestId = 0;

  constructor(
    private readonly settings: PaymeSettingsService,
    @Inject(PAYME_FETCH) private readonly fetchImpl: FetchLike,
  ) {}

  private async call<T>(method: string, params: Record<string, unknown>): Promise<T> {
    const cfg = this.settings.cfg;
    if (!this.settings.subscribeConfigured || !cfg.subscribeApiUrl) {
      throw new ServiceUnavailableException(PAYME_NOT_CONFIGURED_MESSAGE);
    }
    const auth = method.startsWith('receipts.') ? `${cfg.subscribeId}:${cfg.subscribeKey}` : cfg.subscribeId;
    this.requestId += 1;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let payload: unknown;
    try {
      const response = await this.fetchImpl(cfg.subscribeApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Auth': auth, 'Cache-Control': 'no-cache' },
        body: JSON.stringify({ id: this.requestId, method, params }),
        signal: controller.signal,
      });
      payload = await response.json();
    } catch {
      // The cause may contain request details — report a generic message only.
      throw new BadGatewayException("To'lov tizimi bilan aloqa o'rnatib bo'lmadi");
    } finally {
      clearTimeout(timer);
    }

    if (payload && typeof payload === 'object' && 'error' in payload && (payload as RpcFailure).error) {
      const failure = (payload as RpcFailure).error;
      throw new BadRequestException({
        message: pickMessage(failure.message),
        error: 'Bad Request',
        code: 'PAYME_ERROR',
      });
    }
    if (!payload || typeof payload !== 'object' || !('result' in payload)) {
      throw new BadGatewayException("To'lov tizimidan noto'g'ri javob keldi");
    }
    return (payload as RpcSuccess<T>).result;
  }

  /** `cards.create` — returns the card (with its token; `verify=false` until the SMS code is confirmed). */
  async cardsCreate(input: { number: string; expire: string }): Promise<PaymeCard> {
    const result = await this.call<{ card: PaymeCard }>('cards.create', {
      card: { number: input.number, expire: input.expire },
      save: true,
    });
    return result.card;
  }

  /** `cards.get_verify_code` — Payme sends the SMS code to the card holder. */
  async cardsGetVerifyCode(token: string): Promise<{ sent: boolean; phone: string; wait: number }> {
    return this.call('cards.get_verify_code', { token });
  }

  /** `cards.verify` — confirms the SMS code. */
  async cardsVerify(token: string, code: string): Promise<PaymeCard> {
    const result = await this.call<{ card: PaymeCard }>('cards.verify', { token, code });
    return result.card;
  }

  /** `receipts.create` — a receipt for the invoice (`account.invoice_id`). */
  async receiptsCreate(amountTiyin: number, invoiceId: number): Promise<{ receiptId: string }> {
    const result = await this.call<{ receipt: { _id: string } }>('receipts.create', {
      amount: amountTiyin,
      account: { invoice_id: String(invoiceId) },
    });
    return { receiptId: result.receipt._id };
  }

  /** `receipts.pay` — charges the verified card; Payme then calls our Merchant API. */
  async receiptsPay(receiptId: string, token: string): Promise<{ state: number }> {
    const result = await this.call<{ receipt: { state: number } }>('receipts.pay', { id: receiptId, token });
    return { state: result.receipt.state };
  }
}
