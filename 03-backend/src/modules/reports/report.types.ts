import type { Order } from '../../database/entities/index.js';

/**
 * `GET /reports/dashboard` javobi.
 *
 * Maydonlar frontend `02-frontend/src/shared/types/domain.ts` dagi
 * `DashboardReport` interfeysiga AYNAN mos bo'lishi shart.
 */
export interface DashboardReport {
  monthly_sales: number;
  monthly_sales_delta: number;
  active_customers: number;
  active_customers_delta: number;
  low_stock_count: number;
  low_stock_delta: number;
  unpaid_amount: number;
  unpaid_delta: number;
  sales_chart: { month: string; amount: number }[];
  category_share: { name: string; amount: number; percent: number }[];
  recent_orders: Order[];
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
  monthly: { month: string; revenue: number; profit: number }[];
  top_products: {
    product_id: number;
    name: string;
    quantity: number;
    unit: string;
    revenue: number;
  }[];
  top_customers: {
    customer_id: number;
    full_name: string;
    order_count: number;
    total: number;
  }[];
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
