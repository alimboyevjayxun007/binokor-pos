import type { FiscalStatus } from '../../database/entities/enums.js';

/** `FiscalAdapter.fiscalize()` ga yuboriladigan, operatorga tegishli bo'lmagan umumiy ma'lumot. */
export interface FiscalizeOrderInput {
  orderId: number;
  orderNumber: string;
  totalAmount: number;
  vatTotal: number;
  items: {
    name: string;
    quantity: number;
    unitPrice: number;
    vatPercent: number;
  }[];
}

export interface FiscalizeResult {
  status: FiscalStatus;
  fiscalSign?: string | null;
  qrUrl?: string | null;
  receiptNumber?: string | null;
  errorMessage?: string | null;
}

/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — onlayn-NKM/virtual kassa operatoriga
 * fiskal chek so'rovini yuboruvchi mavhum interfeys.
 *
 * Ikki implementatsiya: `NullFiscalAdapter` (kalit/shartnoma yo'q holatda,
 * standart) va `RealFiscalAdapter` (haqiqiy operator, faqat konfiguratsiya
 * to'liq bo'lganda). `FiscalService` qaysi birini ishlatishni tanlaydi —
 * chaqiruvchi kod (`OrdersService`) adapter haqida bilmaydi.
 */
export interface FiscalAdapter {
  /** Diagnostika/audit uchun — `'null'` yoki `'real'`. */
  readonly name: 'null' | 'real';
  fiscalize(input: FiscalizeOrderInput): Promise<FiscalizeResult>;
}
