/**
 * Permission-bound fields of the mock API, mirroring the backend: a field the
 * user may not see is omitted from the response, not nulled.
 */
import type { DashboardReport, Order, SalesReport } from '@/shared/types/domain';
import type { PermissionCode } from '@/shared/types/permissions';

/** Without `customers.read` an embedded customer keeps only id, full_name and type. */
export function maskOrderCustomer(order: Order, permissions: readonly PermissionCode[]): Order {
  if (!order.customer || permissions.includes('customers.read')) return order;
  const { id, full_name, type } = order.customer;
  return { ...order, customer: { id, full_name, type } };
}

/** `recent_orders` needs `orders.read`; the customer phone inside it needs `customers.read`. */
export function maskDashboard(report: DashboardReport, permissions: readonly PermissionCode[]): DashboardReport {
  const { recent_orders, ...rest } = report;
  if (!permissions.includes('orders.read') || !recent_orders) return rest;
  return { ...rest, recent_orders: recent_orders.map((order) => maskOrderCustomer(order, permissions)) };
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
