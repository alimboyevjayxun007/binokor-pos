/**
 * SEC-05 (ACCEPTANCE.md, B-bo'lim) — `/` (boshqaruv paneli) moliyaviy
 * KPI'lar (aylanma/oylik sotuv, to'lanmagan qarz) ADMIN/MENEJER uchun
 * to'liq, SOTUVCHI uchun faqat "Oylik sotuv" (minimallashtirilgan),
 * OMBORCHI uchun umuman yo'q. "Yangi sotuv" havolasi OMBORCHI uchun yo'q.
 */
import { cloneElement, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@/shared/types/domain';

// `useAuth` (haqiqiy do'kon) `@/shared/lib/api`ni import qiladi — shu
// sababli bu mockni `vi.hoisted` orqali yaratamiz.
const { getItemMock } = vi.hoisted(() => ({
  getItemMock: vi.fn(async (url: string, params?: Record<string, unknown>): Promise<unknown> => {
    if (url === '/reports/sales-chart') {
      const range = params?.range;
      if (range === 'quarter') {
        const points = Array.from({ length: 13 }, (_, i) => {
          const day = new Date(Date.UTC(2026, 8, 14 + i * 7));
          return { period: day.toISOString().slice(0, 10), amount: 1_000_000 * (i + 1) };
        });
        return { range, points };
      }
      if (range === 'year') {
        const points = Array.from({ length: 12 }, (_, i) => ({
          period: `${i === 0 ? 2025 : 2026}-${String(i === 0 ? 12 : i).padStart(2, '0')}`, amount: 5_000_000,
        }));
        return { range, points };
      }
      const points = Array.from({ length: 30 }, (_, i) => {
        const day = new Date(Date.UTC(2026, 10, 11 + i));
        return { period: day.toISOString().slice(0, 10), amount: 100_000 * (i + 1) };
      });
      return { range: 'month', points };
    }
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

// jsdom has no layout: give the chart a fixed size so recharts draws it.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) => (
      <div style={{ width: 1600, height: 280 }}>
        {isValidElement(children)
          ? cloneElement(children as ReactElement<{ width: number; height: number }>, { width: 1600, height: 280 })
          : children}
      </div>
    ),
  };
});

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

describe('DashboardPage — Sotuv dinamikasi oraliqlari', () => {
  const chartCalls = () => getItemMock.mock.calls.filter(([url]) => url === '/reports/sales-chart');
  const dotCount = (container: HTMLElement) => container.querySelectorAll('.recharts-area-dots .recharts-dot').length;

  it("standart 'Oy' tanlangan: range=month so'raladi va 30 ta kunlik nuqta chiziladi", async () => {
    setRole('ADMIN');
    renderPage();

    expect(await screen.findByRole('tab', { name: 'Oy' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(dotCount(document.body)).toBe(30));
    expect(chartCalls().map(([, params]) => params)).toEqual([{ range: 'month' }]);
    expect(screen.getByText('11.11')).toBeInTheDocument();
  });

  it("'Chorak' range=quarter so'raydi va 13 ta haftalik nuqta chizadi", async () => {
    setRole('ADMIN');
    renderPage();
    await waitFor(() => expect(dotCount(document.body)).toBe(30));

    fireEvent.click(screen.getByRole('tab', { name: 'Chorak' }));

    await waitFor(() => expect(dotCount(document.body)).toBe(13));
    expect(chartCalls().at(-1)?.[1]).toEqual({ range: 'quarter' });
    expect(screen.getByText('14 sen')).toBeInTheDocument();
  });

  it("'Yil' range=year so'raydi va 12 ta oylik nuqtani oy nomi bilan chizadi", async () => {
    setRole('MENEJER');
    renderPage();
    await waitFor(() => expect(dotCount(document.body)).toBe(30));

    fireEvent.click(screen.getByRole('tab', { name: 'Yil' }));

    await waitFor(() => expect(dotCount(document.body)).toBe(12));
    expect(chartCalls().at(-1)?.[1]).toEqual({ range: 'year' });
    expect(screen.getByText('Dekabr')).toBeInTheDocument();
  });

  it("OMBORCHI uchun sales-chart so'rovi umuman yuborilmaydi", async () => {
    setRole('OMBORCHI');
    getItemMock.mockImplementationOnce(async () => ({
      active_customers: 42, active_customers_delta: 2, low_stock_count: 3, low_stock_delta: -1,
      recent_orders: [], low_stock_items: [],
    }));
    renderPage();

    expect(await screen.findByText('Faol mijozlar')).toBeInTheDocument();
    expect(chartCalls()).toHaveLength(0);
  });
});
