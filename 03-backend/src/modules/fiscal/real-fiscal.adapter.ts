import { Logger } from '@nestjs/common';
import { FiscalStatus } from '../../database/entities/enums.js';
import type { FiscalAdapter, FiscalizeOrderInput, FiscalizeResult } from './fiscal-adapter.interface.js';

/**
 * VAQTINCHA xato — tarmoq uzilishi, timeout yoki operator 5xx. `FiscalService`
 * bu turdagi xatoda qayta urinadi (`KUTILMOQDA` holati, ≥3 marta ichki
 * urinish + keyinroq qo'lda qayta urinish).
 */
export class FiscalTransientError extends Error {}

/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — haqiqiy onlayn-NKM/virtual kassa
 * operatori bilan integratsiya.
 *
 * FAQAT `FISCAL_OPERATOR_API_KEY`/`FISCAL_OPERATOR_BASE_URL` IKKISI HAM
 * berilganda yaratiladi (`FiscalService` konstruktoriga qarang) — test/CI
 * muhitida bu maydonlar bo'sh, shuning uchun bu klass UMUMAN
 * YARATILMAYDI va tashqi tarmoqqa hech qachon so'rov yubormaydi
 * (BRIEF.md 6-qoida, "real rejim"). Operatorning aniq REST shakli
 * (endpoint/maydon nomlari) shartnoma imzolanganda moslashtiriladi —
 * hozir umumiy, oqilona shakl ishlatilgan.
 */
export class RealFiscalAdapter implements FiscalAdapter {
  readonly name = 'real' as const;
  private readonly logger = new Logger(RealFiscalAdapter.name);

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {}

  async fiscalize(input: FiscalizeOrderInput): Promise<FiscalizeResult> {
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(`${this.baseUrl.replace(/\/$/, '')}/receipts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          order_id: input.orderId,
          order_number: input.orderNumber,
          total_amount: input.totalAmount,
          vat_total: input.vatTotal,
          items: input.items,
        }),
        signal: controller.signal,
      });

      // 5xx — operator tomonidagi vaqtinchalik muammo, qayta urinish mumkin.
      if (response.status >= 500) {
        throw new FiscalTransientError(`Fiskal operator serverida xatolik: HTTP ${response.status}`);
      }

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        return {
          status: FiscalStatus.XATOLIK,
          errorMessage: `Fiskal operator rad etdi: HTTP ${response.status} ${body}`.slice(0, 500),
        };
      }

      const data = (await response.json()) as {
        fiscal_sign?: string;
        qr_url?: string;
        receipt_number?: string;
      };

      return {
        status: FiscalStatus.MUVAFFAQIYATLI,
        fiscalSign: data.fiscal_sign ?? null,
        qrUrl: data.qr_url ?? null,
        receiptNumber: data.receipt_number ?? null,
      };
    } catch (err) {
      if (err instanceof FiscalTransientError) throw err;
      // `AbortError` (timeout) yoki tarmoq xatosi — VAQTINCHA, qayta urinish mumkin.
      this.logger.warn(
        `Fiskal operatorga so'rov muvaffaqiyatsiz: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new FiscalTransientError(err instanceof Error ? err.message : String(err));
    } finally {
      clearTimeout(timeoutHandle);
    }
  }
}
