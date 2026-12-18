/**
 * PRM — buttons, blocks and requests inside pages follow the effective
 * permissions: with the code a place is rendered, without it it is not, and no
 * page fires a request the user is not allowed to make.
 */
import { render, screen, waitFor, within, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions } from '@/mocks/permissions';
import type { UserRole } from '@/shared/types/domain';
import type { PermissionCode } from '@/shared/types/permissions';

const { fake, getListMock, getItemMock, postItemMock, patchItemMock } = vi.hoisted(() => {
  const warehouse = { id: 1, name: 'Markaziy ombor', address: null, manager_id: null, is_active: true, created_at: '' };
  const product = {
    id: 1, sku: 'SM-001', name: 'Sement M400', category_id: 1, unit_id: 1, supplier_id: 1, purchase_price: 1000,
    sale_price: 2000, min_stock: 5, description: null, image_url: null, is_active: true, created_at: '', updated_at: '',
    mxik_code: null, category: { id: 1, name: 'Sementlar' }, supplier: { id: 1, name: 'Qizilqum AJ' },
    unit: { id: 1, name: 'Qop', short_name: 'qop' }, total_stock: 50, stock_level: 'YETARLI', warehouse_stock: 50,
  };
  const customer = {
    id: 1, full_name: 'Test Mijoz', type: 'JISMONIY', phone: '+998901112233', email: null, address: 'Chilonzor',
    inn: null, debt: 5000, created_at: '', updated_at: '',
  };
  const supplier = {
    id: 1, name: 'Qizilqum AJ', contact_person: null, phone: null, email: null, address: null, inn: null,
    is_active: true, created_at: '', product_count: 1, debt: 600000,
  };
  const order = {
    id: 1, order_number: 'SOT-2026-000001', customer_id: 1, warehouse_id: 1, user_id: 1, status: 'YANGI',
    payment_status: 'QISMAN', subtotal: 100000, discount: 0, total_amount: 100000, paid_amount: 40000, note: null,
    created_at: '2026-01-01T10:00:00.000Z', updated_at: '', items: [], payments: [], fiscal_status: 'XATOLIK',
    delivery_status: 'TAYINLANDI', delivery_user_id: 7, customer: { id: 1, full_name: 'Test Mijoz', type: 'JISMONIY' },
  };
  const dashboard = {
    monthly_sales: 1, monthly_sales_delta: 0, active_customers: 1, active_customers_delta: 0, low_stock_count: 0,
    low_stock_delta: 0, unpaid_amount: 1, unpaid_delta: 0, sales_chart: [], category_share: [],
    recent_orders: [order], low_stock_items: [],
  };
  const sales = {
    total_revenue: 1, order_count: 1, average_check: 1, net_profit: 1, net_profit_delta: 0,
    monthly: [{ month: '2026-01', revenue: 100000, profit: 50000 }],
    top_products: [{ product_id: 1, name: 'Sement M400', quantity: 1, unit: 'qop', revenue: 100000 }],
    top_customers: [{ customer_id: 1, full_name: 'Test Mijoz', order_count: 1, total: 100000 }],
  };
  const state = {
    product: product as Record<string, unknown>,
    customer: customer as Record<string, unknown>,
    order: order as Record<string, unknown>,
    dashboard: dashboard as Record<string, unknown>,
    sales: sales as Record<string, unknown>,
    openShift: true,
    shiftOwner: 1,
    /** Stock answers without `value`/`total_value`, like the backend does for OMBORCHI. */
    stockMasked: false,
    initial: { product, customer, order, dashboard, sales },
  };

  function list(url: string): unknown[] {
    switch (url) {
      case '/warehouses': return [warehouse];
      case '/products': case '/products/low-stock': return [state.product];
      case '/categories': return [{ id: 1, name: 'Sementlar', slug: 's', parent_id: null, description: null, created_at: '' }];
      case '/units': return [{ id: 1, name: 'Qop', short_name: 'qop' }];
      case '/suppliers': return [supplier];
      case '/customers': return [state.customer];
      case '/orders': return [state.order];
      case '/stock': return [{
        product_id: 1, sku: 'SM-001', name: 'Sement M400', unit: 'qop', min_stock: 5, total: 50, level: 'YETARLI',
        ...(state.stockMasked ? {} : { value: 1000 }), per_warehouse: [{ warehouse_id: 1, warehouse_name: 'Markaziy ombor', quantity: 50 }],
      }];
      case '/stock-movements': return [{
        id: 1, product_id: 1, warehouse_id: 1, user_id: 1, type: 'KIRIM', quantity: 3, unit_price: 1,
        note: null, created_at: '2026-01-01T10:00:00.000Z', product: { id: 1, name: 'Sement M400', sku: 'SM-001' },
      }];
      case '/warehouse-transfers': return [{
        id: 3, from_warehouse_id: 1, to_warehouse_id: 2, status: 'YUBORILDI', sent_by: 1, received_by: null,
        sent_at: '2026-01-01T10:00:00.000Z', received_at: null, note: null,
      }];
      case '/supplies': case '/cash-shifts': return [];
      case '/cash-registers': return [{
        id: 1, warehouse_id: 1, warehouse: null, name: 'Kassa 1', printer_connection: 'NETWORK', printer_host: '192.168.1.200',
        printer_port: 9100, printer_name: null, paper_width: 80, serial_number: null, fiscal_module_number: null,
        is_active: true, created_at: '', updated_at: '',
      }];
      case '/users': return [
        { id: 1, full_name: 'Boshliq Admin', email: 'a@b.uz', role: 'ADMIN', phone: null, is_active: false, created_at: '', updated_at: '' },
        { id: 2, full_name: 'Oddiy Sotuvchi', email: 's@b.uz', role: 'SOTUVCHI', phone: null, is_active: true, created_at: '', updated_at: '' },
        { id: 3, full_name: 'Boshqa Menejer', email: 'm@b.uz', role: 'MENEJER', phone: null, is_active: false, created_at: '', updated_at: '' },
        { id: 4, full_name: 'Platforma Egasi', email: 'p@b.uz', role: 'SUPERADMIN', phone: null, is_active: false, created_at: '', updated_at: '' },
      ];
      default: throw new Error(`unexpected getList: ${url}`);
    }
  }

  function item(url: string): unknown {
    switch (url) {
      case '/reports/dashboard': return state.dashboard;
      case '/reports/sales': return state.sales;
      case '/reports/sales-chart': return { range: 'month', points: [] };
      case '/reports/abc': return {
        dimension: 'product', metric: 'revenue', from: '', to: '', a_share: 80, b_share: 95, total: 0, items: [],
        summary: { A: { count: 0, value: 0, share_pct: 0 }, B: { count: 0, value: 0, share_pct: 0 }, C: { count: 0, value: 0, share_pct: 0 } },
      };
      case '/orders/1': return state.order;
      case '/orders/delivery-candidates': return [{ id: 7, full_name: 'Yetkazuvchi', role: 'OMBORCHI' }];
      case '/fiscal/orders/1': return { order_id: 1, fiscal_status: 'XATOLIK', receipts: [] };
      case '/config/receipt': return { legal_name: 'X', inn: null, address: null, phone: null, fiscal_module_number: null };
      case '/store/requisites': return { legal_name: null, inn: null, address: null, phone: null };
      case '/products/1': return state.product;
      case '/suppliers/1': return supplier;
      case '/suppliers/1/statement': return {
        supplier: { id: 1, name: 'Qizilqum AJ' }, from: null, to: null, opening_balance: 0, lines: [], closing_balance: 0,
      };
      case '/stock/summary': return {
        product_count: 1,
        ...(state.stockMasked ? {} : { total_value: 1 }),
        warehouses: [{ warehouse_id: 1, name: 'Markaziy ombor', address: null, product_count: 1, ...(state.stockMasked ? {} : { value: 1000 }) }],
        levels: { YETARLI: 1, KAM: 0, KRITIK: 0 },
      };
      case '/cash-shifts/current':
        if (!state.openShift) throw Object.assign(new Error('not found'), { response: { status: 404 } });
        return {
          id: 9, warehouse_id: 1, opened_by: state.shiftOwner, status: 'OCHIQ', opened_at: '2026-01-01T10:00:00.000Z', starting_cash: 0, expected_cash: 0,
          cash_register_id: 1, cash_register: { id: 1, name: 'Kassa 1', paper_width: 80, printer_connection: 'NETWORK' },
        };
      default: throw new Error(`unexpected getItem: ${url}`);
    }
  }

  return {
    fake: state,
    getListMock: vi.fn(async (url: string, _params?: unknown) => {
      const data = list(url);
      return { data, meta: { page: 1, limit: 20, total: data.length, totalPages: 1 } };
    }),
    getItemMock: vi.fn(async (url: string, _params?: unknown) => item(url)),
    postItemMock: vi.fn(async (_url: string, _body?: unknown) => ({})),
    patchItemMock: vi.fn(async (_url: string, _body?: unknown) => ({})),
  };
});

vi.mock('@/shared/lib/api', () => ({
  getList: getListMock,
  getItem: getItemMock,
  postItem: postItemMock,
  patchItem: patchItemMock,
  deleteItem: vi.fn(),
  tokenStore: { get: () => null, set: vi.fn(), clear: vi.fn() },
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import { useAuth } from '@/features/auth/auth.store';
import CashRegistersPage from './cash-registers/CashRegistersPage';
import CashShiftPage from './cash-shifts/CashShiftPage';
import CategoriesPage from './categories/CategoriesPage';
import CustomersPage from './customers/CustomersPage';
import DashboardPage from './dashboard/DashboardPage';
import NewOrderPage from './orders/NewOrderPage';
import OrderDetailPage from './orders/OrderDetailPage';
import OrdersPage from './orders/OrdersPage';
import ProductDetailPage from './products/ProductDetailPage';
import ProductsPage from './products/ProductsPage';
import ProfilePage from './profile/ProfilePage';
import ReportsPage from './reports/ReportsPage';
import AbcReportPage from './reports/AbcReportPage';
import SupplierDetailPage from './suppliers/SupplierDetailPage';
import SuppliersPage from './suppliers/SuppliersPage';
import UsersPage from './users/UsersPage';
import MovementsPage from './warehouse/MovementsPage';
import StockPage from './warehouse/StockPage';
import WarehouseTransfersPage from './warehouse/WarehouseTransfersPage';
import { NewMovementForm } from './warehouse/NewMovementForm';

interface Overrides { grant?: PermissionCode[]; revoke?: PermissionCode[] }

function signIn(role: UserRole, { grant = [], revoke = [] }: Overrides = {}) {
  signInWith(role, [...rolePermissions(role).filter((c) => !revoke.includes(c)), ...grant]);
}

function signInWith(role: UserRole, permissions: PermissionCode[]) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, permissions, phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

let client: QueryClient;

function renderPage(element: ReactElement, path = '/', pattern = path): RenderResult {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={pattern} element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Waits until every enabled query has answered. */
async function settled() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await waitFor(() => expect(client.isFetching()).toBe(0));
  await new Promise((resolve) => setTimeout(resolve, 0));
  await waitFor(() => expect(client.isFetching()).toBe(0));
}

const requested = () => [...getListMock.mock.calls, ...getItemMock.mock.calls].map((c) => c[0]);

const button = (name: string) => screen.queryByRole('button', { name });
const text = (value: string) => screen.queryByText(value);

const pages = {
  dashboard: () => renderPage(<DashboardPage />),
  orders: () => renderPage(<OrdersPage />),
  newOrder: () => renderPage(<NewOrderPage />),
  order: () => renderPage(<OrderDetailPage />, '/orders/1', '/orders/:id'),
  cash: () => renderPage(<CashShiftPage />),
  registers: () => renderPage(<CashRegistersPage />),
  customers: () => renderPage(<CustomersPage />),
  categories: () => renderPage(<CategoriesPage />),
  products: () => renderPage(<ProductsPage />),
  product: () => renderPage(<ProductDetailPage />, '/products/1', '/products/:id'),
  stock: () => renderPage(<StockPage />),
  movements: () => renderPage(<MovementsPage />),
  transfers: () => renderPage(<WarehouseTransfersPage />),
  suppliers: () => renderPage(<SuppliersPage />),
  supplier: () => renderPage(<SupplierDetailPage />, '/suppliers/1', '/suppliers/:id'),
  reports: () => renderPage(<ReportsPage />),
  abc: () => renderPage(<AbcReportPage />),
  users: () => renderPage(<UsersPage />),
  profile: () => renderPage(<ProfilePage />),
};

interface Place {
  name: string;
  page: keyof typeof pages;
  code: PermissionCode;
  /** A role that does NOT have the code by default (used for the grant case). */
  without: UserRole;
  /** Extra codes the grant case needs so that the place can exist at all. */
  also?: PermissionCode[];
  openShift?: boolean;
  find: () => HTMLElement | null;
}

const PLACES: Place[] = [
  { name: 'dashboard "Yangi sotuv"', page: 'dashboard', code: 'orders.create', without: 'OMBORCHI', find: () => button('Yangi sotuv') },
  { name: 'orders "Yangi sotuv"', page: 'orders', code: 'orders.create', without: 'OMBORCHI', find: () => button('Yangi sotuv') },
  { name: 'order status select', page: 'order', code: 'orders.update_status', without: 'SOTUVCHI', find: () => screen.queryByLabelText('Sotuv holati') },
  { name: 'order cancel', page: 'order', code: 'orders.update_status', without: 'SOTUVCHI', find: () => button('Bekor qilish') },
  { name: 'order add payment', page: 'order', code: 'orders.payments.create', without: 'OMBORCHI', find: () => button("To'lov qo'shish") },
  { name: 'order print', page: 'order', code: 'orders.payments.create', without: 'OMBORCHI', find: () => button('Chek (80mm)') },
  { name: 'order fiscal retry', page: 'order', code: 'fiscal.retry', without: 'OMBORCHI', find: () => button('Qayta urinish') },
  { name: 'order assign delivery', page: 'order', code: 'orders.delivery.assign', without: 'SOTUVCHI', also: ['orders.delivery_candidates.read'], find: () => button('Tayinlash') },
  { name: 'cash current shift', page: 'cash', code: 'cash_shifts.current.read', without: 'OMBORCHI', find: () => text('Joriy smena') },
  { name: 'cash open', page: 'cash', code: 'cash_shifts.open', without: 'OMBORCHI', also: ['cash_shifts.current.read'], openShift: false, find: () => button('Smenani ochish') },
  { name: 'cash close', page: 'cash', code: 'cash_shifts.close', without: 'OMBORCHI', also: ['cash_shifts.current.read'], find: () => button('Smenani yopish (Z-hisobot)') },
  { name: 'cash force close', page: 'cash', code: 'cash_shifts.force_close', without: 'SOTUVCHI', find: () => button('Majburan yopish (boshqa kassirning smenasi)') },
  { name: 'cash history', page: 'cash', code: 'cash_shifts.read', without: 'SOTUVCHI', find: () => text('Smenalar tarixi') },
  { name: 'cash register select', page: 'cash', code: 'cash_registers.read', without: 'OMBORCHI', also: ['cash_shifts.current.read'], find: () => screen.queryByLabelText('Kassa') },
  { name: 'register create', page: 'registers', code: 'cash_registers.manage', without: 'MENEJER', find: () => button('Yangi kassa') },
  { name: 'register edit', page: 'registers', code: 'cash_registers.manage', without: 'MENEJER', find: () => button('Tahrirlash') },
  { name: 'register deactivate', page: 'registers', code: 'cash_registers.manage', without: 'MENEJER', find: () => button('Nofaol qilish') },
  { name: 'register test print', page: 'registers', code: 'cash_registers.manage', without: 'MENEJER', find: () => button('Sinov cheki') },
  { name: 'requisites save', page: 'registers', code: 'stores.requisites.manage', without: 'MENEJER', find: () => button('Rekvizitlarni saqlash') },
  { name: 'customer create', page: 'customers', code: 'customers.create', without: 'OMBORCHI', find: () => button('Yangi mijoz') },
  { name: 'customer edit', page: 'customers', code: 'customers.update', without: 'OMBORCHI', find: () => button('Tahrirlash') },
  { name: 'customer delete', page: 'customers', code: 'customers.delete', without: 'SOTUVCHI', find: () => button("O'chirish") },
  { name: 'customer pay debt', page: 'customers', code: 'customers.payments.create', without: 'OMBORCHI', also: ['orders.payments.create'], find: () => button("To'lov qabul qilish") },
  // POST /customers/:id/payments also requires `orders.payments.create`.
  { name: 'customer pay debt (order payments)', page: 'customers', code: 'orders.payments.create', without: 'OMBORCHI', also: ['customers.payments.create'], find: () => button("To'lov qabul qilish") },
  { name: 'new order add customer', page: 'newOrder', code: 'customers.create', without: 'OMBORCHI', find: () => button("Yangi mijoz qo'shish") },
  { name: 'category create', page: 'categories', code: 'categories.manage', without: 'SOTUVCHI', find: () => button('Yangi kategoriya') },
  { name: 'category edit', page: 'categories', code: 'categories.manage', without: 'SOTUVCHI', find: () => button('Tahrirlash') },
  { name: 'category delete', page: 'categories', code: 'categories.manage', without: 'SOTUVCHI', find: () => button("O'chirish") },
  { name: 'product create', page: 'products', code: 'products.create', without: 'SOTUVCHI', find: () => button('Yangi mahsulot') },
  { name: 'product edit', page: 'products', code: 'products.update', without: 'SOTUVCHI', find: () => button('Tahrirlash') },
  { name: 'product delete', page: 'products', code: 'products.delete', without: 'SOTUVCHI', find: () => button("O'chirish") },
  { name: 'product detail edit', page: 'product', code: 'products.update', without: 'SOTUVCHI', find: () => button('Tahrirlash') },
  { name: 'product detail delete', page: 'product', code: 'products.delete', without: 'SOTUVCHI', find: () => button("O'chirish") },
  { name: 'product detail receive', page: 'product', code: 'stock_movements.create', without: 'SOTUVCHI', find: () => button('Kirim qilish') },
  { name: 'product detail warehouses', page: 'product', code: 'stock.read', without: 'SOTUVCHI', find: () => text("Omborlar bo'yicha qoldiq") },
  { name: 'product detail movements', page: 'product', code: 'stock_movements.read', without: 'SOTUVCHI', find: () => text('Oxirgi harakatlar') },
  { name: 'product detail statistics', page: 'product', code: 'stock_movements.read', without: 'SOTUVCHI', find: () => text('Statistika (30 kun)') },
  { name: 'stock "Kirim qilish" link', page: 'stock', code: 'stock_movements.read', without: 'SOTUVCHI', find: () => button('Kirim qilish') },
  { name: 'movements header buttons', page: 'movements', code: 'stock_movements.create', without: 'SOTUVCHI', find: () => screen.queryAllByRole('button', { name: 'Korreksiya' })[0] ?? null },
  { name: 'movements form', page: 'movements', code: 'stock_movements.create', without: 'SOTUVCHI', find: () => text("Yangi harakat qo'shish") },
  { name: 'transfer create', page: 'transfers', code: 'warehouse_transfers.manage', without: 'SOTUVCHI', find: () => button("Yangi ko'chirish") },
  { name: 'transfer receive', page: 'transfers', code: 'warehouse_transfers.manage', without: 'SOTUVCHI', find: () => button('Qabul qilish') },
  { name: 'supplier create', page: 'suppliers', code: 'suppliers.manage', without: 'SOTUVCHI', find: () => button('Yangi yetkazib beruvchi') },
  { name: 'supplier edit', page: 'suppliers', code: 'suppliers.manage', without: 'SOTUVCHI', find: () => button('Tahrirlash') },
  { name: 'supplier delete', page: 'suppliers', code: 'suppliers.manage', without: 'SOTUVCHI', find: () => button("O'chirish") },
  { name: 'supplier new invoice', page: 'supplier', code: 'supplies.manage', without: 'SOTUVCHI', find: () => button('Yangi faktura') },
  { name: 'supplier invoices', page: 'supplier', code: 'supplies.manage', without: 'SOTUVCHI', find: () => text('Fakturalar') },
  { name: 'supplier payment', page: 'supplier', code: 'suppliers.payments.create', without: 'SOTUVCHI', find: () => button("To'lov qilish") },
  { name: 'supplier statement', page: 'supplier', code: 'suppliers.statement.read', without: 'SOTUVCHI', find: () => text('Akt sverka') },
  { name: 'profile order count', page: 'profile', code: 'orders.read', without: 'SUPERADMIN', find: () => text('Jami sotuvlar') },
  { name: 'profile activity', page: 'profile', code: 'stock_movements.read', without: 'SUPERADMIN', find: () => text('Oxirgi faoliyat') },
  { name: 'dashboard "all orders"', page: 'dashboard', code: 'orders.read', without: 'SUPERADMIN', find: () => button("Hammasini ko'rish") },
  { name: 'dashboard recent orders', page: 'dashboard', code: 'orders.read', without: 'SUPERADMIN', find: () => text('Oxirgi sotuvlar') },
  { name: 'reports top customers', page: 'reports', code: 'customers.read', without: 'SUPERADMIN', also: ['reports.sales'], find: () => text('Eng faol mijozlar') },
  { name: 'reports customers CSV', page: 'reports', code: 'customers.read', without: 'SUPERADMIN', also: ['reports.sales'], find: () => button('Mijozlar CSV') },
];

beforeEach(() => {
  getListMock.mockClear();
  getItemMock.mockClear();
  postItemMock.mockClear();
  patchItemMock.mockClear();
  fake.product = fake.initial.product;
  fake.customer = fake.initial.customer;
  fake.order = fake.initial.order;
  fake.dashboard = fake.initial.dashboard;
  fake.sales = fake.initial.sales;
  fake.openShift = true;
  fake.shiftOwner = 1;
  fake.stockMasked = false;
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe.each(PLACES)('$name ($code)', ({ page, code, without, also = [], openShift = true, find }) => {
  it('is rendered when the code is granted', async () => {
    fake.openShift = openShift;
    signIn(without, { grant: [code, ...also] });
    pages[page]();
    await waitFor(() => expect(find()).toBeInTheDocument());
  });

  it('is not rendered when ADMIN has the code revoked', async () => {
    fake.openShift = openShift;
    signIn('ADMIN', { revoke: [code] });
    pages[page]();
    await settled();
    expect(find()).not.toBeInTheDocument();
  });
});

describe("closing somebody else's cash shift", () => {
  const closeButton = () => button('Smenani yopish (Z-hisobot)');

  /** ADR-13: in a warehouse with registers somebody else's shift is shown only after picking the register. */
  async function pickRegister() {
    await settled();
    const select = screen.queryByLabelText('Kassa');
    if (select) await userEvent.setup().selectOptions(select, '1');
  }

  it.each<UserRole>(['SOTUVCHI', 'OMBORCHI'])('%s is not offered the close button', async (role) => {
    fake.shiftOwner = 2;
    signIn(role, { grant: ['cash_shifts.current.read', 'cash_shifts.close'] });
    pages.cash();
    await pickRegister();
    await screen.findByText('Kutilgan naqd (X-hisobot)');
    expect(closeButton()).not.toBeInTheDocument();
  });

  it.each<UserRole>(['ADMIN', 'MENEJER'])('%s may close it', async (role) => {
    fake.shiftOwner = 2;
    signIn(role);
    pages.cash();
    await pickRegister();
    await waitFor(() => expect(closeButton()).toBeInTheDocument());
  });
});

describe('delivery completion', () => {
  const done = () => button('Yetkazildi');

  it('assigned OMBORCHI sees it by default and loses it on revoke', async () => {
    signIn('OMBORCHI');
    useAuth.setState((s) => ({ user: { ...s.user!, id: 7 } }));
    pages.order();
    await waitFor(() => expect(done()).toBeInTheDocument());
  });

  it('is hidden for the assigned OMBORCHI without the code', async () => {
    signIn('OMBORCHI', { revoke: ['orders.delivery.complete'] });
    useAuth.setState((s) => ({ user: { ...s.user!, id: 7 } }));
    pages.order();
    await settled();
    expect(done()).not.toBeInTheDocument();
  });

  it("stays hidden for an OMBORCHI who is not the assigned one", async () => {
    signIn('OMBORCHI');
    pages.order();
    await settled();
    expect(done()).not.toBeInTheDocument();
  });

  it('is shown to an assigned SOTUVCHI who was granted the code', async () => {
    signIn('SOTUVCHI', { grant: ['orders.delivery.complete'] });
    useAuth.setState((s) => ({ user: { ...s.user!, id: 7 } }));
    pages.order();
    await waitFor(() => expect(done()).toBeInTheDocument());
  });

  it("stays hidden for a granted SOTUVCHI on somebody else's delivery (the backend rejects it)", async () => {
    signIn('SOTUVCHI', { grant: ['orders.delivery.complete'] });
    pages.order();
    await settled();
    expect(done()).not.toBeInTheDocument();
  });

  it.each<UserRole>(['ADMIN', 'MENEJER'])('stays hidden for %s by default, as before', async (role) => {
    signIn(role);
    pages.order();
    await settled();
    expect(done()).not.toBeInTheDocument();
  });
});

/** Endpoint -> code, as in the backend `route-permission-map.ts` (GET only). */
const READ_CODES: Array<[RegExp, PermissionCode]> = [
  [/^\/reports\/dashboard$/, 'reports.dashboard'],
  [/^\/reports\/sales-chart$/, 'reports.dashboard'],
  [/^\/reports\/sales$/, 'reports.sales'],
  [/^\/reports\/abc$/, 'reports.abc'],
  [/^\/orders\/delivery-candidates$/, 'orders.delivery_candidates.read'],
  [/^\/orders(\/\d+)?$/, 'orders.read'],
  [/^\/fiscal\/orders\/\d+$/, 'fiscal.status.read'],
  [/^\/config\/receipt$/, 'shop_config.read'],
  [/^\/products(\/.*)?$/, 'products.read'],
  [/^\/categories$/, 'categories.read'],
  [/^\/units$/, 'units.read'],
  [/^\/warehouses$/, 'warehouses.read'],
  [/^\/suppliers\/\d+\/statement$/, 'suppliers.statement.read'],
  [/^\/suppliers(\/\d+)?$/, 'suppliers.read'],
  [/^\/supplies$/, 'supplies.manage'],
  [/^\/customers$/, 'customers.read'],
  [/^\/stock(\/summary)?$/, 'stock.read'],
  [/^\/stock-movements$/, 'stock_movements.read'],
  [/^\/warehouse-transfers$/, 'warehouse_transfers.manage'],
  [/^\/cash-registers$/, 'cash_registers.read'],
  // Open to every store user, like the receipt config.
  [/^\/store\/requisites$/, 'shop_config.read'],
  [/^\/cash-shifts\/current$/, 'cash_shifts.current.read'],
  [/^\/cash-shifts$/, 'cash_shifts.read'],
  [/^\/users$/, 'users.manage'],
];

/** Page -> the least its route requires. `units.read`/`shop_config.read` cannot be revoked. */
const MINIMAL: Array<[keyof typeof pages, PermissionCode[]]> = [
  ['dashboard', ['reports.dashboard']],
  ['orders', ['orders.read']],
  ['newOrder', ['orders.create']],
  ['order', ['orders.read']],
  ['cash', ['cash_shifts.current.read']],
  ['cash', ['cash_shifts.read']],
  ['cash', ['cash_shifts.current.read', 'cash_registers.read']],
  ['registers', ['cash_registers.read', 'cash_shifts.read']],
  ['customers', ['customers.read']],
  ['categories', ['categories.read', 'categories.manage']],
  ['products', ['products.read']],
  ['product', ['products.read']],
  ['stock', ['stock.read']],
  ['movements', ['stock_movements.read']],
  ['movements', ['stock_movements.read', 'stock_movements.create']],
  ['transfers', ['warehouse_transfers.manage']],
  ['suppliers', ['suppliers.read']],
  ['supplier', ['suppliers.read']],
  ['reports', ['reports.sales']],
  ['abc', ['reports.abc']],
  ['users', ['users.manage']],
  ['profile', []],
];

describe.each(MINIMAL)('no forbidden requests: %s with %j', (page, codes) => {
  it('only calls endpoints the user is allowed to call', async () => {
    const allowed: PermissionCode[] = [...codes, 'units.read', 'shop_config.read'];
    signInWith('SOTUVCHI', allowed);
    pages[page]();
    await settled();

    const forbidden = requested().filter((url) => {
      const match = READ_CODES.find(([pattern]) => pattern.test(url));
      if (!match) throw new Error(`unmapped url: ${url}`);
      return !allowed.includes(match[1]);
    });
    expect(forbidden).toEqual([]);
  });
});

describe('forms stay usable and safe under overrides', () => {
  it('movement form without stock.read does not block an outgoing movement', async () => {
    signIn('OMBORCHI', { revoke: ['stock.read'] });
    renderPage(<NewMovementForm type="CHIQIM" onTypeChange={() => {}} />);
    await settled();
    const user = userEvent.setup();
    const [warehouse, product] = screen.getAllByRole('combobox');
    await user.selectOptions(warehouse!, '1');
    await user.selectOptions(product!, '1');
    await user.type(screen.getAllByRole('spinbutton')[0]!, '2');

    expect(screen.queryByText("Omborda yetarli qoldiq yo'q")).not.toBeInTheDocument();
    expect(requested()).not.toContain('/stock');
    await user.click(screen.getByRole('button', { name: 'Chiqimni saqlash' }));
    await waitFor(() => expect(postItemMock).toHaveBeenCalledTimes(1));
  });

  it('editing a customer with masked contacts does not overwrite them', async () => {
    // The backend deletes these keys for OMBORCHI (field-level masking).
    fake.customer = { id: 1, full_name: 'Test Mijoz', type: 'YURIDIK', debt: 0, created_at: '', updated_at: '' };
    signIn('OMBORCHI', { grant: ['customers.update'] });
    pages.customers();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Tahrirlash' }));

    const dialog = within(screen.getByRole('dialog'));
    for (const label of ['Telefon', 'Email', 'INN', 'Manzil']) {
      expect(dialog.queryByText(label)).not.toBeInTheDocument();
    }
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }));

    await waitFor(() => expect(patchItemMock).toHaveBeenCalledTimes(1));
    const body = patchItemMock.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).toMatchObject({ full_name: 'Test Mijoz', type: 'YURIDIK' });
    for (const key of ['phone', 'email', 'inn', 'address']) expect(body).not.toHaveProperty(key);
  });

  it('editing a customer with visible contacts still sends them', async () => {
    signIn('SOTUVCHI');
    pages.customers();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Tahrirlash' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Saqlash' }));

    await waitFor(() => expect(patchItemMock).toHaveBeenCalledTimes(1));
    expect(patchItemMock.mock.calls[0]![1]).toMatchObject({ phone: '+998901112233', address: 'Chilonzor' });
  });

  it('editing a product with a masked purchase price leaves it untouched', async () => {
    const masked: Record<string, unknown> = { ...fake.initial.product };
    delete masked.purchase_price;
    fake.product = masked;
    signIn('SOTUVCHI', { grant: ['products.update'] });
    pages.products();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Tahrirlash' }));

    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.queryByText('Kelish narxi')).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }));

    await waitFor(() => expect(patchItemMock).toHaveBeenCalledTimes(1));
    const body = patchItemMock.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).toMatchObject({ sale_price: 2000, supplier_id: 1 });
    expect(body).not.toHaveProperty('purchase_price');
  });

  it('keeps the current supplier selectable without suppliers.read', async () => {
    signIn('MENEJER', { revoke: ['suppliers.read'] });
    pages.products();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Tahrirlash' }));

    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('option', { name: 'Qizilqum AJ' })).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalledTimes(1));
    expect(patchItemMock.mock.calls[0]![1]).toMatchObject({ supplier_id: 1, purchase_price: 1000 });
  });
});

describe('field-level blocks stay role based', () => {
  it('granting orders.create to OMBORCHI does not reveal financial KPI', async () => {
    signIn('OMBORCHI', { grant: ['orders.create'] });
    pages.dashboard();
    expect(await screen.findByText('Faol mijozlar')).toBeInTheDocument();
    expect(screen.queryByText('Oylik sotuv')).not.toBeInTheDocument();
    expect(screen.queryByText("To'lanmagan")).not.toBeInTheDocument();
  });

  it('granting products.update does not reveal the price block', async () => {
    signIn('SOTUVCHI', { grant: ['products.update'] });
    pages.product();
    expect(await screen.findByRole('button', { name: 'Tahrirlash' })).toBeInTheDocument();
    expect(screen.queryByText('Narxlar')).not.toBeInTheDocument();
  });
});

describe('UsersPage — only an ADMIN actor manages ADMIN accounts', () => {
  const rowOf = async (name: string) => within((await screen.findByText(name)).closest('tr')!);

  it('non-ADMIN with users.manage gets actions on warehouse and sales rows only', async () => {
    signIn('MENEJER', { grant: ['users.manage'] });
    pages.users();
    for (const protectedName of ['Boshliq Admin', 'Boshqa Menejer', 'Platforma Egasi']) {
      const row = await rowOf(protectedName);
      for (const name of ['Tahrirlash', "O'chirish", 'Faollashtirish']) {
        expect(row.queryByRole('button', { name }), `${protectedName}: ${name}`).not.toBeInTheDocument();
      }
    }
    const otherRow = await rowOf('Oddiy Sotuvchi');
    expect(otherRow.getByRole('button', { name: "O'chirish" })).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(otherRow.getByRole('button', { name: 'Tahrirlash' }));
    const dialog = within(screen.getByRole('dialog'));
    const options = within(dialog.getByRole('option', { name: 'Sotuvchi' }).closest('select')!)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toEqual(['Omborchi', 'Sotuvchi']);
  });

  it('non-ADMIN cannot change their own role', async () => {
    signIn('MENEJER', { grant: ['users.manage'] });
    useAuth.setState((s) => ({ user: { ...s.user!, id: 2 } }));
    pages.users();
    const user = userEvent.setup();
    await user.click((await rowOf('Oddiy Sotuvchi')).getByRole('button', { name: 'Tahrirlash' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('option', { name: 'Sotuvchi' }).closest('select')).toBeDisabled();

    await user.click(dialog.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalledTimes(1));
    expect(patchItemMock.mock.calls[0]![1]).toMatchObject({ role: 'SOTUVCHI' });
  });

  it('ADMIN keeps every action and the ADMIN role option', async () => {
    signIn('ADMIN');
    pages.users();
    const adminRow = await rowOf('Boshliq Admin');
    for (const name of ['Tahrirlash', "O'chirish", 'Faollashtirish']) {
      expect(adminRow.getByRole('button', { name })).toBeInTheDocument();
    }
    const user = userEvent.setup();
    await user.click(adminRow.getByRole('button', { name: 'Tahrirlash' }));
    expect(within(screen.getByRole('dialog')).getByRole('option', { name: 'Administrator' })).toBeInTheDocument();
  });
});

describe('fields the backend omits without the permission', () => {
  const omit = (source: Record<string, unknown>, key: string) =>
    Object.fromEntries(Object.entries(source).filter(([name]) => name !== key));
  const noUndefinedText = () => expect(document.body.textContent).not.toContain('undefined');

  it.each<UserRole>(['ADMIN', 'MENEJER', 'OMBORCHI', 'SOTUVCHI'])(
    'default %s still sees the recent orders card',
    async (role) => {
      signIn(role);
      pages.dashboard();
      expect(await screen.findByText('Oxirgi sotuvlar')).toBeInTheDocument();
      expect(await screen.findByText('SOT-2026-000001')).toBeInTheDocument();
    },
  );

  it('dashboard without recent_orders renders and hides the card instead of an empty table', async () => {
    fake.dashboard = omit(fake.initial.dashboard, 'recent_orders');
    signIn('ADMIN');
    pages.dashboard();
    expect(await screen.findByText('Faol mijozlar')).toBeInTheDocument();
    await settled();
    expect(text('Oxirgi sotuvlar')).not.toBeInTheDocument();
    expect(text('Raqam')).not.toBeInTheDocument();
    expect(text('Kritik qoldiqlar')).toBeInTheDocument();
  });

  it('dashboard recent order without the customer phone shows the name', async () => {
    signIn('ADMIN', { revoke: ['customers.read'] });
    pages.dashboard();
    expect(await screen.findByText('Test Mijoz')).toBeInTheDocument();
    noUndefinedText();
  });

  it.each<UserRole>(['ADMIN', 'MENEJER'])('default %s still sees top customers and their CSV', async (role) => {
    signIn(role);
    pages.reports();
    expect(await screen.findByText('Eng faol mijozlar')).toBeInTheDocument();
    expect(screen.getByText('Test Mijoz')).toBeInTheDocument();
    expect(button('Mijozlar CSV')).toBeEnabled();
  });

  it('reports without top_customers hide the block and its CSV export', async () => {
    fake.sales = omit(fake.initial.sales, 'top_customers');
    signIn('ADMIN');
    pages.reports();
    expect(await screen.findByText("Eng ko'p sotilgan mahsulotlar")).toBeInTheDocument();
    expect(text('Eng faol mijozlar')).not.toBeInTheDocument();
    expect(button('Mijozlar CSV')).not.toBeInTheDocument();
    expect(button('Mahsulotlar CSV')).toBeEnabled();
  });

  it('orders list renders an order whose customer has no contact fields', async () => {
    signIn('ADMIN', { revoke: ['customers.read'] });
    pages.orders();
    expect(await screen.findByText('SOT-2026-000001')).toBeInTheDocument();
    expect(screen.getAllByText('Test Mijoz').length).toBeGreaterThan(0);
    noUndefinedText();
  });

  it('order detail without customer contact fields renders and shows no contact rows', async () => {
    signIn('ADMIN', { revoke: ['customers.read'] });
    pages.order();
    expect(await screen.findByText('Yetkazish')).toBeInTheDocument();
    await settled();
    expect(text('Mijoz telefoni')).not.toBeInTheDocument();
    expect(text('Yetkazish manzili')).not.toBeInTheDocument();
    noUndefinedText();
  });

  it('order detail still shows the customer contact when it is present', async () => {
    fake.order = {
      ...fake.initial.order,
      customer: { id: 1, full_name: 'Test Mijoz', type: 'JISMONIY', phone: '+998901112233', address: 'Chilonzor' },
    };
    signIn('ADMIN');
    pages.order();
    expect(await screen.findByText('+998901112233')).toBeInTheDocument();
    expect(screen.getByText('Chilonzor')).toBeInTheDocument();
  });
});

describe('money fields omitted for OMBORCHI (ADR-12)', () => {
  const omitKeys = (source: Record<string, unknown>, keys: string[]) =>
    Object.fromEntries(Object.entries(source).filter(([name]) => !keys.includes(name)));
  const ORDER_MONEY = ['payment_status', 'subtotal', 'discount', 'total_amount', 'paid_amount', 'due_date', 'vat_total', 'payments'];

  it('dashboard hides the active customers card and recent-order money when omitted', async () => {
    const order = omitKeys(fake.initial.order, ORDER_MONEY);
    fake.dashboard = {
      ...omitKeys(fake.initial.dashboard, ['active_customers', 'active_customers_delta']),
      recent_orders: [order],
    };
    signIn('OMBORCHI');
    pages.dashboard();
    expect(await screen.findByText('SOT-2026-000001')).toBeInTheDocument();
    expect(text('Faol mijozlar')).not.toBeInTheDocument();
    expect(text('Summa')).not.toBeInTheDocument();
    expect(text('Kritik qoldiq (omborlarda)')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('undefined');
  });

  it('dashboard keeps the active customers card and the sum column when present', async () => {
    signIn('ADMIN');
    pages.dashboard();
    expect(await screen.findByText('Faol mijozlar')).toBeInTheDocument();
    expect(await screen.findByText('Summa')).toBeInTheDocument();
  });

  it('orders list hides the money columns and the payment filter when omitted', async () => {
    fake.order = omitKeys(fake.initial.order, ORDER_MONEY);
    signIn('OMBORCHI');
    pages.orders();
    expect(await screen.findByText('SOT-2026-000001')).toBeInTheDocument();
    for (const header of ['Jami summa', "To'landi", "To'lov"]) {
      expect(text(header), header).not.toBeInTheDocument();
    }
    expect(screen.queryByText("Barcha to'lovlar")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('undefined');
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('orders list shows the money columns when present', async () => {
    signIn('ADMIN');
    pages.orders();
    expect(await screen.findByText('SOT-2026-000001')).toBeInTheDocument();
    for (const header of ['Jami summa', "To'landi", "To'lov"]) {
      expect(text(header), header).toBeInTheDocument();
    }
  });

  it('order detail hides the money sections when omitted', async () => {
    fake.order = {
      ...omitKeys(fake.initial.order, ORDER_MONEY),
      items: [{ id: 1, order_id: 1, product_id: 1, quantity: 2, product: { id: 1, name: 'Sement M400', sku: 'SM-001' } }],
    };
    signIn('OMBORCHI');
    pages.order();
    expect(await screen.findByText('Sotuv tarkibi')).toBeInTheDocument();
    await settled();
    for (const label of ["To'lovlar tarixi", "To'lov", "To'lov holati", 'Jami', 'Oraliq summa', 'Narx']) {
      expect(text(label), label).not.toBeInTheDocument();
    }
    expect(text("To'lov qo'shish")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('order detail keeps the money sections when present', async () => {
    signIn('ADMIN');
    pages.order();
    expect(await screen.findByText("To'lovlar tarixi")).toBeInTheDocument();
    expect(text('Jami')).toBeInTheDocument();
    expect(text("To'lov holati")).toBeInTheDocument();
  });

  it('products list hides the sale price column when omitted', async () => {
    fake.product = omitKeys(fake.initial.product, ['sale_price', 'prices']);
    signIn('OMBORCHI');
    pages.products();
    expect(await screen.findByText('Sement M400')).toBeInTheDocument();
    expect(text('Sotuv narxi')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('products list shows the sale price column when present', async () => {
    signIn('ADMIN');
    pages.products();
    expect(await screen.findByText('Sement M400')).toBeInTheDocument();
    expect(text('Sotuv narxi')).toBeInTheDocument();
  });

  it('MXIK warning icon needs products.update', async () => {
    signIn('OMBORCHI');
    pages.products();
    expect(await screen.findByText('Sement M400')).toBeInTheDocument();
    expect(screen.queryByLabelText('MXIK kodi kiritilmagan')).not.toBeInTheDocument();
  });

  it('MXIK warning icon is shown with products.update', async () => {
    signIn('MENEJER');
    pages.products();
    expect(await screen.findByLabelText('MXIK kodi kiritilmagan')).toBeInTheDocument();
  });

  it('product detail hides the sale price and revenue when omitted', async () => {
    fake.product = omitKeys(fake.initial.product, ['sale_price', 'prices', 'purchase_price']);
    signIn('OMBORCHI');
    pages.product();
    expect(await screen.findByText('Statistika (30 kun)')).toBeInTheDocument();
    expect(text('Tushum')).not.toBeInTheDocument();
    expect(text('Sotuv narxi')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('stock page hides the values when omitted and shows them when present', async () => {
    fake.stockMasked = true;
    signIn('OMBORCHI');
    const view = pages.stock();
    expect(await screen.findByText('Markaziy ombor', { selector: 'span' })).toBeInTheDocument();
    await settled();
    expect(text('Qiymat')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('umumiy qiymat');
    view.unmount();

    fake.stockMasked = false;
    signIn('ADMIN');
    pages.stock();
    expect((await screen.findAllByText('Qiymat')).length).toBeGreaterThan(0);
    await waitFor(() => expect(document.body.textContent).toContain('umumiy qiymat'));
  });

  it('customers nav and search follow customers.read', () => {
    expect(rolePermissions('OMBORCHI')).not.toContain('customers.read');
    expect(rolePermissions('SOTUVCHI')).toContain('customers.read');
  });
});
