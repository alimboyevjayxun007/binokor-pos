/**
 * The mock API omits permission-bound fields the same way the backend does, so
 * dev mock mode shows what a real user with those permissions would see.
 */
import axios from 'axios';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_PASSWORD } from './db';
import { handlers } from './handlers';
import { canPayCustomerDebt, maskDashboard, maskOrderCustomer, maskSalesReport } from './masking';
import { rolePermissions } from './permissions';
import type { AuthResponse, DashboardReport, Order, SalesReport } from '@/shared/types/domain';
import type { PermissionCode } from '@/shared/types/permissions';

const order = {
  id: 1, order_number: 'SOT-1', customer_id: 1, warehouse_id: 1, user_id: 1, status: 'YANGI',
  payment_status: 'TOLANMAGAN', subtotal: 1, discount: 0, total_amount: 1, paid_amount: 0, note: null,
  created_at: '', updated_at: '',
  customer: { id: 1, full_name: 'Mijoz', type: 'JISMONIY', phone: '+998901112233', address: 'Chilonzor' },
} satisfies Order;

const dashboard = {
  active_customers: 1, active_customers_delta: 0, low_stock_count: 0, low_stock_delta: 0,
  sales_chart: [], category_share: [], recent_orders: [order], low_stock_items: [],
} satisfies DashboardReport;

const sales = {
  total_revenue: 1, order_count: 1, average_check: 1, net_profit: 1, net_profit_delta: 0, monthly: [],
  top_products: [], top_customers: [{ customer_id: 1, full_name: 'Mijoz', order_count: 1, total: 1 }],
} satisfies SalesReport;

const without = (...codes: PermissionCode[]) => rolePermissions('ADMIN').filter((c) => !codes.includes(c));

describe('maskOrderCustomer', () => {
  it('keeps the contact fields with customers.read', () => {
    expect(maskOrderCustomer(order, rolePermissions('ADMIN'))).toEqual(order);
  });

  it('keeps only id, full_name and type without customers.read', () => {
    expect(maskOrderCustomer(order, without('customers.read')).customer)
      .toEqual({ id: 1, full_name: 'Mijoz', type: 'JISMONIY' });
  });
});

describe('maskDashboard', () => {
  it.each(['ADMIN', 'MENEJER', 'OMBORCHI', 'SOTUVCHI'] as const)('leaves the default %s report as is', (role) => {
    expect(maskDashboard(dashboard, rolePermissions(role))).toEqual(dashboard);
  });

  it('omits recent_orders without orders.read', () => {
    expect(maskDashboard(dashboard, without('orders.read'))).not.toHaveProperty('recent_orders');
  });

  it('omits the customer phone without customers.read', () => {
    const masked = maskDashboard(dashboard, without('customers.read'));
    expect(masked.recent_orders?.[0]?.customer).toEqual({ id: 1, full_name: 'Mijoz', type: 'JISMONIY' });
  });
});

describe('maskSalesReport', () => {
  it('keeps top_customers with customers.read', () => {
    expect(maskSalesReport(sales, rolePermissions('MENEJER'))).toEqual(sales);
  });

  it('omits top_customers without customers.read', () => {
    expect(maskSalesReport(sales, without('customers.read'))).not.toHaveProperty('top_customers');
  });
});

describe('canPayCustomerDebt', () => {
  it.each(['ADMIN', 'MENEJER', 'SOTUVCHI'] as const)('allows the default %s', (role) => {
    expect(canPayCustomerDebt(rolePermissions(role))).toBe(true);
  });

  it.each<PermissionCode>(['customers.payments.create', 'orders.payments.create'])('refuses without %s', (code) => {
    expect(canPayCustomerDebt(without(code))).toBe(false);
  });
});

describe('mock handlers with the default role permissions', () => {
  const server = setupServer(...handlers);
  const client = axios.create({ baseURL: `${window.location.origin}/api/v1`, validateStatus: () => true });

  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
  afterAll(() => server.close());

  async function tokenOf(email: string) {
    const login = await client.post<{ data: AuthResponse }>('/auth/login', { email, password: DEMO_PASSWORD });
    return { Authorization: `Bearer ${login.data.data.access_token}` };
  }

  it('ADMIN still gets recent orders with the customer phone and top customers', async () => {
    const headers = await tokenOf('admin@binokor.uz');
    const dashboardRes = await client.get<{ data: DashboardReport }>('/reports/dashboard', { headers });
    const recent = dashboardRes.data.data.recent_orders ?? [];
    expect(recent.length).toBeGreaterThan(0);
    expect(recent.some((o) => o.customer && 'phone' in o.customer)).toBe(true);

    const salesRes = await client.get<{ data: SalesReport }>('/reports/sales', { headers });
    expect(salesRes.data.data).toHaveProperty('top_customers');
  });

  it('OMBORCHI (no payment codes) is refused the customer debt payment', async () => {
    const headers = await tokenOf('omborchi@binokor.uz');
    const res = await client.post('/customers/1/payments', { amount: 1, method: 'NAQD' }, { headers });
    expect(res.status).toBe(403);
  });
});
