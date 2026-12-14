/**
 * POS-02 (ACCEPTANCE.md, E-bo'lim) — termal chek printeri shabloni.
 *
 * Ekranda HECH QACHON ko'rinmaydi (`receipt-print` klassi — `shell.css`dagi
 * `@media print` qoidasi orqali faqat chop etishda ko'rsatiladi, boshqa
 * barcha UI shu rejimda `display:none`). 58mm/80mm o'lchamlar
 * `OrderDetailPage.tsx`dagi ikki tugma orqali tanlanadi — `document.body`ga
 * qo'yilgan `data-receipt-width` atributi CSSda kengligini belgilaydi
 * (React holat/qayta render kechikishisiz, `window.print()` chaqirilishidan
 * OLDIN sinxron ravishda).
 */
import { formatDateTime, formatMoney, formatQuantity } from '@/shared/lib/format';
import { PAYMENT_METHOD_LABEL } from '@/shared/types/domain';
import type { Order } from '@/shared/types/domain';
import { useReceiptConfig } from './receipt-config.api';

export interface ReceiptFiscalInfo {
  fiscal_sign: string | null;
  qr_url: string | null;
  receipt_number: string | null;
}

interface ReceiptPrintProps {
  order: Order;
  /**
   * The latest successful SALE receipt (`latestSaleReceipt`), never a refund
   * one; `undefined`/`null` while the sale is not fiscalised.
   */
  fiscalReceipt?: ReceiptFiscalInfo | null;
  /** ADR-14 — the confirmed REFUND receipt of a cancelled sale. */
  refundReceipt?: ReceiptFiscalInfo | null;
}

export function ReceiptPrint({ order, fiscalReceipt, refundReceipt }: ReceiptPrintProps) {
  const remaining = Math.max(0, (order.total_amount ?? 0) - (order.paid_amount ?? 0));
  // The order status may already describe a later refund receipt, so the
  // confirmed sale receipt alone decides.
  const isFiscalConfirmed = Boolean(fiscalReceipt?.qr_url);
  // A cancelled sale is never printed as a valid one: no sale QR, a clear mark instead.
  const isCancelled = order.status === 'BEKOR_QILINGAN';

  // DE-FIX band 1 (POS-02, soha mutaxassisi qabul auditi) — do'kon
  // STIR/INN, rasmiy nomi, manzil, telefon va kassa/fiskal modul raqami
  // ENDI `.env` orqali sozlanadigan `GET /config/receipt`dan keladi (ilgari
  // faqat "BINOKOR" degan qattiq kodlangan nom bor edi). So'ralgan paytda
  // hali javob kelmagan bo'lsa ("—") ko'rsatiladi — chop etish tugmasi
  // bosilguncha odatda allaqachon keladi (`staleTime` 10 daqiqa).
  // ADR-13 — a sale on a register prints that register's fiscal module and serial numbers.
  const receiptConfigQuery = useReceiptConfig(order.cash_register_id ?? undefined);
  const shopConfig = receiptConfigQuery.data;

  return (
    <div className="receipt-print" aria-hidden>
      <div className="receipt-print__center receipt-print__strong">{shopConfig?.legal_name ?? 'BINOKOR'}</div>
      <div className="receipt-print__center">Qurilish mollari savdosi</div>
      {/* DE-FIX band 1 — qonuniy rekvizitlar: STIR/INN, manzil, telefon,
          kassa/fiskal modul raqami. Sozlanmagan bo'lsa "—" ko'rsatiladi —
          SOXTA raqam hech qachon chiqarilmaydi (BRIEF.md 6-qoida). */}
      <div className="receipt-print__center receipt-print__small">STIR: {shopConfig?.inn ?? '—'}</div>
      {shopConfig?.address ? (
        <div className="receipt-print__center receipt-print__small">{shopConfig.address}</div>
      ) : null}
      {shopConfig?.phone ? (
        <div className="receipt-print__center receipt-print__small">Tel: {shopConfig.phone}</div>
      ) : null}
      <div className="receipt-print__row">
        <span>Kassa/fiskal modul №</span>
        <span>{shopConfig?.fiscal_module_number ?? 'sozlanmagan'}</span>
      </div>
      {/* ADR-13 — register serial number; only for a sale made on a register. */}
      {shopConfig?.serial_number ? (
        <div className="receipt-print__row">
          <span>Kassa zavod raqami</span>
          <span>{shopConfig.serial_number}</span>
        </div>
      ) : null}
      <div className="receipt-print__hr" />

      {isCancelled ? (
        <div className="receipt-print__center receipt-print__strong">BEKOR QILINGAN — sotuv bekor qilingan</div>
      ) : null}
      <div className="receipt-print__row">
        <span>Chek №</span>
        <span>{order.order_number}</span>
      </div>
      <div className="receipt-print__row">
        <span>Sana</span>
        <span>{formatDateTime(order.created_at)}</span>
      </div>
      <div className="receipt-print__row">
        <span>Kassir</span>
        <span>{order.user?.full_name ?? '—'}</span>
      </div>
      <div className="receipt-print__hr" />

      {(order.items ?? []).map((item) => (
        <div key={item.id} className="receipt-print__item">
          <div>{item.product?.name ?? '—'}</div>
          <div className="receipt-print__row">
            {/* DE-FIX band 1 — qator darajasida QQS stavkasi (ilgari faqat
                sotuv darajasidagi umumiy summa ko'rsatilardi). */}
            <span>
              {formatQuantity(item.quantity, item.unit?.short_name ?? item.product?.unit?.short_name)} × {formatMoney(item.unit_price ?? 0)}
              {' · QQS '}{item.vat_percent ?? 0}%
            </span>
            <span>{formatMoney(item.total_price ?? 0)}</span>
          </div>
          {/* DE-FIX band 1 — mahsulot MXIK kodi va shtrix-kodi, faqat
              to'ldirilgan bo'lsa (soxta/bo'sh qiymat ko'rsatilmaydi). */}
          {item.product?.mxik_code || item.product?.barcode ? (
            <div className="receipt-print__small">
              {item.product?.mxik_code ? `MXIK: ${item.product.mxik_code}` : null}
              {item.product?.mxik_code && item.product?.barcode ? ' · ' : null}
              {item.product?.barcode ? `Shtrix-kod: ${item.product.barcode}` : null}
            </div>
          ) : null}
        </div>
      ))}
      <div className="receipt-print__hr" />

      <div className="receipt-print__row">
        <span>Oraliq summa</span>
        <span>{formatMoney(order.subtotal ?? 0)}</span>
      </div>
      {(order.discount ?? 0) > 0 ? (
        <div className="receipt-print__row">
          <span>Chegirma</span>
          <span>-{formatMoney(order.discount ?? 0)}</span>
        </div>
      ) : null}
      {/* POS-04 — soliq hisoboti uchun QQS summasi majburiy ko'rsatiladi. */}
      <div className="receipt-print__row">
        <span>Shu jumladan QQS</span>
        <span>{formatMoney(order.vat_total ?? 0)}</span>
      </div>
      <div className="receipt-print__row receipt-print__strong">
        <span>JAMI</span>
        <span>{formatMoney(order.total_amount ?? 0)}</span>
      </div>

      <div className="receipt-print__hr" />
      {(order.payments ?? []).map((p) => (
        <div key={p.id} className="receipt-print__row">
          <span>{p.type === 'QAYTARISH' ? 'Qaytarildi' : "To'lov"} ({PAYMENT_METHOD_LABEL[p.method]})</span>
          <span>{formatMoney(p.amount)}</span>
        </div>
      ))}
      {remaining > 0 ? (
        <div className="receipt-print__row receipt-print__strong">
          <span>Qarz qoldig'i</span>
          <span>{formatMoney(remaining)}</span>
        </div>
      ) : null}

      <div className="receipt-print__hr" />
      <div className="receipt-print__center receipt-print__qr">
        {isCancelled ? (
          <>
            <div className="receipt-print__strong">BEKOR QILINGAN</div>
            {fiscalReceipt?.receipt_number ? <div>Sotuv cheki: №{fiscalReceipt.receipt_number}</div> : null}
            {refundReceipt?.receipt_number ? <div>Qaytarish cheki: №{refundReceipt.receipt_number}</div> : null}
          </>
        ) : isFiscalConfirmed ? (
          <>
            <div>Fiskal chek: {fiscalReceipt?.receipt_number ?? '—'}</div>
            <div className="receipt-print__small">{fiscalReceipt?.qr_url}</div>
          </>
        ) : (
          // BRIEF.md 6-qoida / ACCEPTANCE.md POS-02 — soxta/bo'sh QR HECH
          // QACHON chiqarilmaydi: operator ulanmagan/urinmoqda/rad etgan
          // holatda ANIQ matn ko'rsatiladi.
          <div className="receipt-print__strong">FISKAL CHEK EMAS — norasmiy nusxa</div>
        )}
      </div>
      <div className="receipt-print__center receipt-print__small">Xaridingiz uchun rahmat!</div>
    </div>
  );
}
