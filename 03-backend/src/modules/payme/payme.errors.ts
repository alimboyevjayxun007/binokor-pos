/**
 * Payme Merchant API (JSON-RPC 2.0) error codes and messages.
 * https://developer.help.paycom.uz/protokol-merchant-api/vozvraschaemye-oshibki
 *
 * HTTP status is ALWAYS 200; the error travels in the JSON-RPC body.
 */
export const PAYME_ERROR = {
  /** Only POST is accepted. */
  METHOD_NOT_ALLOWED: -32300,
  /** The body is not valid JSON. */
  PARSE_ERROR: -32700,
  /** The JSON is not a valid JSON-RPC request. */
  INVALID_REQUEST: -32600,
  /** Unknown method; `data` carries the method name. */
  METHOD_NOT_FOUND: -32601,
  /** Wrong or missing Basic auth. */
  AUTH: -32504,
  /** Internal error. */
  SYSTEM: -32400,
  /** Wrong amount. */
  WRONG_AMOUNT: -31001,
  /** Transaction not found. */
  TX_NOT_FOUND: -31003,
  /** The transaction cannot be cancelled (the service was already rendered). */
  CANNOT_CANCEL: -31007,
  /** The transaction state does not allow the operation. */
  INVALID_STATE: -31008,
  /** Invoice not found, cancelled or already paid; `data` = "invoice_id". */
  INVOICE_NOT_FOUND: -31050,
} as const;

export type PaymeErrorCode = (typeof PAYME_ERROR)[keyof typeof PAYME_ERROR];

export interface LocalizedMessage {
  ru: string;
  uz: string;
  en: string;
}

export const PAYME_MESSAGES: Record<PaymeErrorCode, LocalizedMessage> = {
  [PAYME_ERROR.METHOD_NOT_ALLOWED]: {
    ru: 'Метод не разрешён. Используйте POST.',
    uz: 'Metod ruxsat etilmagan. POST ishlating.',
    en: 'Method not allowed. Use POST.',
  },
  [PAYME_ERROR.PARSE_ERROR]: {
    ru: 'Ошибка разбора JSON',
    uz: "JSON o'qishda xatolik",
    en: 'JSON parse error',
  },
  [PAYME_ERROR.INVALID_REQUEST]: {
    ru: 'Неверный запрос',
    uz: "So'rov noto'g'ri",
    en: 'Invalid request',
  },
  [PAYME_ERROR.METHOD_NOT_FOUND]: {
    ru: 'Метод не найден',
    uz: 'Metod topilmadi',
    en: 'Method not found',
  },
  [PAYME_ERROR.AUTH]: {
    ru: 'Недостаточно привилегий для выполнения метода',
    uz: 'Metodni bajarish uchun huquq yetarli emas',
    en: 'Insufficient privileges to perform the method',
  },
  [PAYME_ERROR.SYSTEM]: {
    ru: 'Системная ошибка',
    uz: 'Tizim xatosi',
    en: 'System error',
  },
  [PAYME_ERROR.WRONG_AMOUNT]: {
    ru: 'Неверная сумма',
    uz: "Summa noto'g'ri",
    en: 'Wrong amount',
  },
  [PAYME_ERROR.TX_NOT_FOUND]: {
    ru: 'Транзакция не найдена',
    uz: 'Tranzaksiya topilmadi',
    en: 'Transaction not found',
  },
  [PAYME_ERROR.CANNOT_CANCEL]: {
    ru: 'Невозможно отменить транзакцию',
    uz: 'Tranzaksiyani bekor qilib bo\'lmaydi',
    en: 'Unable to cancel the transaction',
  },
  [PAYME_ERROR.INVALID_STATE]: {
    ru: 'Невозможно выполнить операцию в текущем состоянии транзакции',
    uz: 'Tranzaksiya holati bu amalga mos emas',
    en: 'The operation is not possible in the current transaction state',
  },
  [PAYME_ERROR.INVOICE_NOT_FOUND]: {
    ru: 'Счёт не найден, отменён или уже оплачен',
    uz: "Hisob-faktura topilmadi, bekor qilingan yoki to'langan",
    en: 'Invoice not found, cancelled or already paid',
  },
};

export class PaymeError extends Error {
  constructor(
    readonly code: PaymeErrorCode,
    readonly data?: unknown,
  ) {
    super(PAYME_MESSAGES[code].en);
    this.name = 'PaymeError';
  }
}

export interface JsonRpcErrorBody {
  jsonrpc: '2.0';
  id: unknown;
  error: { code: number; message: LocalizedMessage; data?: unknown };
}

export function paymeErrorBody(id: unknown, error: PaymeError): JsonRpcErrorBody {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: {
      code: error.code,
      message: PAYME_MESSAGES[error.code],
      ...(error.data !== undefined ? { data: error.data } : {}),
    },
  };
}
