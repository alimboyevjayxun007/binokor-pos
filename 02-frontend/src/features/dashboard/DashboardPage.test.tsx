/**
 * SEC-05 (ACCEPTANCE.md, B-bo'lim) — `/` (boshqaruv paneli) moliyaviy
 * KPI'lar (aylanma/oylik sotuv, to'lanmagan qarz) ADMIN/MENEJER uchun
 * to'liq, SOTUVCHI uchun faqat "Oylik sotuv" (minimallashtirilgan),
 * OMBORCHI uchun umuman yo'q. "Yangi sotuv" havolasi OMBORCHI uchun yo'q.
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@/shared/types/domain';

// `useAuth` (haqiqiy do'kon) `@/shared/lib/api`ni import qiladi — shu
// sababli bu mockni `vi.hoisted` orqali yaratamiz.
const { getItemMock } = vi.hoisted(() => ({
  getItemMock: vi.fn(async (url: string): Promise<unknown> => {
    if (url === '/reports/dashboard') {
      return {
        monthly_sales: 12_000_000, monthly_sales_delta: 5, active_customers: 42, active_customers_delta: 2,
        low_stock_count: 3, low_stock_delta: -1, unpaid_amount: 4_500_000, unpaid_delta: 1,
        sales_chart: [], category_share: [], recent_orders: [], low_stock_items: [],
      };
    }
    throw new Error(`kutilmagan getItem: ${url}`);
  }),
}));

vi.mock('@/shared/lib/api', () => ({
  getItem: getItemMock,
  getList: vi.fn(async () => ({ data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } })),
  postItem: vi.fn(),
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import DashboardPage from './DashboardPage';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';

function setRole(role: UserRole) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, permissions: rolePermissions(role), phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getItemMock.mockClear();
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe.each<UserRole>(['ADMIN', 'MENEJER'])('DashboardPage — %s', (role) => {
  it('moliyaviy KPI to\'liq va "Yangi sotuv" ko\'rinadi', async () => {
    setRole(role);
    renderPage();

    expect(await screen.findByText('Oylik sotuv')).toBeInTheDocument();
    expect(screen.getByText("To'lanmagan")).toBeInTheDocument();
    expect(screen.getByText('Yangi sotuv')).toBeInTheDocument();
  });
});

describe('DashboardPage — SOTUVCHI', () => {
  it('faqat "Oylik sotuv" (minimallashtirilgan), "To\'lanmagan" yo\'q, "Yangi sotuv" ko\'rinadi', async () => {
    setRole('SOTUVCHI');
    renderPage();

    expect(await screen.findByText('Oylik sotuv')).toBeInTheDocument();
    expect(screen.queryByText("To'lanmagan")).not.toBeInTheDocument();
    expect(screen.getByText('Yangi sotuv')).toBeInTheDocument();
  });
});

describe('DashboardPage — OMBORCHI', () => {
  it('moliyaviy KPI (Oylik sotuv, To\'lanmagan) va "Yangi sotuv" YO\'Q', async () => {
    setRole('OMBORCHI');
    renderPage();

    expect(await screen.findByText('Faol mijozlar')).toBeInTheDocument();
    expect(screen.queryByText('Oylik sotuv')).not.toBeInTheDocument();
    expect(screen.queryByText("To'lanmagan")).not.toBeInTheDocument();
    expect(screen.queryByText('Yangi sotuv')).not.toBeInTheDocument();
  });

  it('aylanma grafiklari (Sotuv dinamikasi, Kategoriyalar ulushi) chizilmaydi', async () => {
    setRole('OMBORCHI');
    getItemMock.mockImplementationOnce(async () => ({
      active_customers: 42, active_customers_delta: 2, low_stock_count: 3, low_stock_delta: -1,
      recent_orders: [], low_stock_items: [],
    }));
    renderPage();

    expect(await screen.findByText('Faol mijozlar')).toBeInTheDocument();
    expect(screen.queryByText('Sotuv dinamikasi')).not.toBeInTheDocument();
    expect(screen.queryByText('Kategoriyalar ulushi')).not.toBeInTheDocument();
  });
});

describe('DashboardPage — grafiklar', () => {
  it('ADMIN uchun Sotuv dinamikasi va Kategoriyalar ulushi chiziladi', async () => {
    setRole('ADMIN');
    renderPage();

    expect(await screen.findByText('Sotuv dinamikasi')).toBeInTheDocument();
    expect(screen.getByText('Kategoriyalar ulushi')).toBeInTheDocument();
  });
});
