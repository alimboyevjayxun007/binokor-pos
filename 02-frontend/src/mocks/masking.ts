/**
 * Permission-bound fields of the mock API, mirroring the backend: a field the
 * user may not see is omitted from the response, not nulled.
 */
import type { StockRow, StockSummary } from '@/features/warehouse/warehouse.types';
import type { DashboardReport, Order, Product, SalesReport, StockMovement, UserRole } from '@/shared/types/domain';
import type { PermissionCode } from '@/shared/types/permissions';

/** ADR-12: OMBORCHI never receives money fields; the backend omits them by role. */
export const hidesMoney = (role: UserRole | undefined): boolean => role === 'OMBORCHI';

/** Omits order money fields, item prices and the whole `payments` list. */
export function maskOrderMoney(order: Order, role: UserRole | undefined): Order {
  if (!hidesMoney(role)) return order;
  const {
    payment_status: _ps, subtotal: _st, discount: _d, total_amount: _t, paid_amount: _pa, due_date: _due,
    vat_total: _vat, payments: _payments, items, ...rest
  } = order;
  const masked: Order = rest;
  if (items) {
    masked.items = items.map((item) => {
      const {
        unit_price: _up, list_price: _lp, total_price: _tp, vat_amount: _va, ...itemRest
      } = item;
      return itemRest;
    });
  }
  return masked;
}

/** Omits `sale_price` and `prices`. */
export function maskProductMoney(product: Product, role: UserRole | undefined): Product {
  if (!hidesMoney(role)) return product;
  const { sale_price: _sp, prices: _prices, ...rest } = product;
  return rest;
}

export function maskStockRow(row: StockRow, role: UserRole | undefined): StockRow {
  if (!hidesMoney(role)) return row;
  const { value: _value, ...rest } = row;
  return rest;
}

export function maskStockSummary(summary: StockSummary, role: UserRole | undefined): StockSummary {
  if (!hidesMoney(role)) return summary;
  const { total_value: _tv, warehouses, ...rest } = summary;
  return { ...rest, warehouses: warehouses.map(({ value: _v, ...w }) => w) };
}

export function maskMovementMoney(movement: StockMovement, role: UserRole | undefined): StockMovement {
  if (!hidesMoney(role)) return movement;
  const { unit_price: _up, ...rest } = movement;
  return rest;
}

/** Without `customers.read` an embedded customer keeps only id, full_name and type. */
export function maskOrderCustomer(order: Order, permissions: readonly PermissionCode[]): Order {
  if (!order.customer || permissions.includes('customers.read')) return order;
  const { id, full_name, type } = order.customer;
  return { ...order, customer: { id, full_name, type } };
}

/** `recent_orders` needs `orders.read`; the customer phone inside it needs `customers.read`. */
export function maskDashboard(
  report: DashboardReport,
  permissions: readonly PermissionCode[],
  role?: UserRole,
): DashboardReport {
  const { recent_orders, active_customers, active_customers_delta, ...base } = report;
  // `active_customers*` needs `customers.read` (omitted for OMBORCHI, ADR-12).
  const rest: DashboardReport = permissions.includes('customers.read')
    ? { ...base, active_customers, active_customers_delta }
    : base;
  if (!permissions.includes('orders.read') || !recent_orders) return rest;
  return {
    ...rest,
    recent_orders: recent_orders.map((order) => maskOrderMoney(maskOrderCustomer(order, permissions), role)),
  };
}

/** `top_customers` needs `customers.read`. */
export function maskSalesReport(report: SalesReport, permissions: readonly PermissionCode[]): SalesReport {
  if (permissions.includes('customers.read')) return report;
  const { top_customers: _omitted, ...rest } = report;
  return rest;
}

/** `POST /customers/:id/payments` settles orders, so it needs both codes. */
export const canPayCustomerDebt = (permissions: readonly PermissionCode[]): boolean =>
  permissions.includes('customers.payments.create') && permissions.includes('orders.payments.create');
