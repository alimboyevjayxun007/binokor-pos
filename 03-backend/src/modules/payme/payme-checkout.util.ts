import type { PaymeConfig } from '../../config/configuration.js';

/** UZS (so'm) -> tiyin, rounded (`amount_tiyin = round(price * 100)`). */
export function toTiyin(amountUzs: number): number {
  return Math.round(amountUzs * 100);
}

/**
 * Hosted checkout link: `<host>/<base64(m=<merchant>;ac.invoice_id=<id>;a=<tiyin>;l=uz;c=<return>)>`.
 * `c` is omitted when no return URL is configured.
 */
export function buildCheckoutUrl(cfg: PaymeConfig, invoiceId: number, amountTiyin: number): string {
  const parts = [`m=${cfg.merchantId}`, `ac.invoice_id=${invoiceId}`, `a=${amountTiyin}`, 'l=uz'];
  if (cfg.returnUrl) parts.push(`c=${cfg.returnUrl}`);
  const encoded = Buffer.from(parts.join(';'), 'utf8').toString('base64');
  return `${cfg.checkoutUrl.replace(/\/+$/, '')}/${encoded}`;
}
