import type { SalesChartRange } from './sales-chart.util.js';
import type { Customer, Order } from '../../database/entities/index.js';

/**
 * `GET /reports/dashboard` -> `recent_orders` qatori.
 *
 * SEC-02/PII (ACCEPTANCE.md, B-bo'lim) — xom `Order` entity'si (ichidagi
 * to'liq `customer`/`warehouse`/`user` bilan) qaytarilsa, mijozning
 * `phone`/`email`/`address`/`inn`si dashboard ochiq bo'lgan BARCHA rolga
 * (shu jumladan OMBORCHI) sizib chiqardi — `orders.service.ts` dagi
 * `OrderListItem` bilan BIR XIL g'oyada, faqat kerakli maydonlar qoladi.
 * `customer.phone` esa `canSeeCustomerContact`ga ko'ra ixtiyoriy.
 */
export interface DashboardRecentOrder {
  id: number;
  order_number: string;
  customer_id: number;
  warehouse_id: number;
  user_id: number;
  status: Order['status'];
  /** ADR-12 — the five fields below are omitted for OMBORCHI (no money). */
  payment_status?: Order['payment_status'];
  subtotal?: number;
  discount?: number;
  total_amount?: number;
  paid_amount?: number;
  note: string | null;
  created_at: Date;
  updated_at: Date;
  customer?: { id: number; full_name: string; type: Customer['type']; phone?: string | null };
  warehouse?: { id: number; name: string };
  user?: { id: number; full_name: string };
}

/**
 * `GET /reports/dashboard` javobi.
 *
 * Maydonlar frontend `02-frontend/src/shared/types/domain.ts` dagi
 * `DashboardReport` interfeysiga AYNAN mos bo'lishi shart.
 *
 * `monthly_sales`/`monthly_sales_delta`/`unpaid_amount`/`unpaid_delta` —
 * moliyaviy KPI (`canSeeFinancialKpi`, ACCEPTANCE.md B-bo'lim): OMBORCHI
 * uchun bu maydonlar javobdan BUTUNLAY olib tashlanadi (`delete`, `0`/`null`
 * emas), shuning uchun ixtiyoriy (`?`).
 */
export interface DashboardReport {
  monthly_sales?: number;
  monthly_sales_delta?: number;
  /** Omitted for OMBORCHI (ADR-12): customers are not his business. */
  active_customers?: number;
  active_customers_delta?: number;
  low_stock_count: number;
  low_stock_delta: number;
  unpaid_amount?: number;
  unpaid_delta?: number;
  /** Omitted for a role without financial KPIs (OMBORCHI); SOTUVCHI gets own sales only. */
  sales_chart?: { month: string; amount: number }[];
  category_share?: { name: string; amount: number; percent: number }[];
  /** Absent when the caller lacks `orders.read`. */
  recent_orders?: DashboardRecentOrder[];
  low_stock_items: {
    product_id: number;
    product_name: string;
    warehouse_name: string;
    quantity: number;
    min_stock: number;
    unit: string;
  }[];
}

/**
 * `GET /reports/sales` javobi.
 *
 * Frontend `domain.ts` dagi `SalesReport` interfeysiga AYNAN mos.
 */
export interface SalesReport {
  total_revenue: number;
  order_count: number;
  average_check: number;
  net_profit: number;
  net_profit_delta: number;
  /**
   * RET-08 (ACCEPTANCE.md, D-bo'lim) — naqd oqimi (kassadan haqiqiy kirim-
   * chiqim), `total_revenue`dan FARQLI: hisob-faktura (accrual) emas,
   * `payments` jadvalidan `SUM(CASE type='TOLOV' THEN amount ELSE -amount
   * END)`. Sotuv bekor qilinganda yozilgan `QAYTARISH` shu yerda AYRILADI —
   * kassaning haqiqiy balansini ko'rsatadi (`reports.service.ts`).
   */
  net_cash_flow: number;
  /**
   * POS-04 (ACCEPTANCE.md, E-bo'lim) — tanlangan davrdagi QQS yig'indisi
   * (`order_items.vat_amount`, prorata EMAS — soliq summasi chegirma
   * nisbatiga qarab taqsimlanmaydi, har bir qator o'z MUHRLANGAN QQS
   * summasini olib keladi). Soliq hisoboti uchun kerak.
   */
  vat_total: number;
  monthly: { month: string; revenue: number; profit: number }[];
  top_products: {
    product_id: number;
    name: string;
    quantity: number;
    unit: string;
    revenue: number;
  }[];
  /** Absent when the caller lacks `customers.read`. */
  top_customers?: {
    customer_id: number;
    full_name: string;
    order_count: number;
    total: number;
  }[];
}

/**
 * `GET /reports/top-products` javobi (ACCEPTANCE.md B-bo'lim — brief talab
 * qiladi, ilgari kodda yo'q edi). `revenue` chegirma hisobga olingan
 * ("prorated") summa — `reports.service.ts` dagi `sales()` bilan bir xil
 * mantiq.
 */
export interface TopProductRow {
  product_id: number;
  name: string;
  unit: string;
  quantity: number;
  revenue: number;
}

/** `GET /reports/stock` javobi. */
export interface StockReport {
  total_value: number;
  by_warehouse: { warehouse_id: number; name: string; product_count: number; value: number }[];
  by_category: { category_id: number; name: string; product_count: number; value: number }[];
  critical: {
    product_id: number;
    name: string;
    sku: string;
    warehouse_name: string;
    quantity: number;
    min_stock: number;
    unit: string;
  }[];
}

/**
 * `GET /reports/sales-chart` (ADR-14). Zero-filled, oldest first, cancelled
 * orders excluded, Asia/Tashkent periods: `month` — 30 days (`YYYY-MM-DD`),
 * `quarter` — 13 ISO weeks (`YYYY-MM-DD` of the Monday), `year` — 12 months
 * (`YYYY-MM`).
 */
export interface SalesChartReport {
  range: SalesChartRange;
  points: { period: string; amount: number }[];
}

/** `GET /reports/abc` (ADR-17): whole list, value DESC, no pagination. */
export interface AbcReport {
  dimension: 'product' | 'category' | 'customer';
  metric: 'revenue' | 'profit' | 'quantity';
  from: string;
  to: string;
  a_share: number;
  b_share: number;
  total: number;
  items: {
    key: string;
    id: number;
    name: string;
    value: number;
    share_pct: number;
    cumulative_pct: number;
    class: 'A' | 'B' | 'C';
  }[];
  summary: Record<'A' | 'B' | 'C', { count: number; value: number; share_pct: number }>;
}
