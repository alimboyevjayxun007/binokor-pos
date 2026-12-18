/**
 * PRM — routes, sidebar, global search and the low-stock bell follow the
 * effective permissions. The first block pins the pre-change role matrix: a user
 * without overrides must see exactly the same menu and pages as before.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions } from '@/mocks/permissions';
import type { UserRole } from '@/shared/types/domain';
import type { PermissionCode } from '@/shared/types/permissions';

const { stub, getListMock } = vi.hoisted(() => ({
  stub: (name: string) => ({ default: () => `PAGE:${name}` }),
  getListMock: vi.fn(async (_url: string, _params?: Record<string, unknown>) => ({
    data: [], meta: { page: 1, limit: 5, total: 0, totalPages: 1 },
  })),
}));

vi.mock('@/features/dashboard/DashboardPage', () => stub('dashboard'));
vi.mock('@/features/products/ProductsPage', () => stub('products'));
vi.mock('@/features/products/ProductDetailPage', () => stub('product'));
vi.mock('@/features/warehouse/StockPage', () => stub('stock'));
vi.mock('@/features/warehouse/MovementsPage', () => stub('movements'));
vi.mock('@/features/warehouse/WarehouseTransfersPage', () => stub('transfers'));
vi.mock('@/features/orders/OrdersPage', () => stub('orders'));
vi.mock('@/features/orders/NewOrderPage', () => stub('new-order'));
vi.mock('@/features/orders/OrderDetailPage', () => stub('order'));
vi.mock('@/features/cash-shifts/CashShiftPage', () => stub('cash'));
vi.mock('@/features/cash-registers/CashRegistersPage', () => stub('cash-registers'));
vi.mock('@/features/customers/CustomersPage', () => stub('customers'));
vi.mock('@/features/categories/CategoriesPage', () => stub('categories'));
vi.mock('@/features/suppliers/SuppliersPage', () => stub('suppliers'));
vi.mock('@/features/suppliers/SupplierDetailPage', () => stub('supplier'));
vi.mock('@/features/reports/ReportsPage', () => stub('reports'));
vi.mock('@/features/reports/AbcReportPage', () => stub('abc'));
vi.mock('@/features/users/UsersPage', () => stub('users'));
vi.mock('@/features/audit-logs/AuditLogsPage', () => stub('audit'));
vi.mock('@/features/profile/ProfilePage', () => stub('profile'));
vi.mock('@/features/superadmin/SuperadminStoresPage', () => stub('sa-stores'));
vi.mock('@/features/subscription/SubscriptionPage', () => stub('subscription'));
vi.mock('@/features/superadmin/SuperadminTariffsPage', () => stub('sa-tariffs'));
vi.mock('@/features/superadmin/SuperadminSubscriptionsPage', () => stub('sa-subscriptions'));
vi.mock('@/features/superadmin/SuperadminPaymentsPage', () => stub('sa-payments'));

vi.mock('@/shared/lib/api', () => ({
  getList: getListMock,
  getItem: vi.fn(),
  postItem: vi.fn(),
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
  tokenStore: { get: () => null, set: vi.fn(), clear: vi.fn() },
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import { router } from './router';
import { useAuth } from '@/features/auth/auth.store';

const NO_ACCESS = "Ruxsat yo'q";
const STORE_ROLES = ['ADMIN', 'MENEJER', 'OMBORCHI', 'SOTUVCHI'] as const;
const EVERY: readonly UserRole[] = STORE_ROLES;
const MANAGERS: readonly UserRole[] = ['ADMIN', 'MENEJER'];
const SELLERS: readonly UserRole[] = ['ADMIN', 'MENEJER', 'SOTUVCHI'];
const STOCKERS: readonly UserRole[] = ['ADMIN', 'MENEJER', 'OMBORCHI'];
const ADMIN_ONLY: readonly UserRole[] = ['ADMIN'];

interface RouteCase {
  path: string;
  page: string;
  roles: readonly UserRole[];
  /** Revoking any one of these codes closes the route. */
  codes: PermissionCode[];
  nav?: string;
}

const ROUTES: RouteCase[] = [
  { path: '/', page: 'dashboard', roles: EVERY, codes: ['reports.dashboard'], nav: 'Boshqaruv paneli' },
  { path: '/products', page: 'products', roles: EVERY, codes: ['products.read'], nav: 'Mahsulotlar' },
  { path: '/products/1', page: 'product', roles: EVERY, codes: ['products.read'] },
  { path: '/warehouse', page: 'stock', roles: EVERY, codes: ['stock.read'], nav: 'Ombor qoldiqlari' },
  { path: '/warehouse/movements', page: 'movements', roles: EVERY, codes: ['stock_movements.read'], nav: 'Kirim / Chiqim' },
  { path: '/warehouse/transfers', page: 'transfers', roles: STOCKERS, codes: ['warehouse_transfers.manage'], nav: "Filiallararo ko'chirish" },
  { path: '/orders', page: 'orders', roles: EVERY, codes: ['orders.read'], nav: 'Sotuvlar' },
  { path: '/orders/new', page: 'new-order', roles: SELLERS, codes: ['orders.create'] },
  { path: '/orders/1', page: 'order', roles: EVERY, codes: ['orders.read'] },
  { path: '/customers', page: 'customers', roles: SELLERS, codes: ['customers.read'], nav: 'Mijozlar' },
  { path: '/categories', page: 'categories', roles: MANAGERS, codes: ['categories.manage', 'categories.read'], nav: 'Kategoriyalar' },
  { path: '/suppliers', page: 'suppliers', roles: MANAGERS, codes: ['suppliers.read'], nav: 'Yetkazib beruvchilar' },
  { path: '/suppliers/1', page: 'supplier', roles: MANAGERS, codes: ['suppliers.read'] },
  { path: '/reports', page: 'reports', roles: MANAGERS, codes: ['reports.sales'], nav: 'Hisobotlar' },
  { path: '/reports/abc', page: 'abc', roles: MANAGERS, codes: ['reports.abc'], nav: 'ABC tahlil' },
  { path: '/users', page: 'users', roles: ADMIN_ONLY, codes: ['users.manage'], nav: 'Foydalanuvchilar' },
  // ADR-13: SOTUVCHI holds cash_registers.read for the shift form, but the page is managers only.
  { path: '/cash-registers', page: 'cash-registers', roles: MANAGERS, codes: ['cash_registers.read', 'cash_shifts.read'], nav: 'Kassa apparatlari' },
  // ADR-15/16: ADMIN pays, MENEJER only reads.
  { path: '/subscription', page: 'subscription', roles: MANAGERS, codes: ['subscription.read'], nav: 'Obuna' },
  { path: '/audit-logs', page: 'audit', roles: ADMIN_ONLY, codes: ['audit_logs.read'], nav: 'Audit jurnali' },
];

function signIn(role: UserRole, permissions: string[] = rolePermissions(role)) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, permissions, phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const memory = createMemoryRouter(router.routes, { initialEntries: [path] });
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={memory} />
    </QueryClientProvider>,
  );
}

const sidebar = () => within(screen.getByRole('navigation', { name: 'Asosiy navigatsiya' }));

async function expectOpen(page: string) {
  expect(await screen.findByText(`PAGE:${page}`)).toBeInTheDocument();
  expect(screen.queryByText(NO_ACCESS)).not.toBeInTheDocument();
}

async function expectClosed(page: string) {
  expect(await screen.findByText(NO_ACCESS)).toBeInTheDocument();
  expect(screen.queryByText(`PAGE:${page}`)).not.toBeInTheDocument();
}

beforeEach(() => {
  getListMock.mockClear();
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe.each(STORE_ROLES)('default permissions keep the old role matrix — %s', (role) => {
  it.each(ROUTES)('route $path', async ({ path, page, roles }) => {
    signIn(role);
    renderAt(path);
    if (roles.includes(role)) await expectOpen(page);
    else await expectClosed(page);
  });

  it('sidebar shows the same links', async () => {
    signIn(role);
    renderAt('/profile');
    await expectOpen('profile');
    for (const { nav, roles } of ROUTES) {
      if (!nav) continue;
      expect(sidebar().queryByText(nav) !== null, nav).toBe(roles.includes(role));
    }
    expect(sidebar().queryByText('Kassa smenasi') !== null).toBe(SELLERS.includes(role));
    expect(sidebar().getByText('Profil va sozlamalar')).toBeInTheDocument();
  });
});

describe.each(ROUTES)('overrides — $path', ({ path, page, codes, nav }) => {
  it.each(codes)('revoking %s from ADMIN closes the route and hides the link', async (code) => {
    signIn('ADMIN', rolePermissions('ADMIN').filter((c) => c !== code));
    renderAt(path);
    // `/` is where login lands, so it redirects instead of showing "no access".
    if (path === '/') await expectOpen('orders');
    else await expectClosed(page);
    if (nav) expect(sidebar().queryByText(nav)).not.toBeInTheDocument();
  });

  it('granting the codes opens the route and shows the link', async () => {
    signIn('SOTUVCHI', codes);
    renderAt(path);
    await expectOpen(page);
    if (nav) expect(sidebar().getByText(nav)).toBeInTheDocument();
  });
});

describe('cash shift route', () => {
  it.each<PermissionCode>(['cash_shifts.current.read', 'cash_shifts.read'])('opens with %s alone', async (code) => {
    signIn('OMBORCHI', [code]);
    renderAt('/cash-shifts');
    await expectOpen('cash');
    expect(sidebar().getByText('Kassa smenasi')).toBeInTheDocument();
  });

  it('closes when both read codes are revoked', async () => {
    signIn('ADMIN', rolePermissions('ADMIN').filter((c) => !['cash_shifts.current.read', 'cash_shifts.read'].includes(c)));
    renderAt('/cash-shifts');
    await expectClosed('cash');
    expect(sidebar().queryByText('Kassa smenasi')).not.toBeInTheDocument();
  });
});

describe('landing on /', () => {
  it('SUPERADMIN goes to the superadmin panel', async () => {
    signIn('SUPERADMIN');
    renderAt('/');
    await expectOpen('sa-stores');
  });

  it('goes to the first section the user can open', async () => {
    signIn('OMBORCHI', ['stock.read']);
    renderAt('/');
    await expectOpen('stock');
  });

  it('falls back to the profile when no section is open', async () => {
    signIn('SOTUVCHI', []);
    renderAt('/');
    await expectOpen('profile');
  });
});

describe('role-based areas', () => {
  it('SUPERADMIN still reaches the superadmin panel', async () => {
    signIn('SUPERADMIN');
    renderAt('/superadmin/stores');
    await expectOpen('sa-stores');
  });

  it('SUPERADMIN gets no store-level audit page, as before', async () => {
    signIn('SUPERADMIN');
    renderAt('/audit-logs');
    await expectClosed('audit');
    expect(sidebar().queryByText('Audit jurnali')).not.toBeInTheDocument();
  });

  it('superadmin panel stays closed to a store ADMIN even with platform codes', async () => {
    signIn('ADMIN', [...rolePermissions('ADMIN'), 'platform.stores.manage']);
    renderAt('/superadmin/stores');
    await expectClosed('sa-stores');
  });
});

describe('superadmin billing screens (ADR-15/16)', () => {
  const saNav = () => within(screen.getByRole('navigation', { name: 'Superadmin navigatsiyasi' }));
  const SCREENS = [
    { path: '/superadmin/tariffs', page: 'sa-tariffs', code: 'platform.tariffs.manage', nav: 'Tariflar' },
    { path: '/superadmin/subscriptions', page: 'sa-subscriptions', code: 'platform.subscriptions.manage', nav: 'Obunalar' },
    { path: '/superadmin/payments', page: 'sa-payments', code: 'platform.subscriptions.manage', nav: "To'lovlar" },
  ] as const;

  it.each(SCREENS)('SUPERADMIN opens $path and sees "$nav"', async ({ path, page, nav }) => {
    signIn('SUPERADMIN');
    renderAt(path);
    await expectOpen(page);
    expect(saNav().getByText(nav)).toBeInTheDocument();
  });

  it.each(SCREENS)('revoking $code closes $path and hides "$nav"', async ({ path, page, code, nav }) => {
    signIn('SUPERADMIN', rolePermissions('SUPERADMIN').filter((c) => c !== code));
    renderAt(path);
    await expectClosed(page);
    expect(saNav().queryByText(nav)).not.toBeInTheDocument();
  });

  it.each(SCREENS)('a store ADMIN cannot open $path', async ({ path, page }) => {
    signIn('ADMIN');
    renderAt(path);
    await expectClosed(page);
  });

  it('only the ADMIN may pay: subscription.pay is not in the MENEJER defaults', () => {
    expect(rolePermissions('ADMIN')).toEqual(expect.arrayContaining(['subscription.read', 'subscription.pay']));
    expect(rolePermissions('MENEJER')).toContain('subscription.read');
    expect(rolePermissions('MENEJER')).not.toContain('subscription.pay');
    expect(rolePermissions('SOTUVCHI')).not.toContain('subscription.read');
    expect(rolePermissions('SUPERADMIN')).toEqual(expect.arrayContaining(['platform.tariffs.manage', 'platform.subscriptions.manage']));
    expect(rolePermissions('ADMIN')).not.toContain('platform.tariffs.manage');
  });
});

describe('top bar requests follow permissions', () => {
  const urls = () => getListMock.mock.calls.map((c) => c[0]);

  async function search() {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Qidirish'), 'sement');
  }

  it('without products.read there is no low-stock bell and no request', async () => {
    signIn('ADMIN', rolePermissions('ADMIN').filter((c) => c !== 'products.read'));
    renderAt('/profile');
    await expectOpen('profile');
    expect(screen.queryByLabelText('Bildirishnomalar')).not.toBeInTheDocument();
    expect(urls()).not.toContain('/products/low-stock');
  });

  it('with products.read the bell is shown and loaded', async () => {
    signIn('SOTUVCHI', ['products.read']);
    renderAt('/profile');
    await expectOpen('profile');
    expect(screen.getByLabelText('Bildirishnomalar')).toBeInTheDocument();
    await waitFor(() => expect(urls()).toContain('/products/low-stock'));
  });

  it('global search only queries permitted resources', async () => {
    signIn('SOTUVCHI', ['orders.read']);
    renderAt('/profile');
    await expectOpen('profile');
    await search();
    await waitFor(() => expect(urls()).toContain('/orders'));
    expect(urls()).not.toContain('/customers');
    expect(urls()).not.toContain('/products');
  });

  it('global search queries all three by default', async () => {
    signIn('SOTUVCHI');
    renderAt('/profile');
    await expectOpen('profile');
    await search();
    await waitFor(() => expect(urls()).toEqual(expect.arrayContaining(['/products', '/customers', '/orders'])));
  });

  it('with none of the three codes the search box is hidden', async () => {
    signIn('SOTUVCHI', []);
    renderAt('/profile');
    await expectOpen('profile');
    expect(screen.queryByLabelText('Qidirish')).not.toBeInTheDocument();
    expect(getListMock).not.toHaveBeenCalled();
  });
});
