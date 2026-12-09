/**
 * The mock API omits permission-bound fields the same way the backend does, so
 * dev mock mode shows what a real user with those permissions would see.
 */
import axios from 'axios';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_PASSWORD } from './db';
import { handlers } from './handlers';
import {
  canPayCustomerDebt, maskDashboard, maskMovementMoney, maskOrderCustomer, maskOrderMoney, maskProductMoney,
  maskSalesReport, maskStockRow, maskStockSummary,
} from './masking';
import { rolePermissions } from './permissions';
import type { StockRow } from '@/features/warehouse/warehouse.types';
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
  it.each(['ADMIN', 'MENEJER', 'SOTUVCHI'] as const)('leaves the default %s report as is', (role) => {
    expect(maskDashboard(dashboard, rolePermissions(role), role)).toEqual(dashboard);
  });

  it('omits active customers and recent-order money for OMBORCHI', () => {
    const masked = maskDashboard(dashboard, rolePermissions('OMBORCHI'), 'OMBORCHI');
    expect(masked).not.toHaveProperty('active_customers');
    expect(masked).not.toHaveProperty('active_customers_delta');
    expect(masked.recent_orders?.[0]).not.toHaveProperty('total_amount');
    expect(masked.recent_orders?.[0]).toHaveProperty('order_number');
  });

  it('omits recent_orders without orders.read', () => {
    expect(maskDashboard(dashboard, without('orders.read'))).not.toHaveProperty('recent_orders');
  });

  it('omits the customer phone without customers.read', () => {
    const masked = maskDashboard(dashboard, without('customers.read'));
    expect(masked.recent_orders?.[0]?.customer).toEqual({ id: 1, full_name: 'Mijoz', type: 'JISMONIY' });
  });
});

describe('OMBORCHI money masking (ADR-12)', () => {
  const full: Order = {
    ...order, vat_total: 1, due_date: null, payments: [],
    items: [{
      id: 1, order_id: 1, product_id: 1, quantity: 1, unit_price: 5, list_price: 5, total_price: 5, vat_amount: 1,
    }],
  };

  it('keeps everything for other roles', () => {
    expect(maskOrderMoney(full, 'MENEJER')).toEqual(full);
  });

  it('drops order, item and payment money', () => {
    const masked = maskOrderMoney(full, 'OMBORCHI');
    for (const key of ['payment_status', 'subtotal', 'discount', 'total_amount', 'paid_amount', 'due_date', 'vat_total', 'payments']) {
      expect(masked, key).not.toHaveProperty(key);
    }
    expect(masked.items?.[0]).not.toHaveProperty('unit_price');
    expect(masked.items?.[0]).not.toHaveProperty('total_price');
    expect(masked.items?.[0]?.quantity).toBe(1);
  });

  it('drops product prices, stock values and movement prices', () => {
    const product = { id: 1, sale_price: 5, prices: { CHAKANA: 5 }, name: 'x' } as unknown as Parameters<typeof maskProductMoney>[0];
    expect(maskProductMoney(product, 'OMBORCHI')).not.toHaveProperty('sale_price');
    expect(maskProductMoney(product, 'OMBORCHI')).not.toHaveProperty('prices');
    expect(maskProductMoney(product, 'ADMIN')).toHaveProperty('sale_price');

    const row: StockRow = { product_id: 1, sku: 's', name: 'n', unit: 'kg', min_stock: 1, per_warehouse: [], total: 1, level: 'YETARLI', value: 9 };
    expect(maskStockRow(row, 'OMBORCHI')).not.toHaveProperty('value');

    const summary = {
      warehouses: [{ warehouse_id: 1, name: 'A', address: null, product_count: 1, value: 9 }],
      total_value: 9, product_count: 1, levels: { KRITIK: 0, KAM: 0, YETARLI: 1 },
    };
    const maskedSummary = maskStockSummary(summary, 'OMBORCHI');
    expect(maskedSummary).not.toHaveProperty('total_value');
    expect(maskedSummary.warehouses[0]).not.toHaveProperty('value');

    const movement = { id: 1, unit_price: 3, quantity: 1 } as unknown as Parameters<typeof maskMovementMoney>[0];
    expect(maskMovementMoney(movement, 'OMBORCHI')).not.toHaveProperty('unit_price');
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

  it('OMBORCHI gets no money fields from orders, products and stock, and 403 on customers', async () => {
    const headers = await tokenOf('omborchi@binokor.uz');
    const orders = await client.get<{ data: Order[] }>('/orders', { headers });
    expect(orders.data.data.length).toBeGreaterThan(0);
    expect(orders.data.data.every((o) => !('total_amount' in o) && !('payment_status' in o))).toBe(true);

    const products = await client.get<{ data: Record<string, unknown>[] }>('/products', { headers });
    expect(products.data.data.every((p) => !('sale_price' in p))).toBe(true);

    const summary = await client.get<{ data: Record<string, unknown> }>('/stock/summary', { headers });
    expect(summary.data.data).not.toHaveProperty('total_value');

    const dashboardRes = await client.get<{ data: DashboardReport }>('/reports/dashboard', { headers });
    expect(dashboardRes.data.data).not.toHaveProperty('active_customers');

    expect((await client.get('/customers', { headers })).status).toBe(403);
    expect((await client.get('/customers/1', { headers })).status).toBe(403);
  });

  it('OMBORCHI (no payment codes) is refused the customer debt payment', async () => {
    const headers = await tokenOf('omborchi@binokor.uz');
    const res = await client.post('/customers/1/payments', { amount: 1, method: 'NAQD' }, { headers });
    expect(res.status).toBe(403);
  });
});
