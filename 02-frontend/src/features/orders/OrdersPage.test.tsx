/**
 * SEC-05 (UX-FIX 2026-11-14, soha mutaxassisi auditi) — `OrdersPage.tsx`
 * dagi moliyaviy KPI kartalari ("Jami sotuv"/"To'langan"/"To'lanmagan"/
 * "O'rtacha chek") ilgari HECH QANDAY rol tekshiruvisiz render qilinardi —
 * OMBORCHI ADMIN bilan BIR XIL raqamlarni (butun do'kon aylanmasini)
 * ko'rardi. `DashboardPage.tsx` dagi naqshga mos ravishda endi faqat
 * ADMIN/MENEJER (`isManager`) uchun ko'rinadi; buning ustiga kerak bo'lmagan
 * rol uchun kartalarni hisoblash maqsadida yuborilgan qo'shimcha
 * `GET /orders?limit=200` "summary" so'rovi ham umuman yuborilmaydi.
 */
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListParams } from '@/shared/lib/api';
import type { UserRole } from '@/shared/types/domain';

const { getListMock } = vi.hoisted(() => ({
  getListMock: vi.fn(async (url: string, params?: ListParams) => {
    if (url === '/warehouses') {
      return { data: [], meta: { page: 1, limit: 200, total: 0, totalPages: 1 } };
    }
    if (url === '/orders') {
      // SUMMARY_SIZE = 200 bo'lsa — "summary" so'rovi (moliyaviy kartalar
      // uchun), aks holda sahifalangan asosiy jadval so'rovi.
      if (params?.limit === 200) {
        return {
          data: [
            {
              id: 1, order_number: 'SOT-2026-000001', customer_id: 1, warehouse_id: 1, user_id: 1,
              status: 'YANGI', payment_status: 'QISMAN', subtotal: 1_000_000, discount: 0,
              total_amount: 1_000_000, paid_amount: 400_000, note: null, created_at: '', updated_at: '',
            },
          ],
          meta: { page: 1, limit: 200, total: 1, totalPages: 1 },
        };
      }
      return {
        data: [
          {
            id: 1, order_number: 'SOT-2026-000001', customer_id: 1, warehouse_id: 1, user_id: 1,
            status: 'YANGI', payment_status: 'QISMAN', subtotal: 1_000_000, discount: 0,
            total_amount: 1_000_000, paid_amount: 400_000, note: null, created_at: '', updated_at: '',
            customer: { id: 1, full_name: 'Test mijoz', type: 'JISMONIY' },
          },
        ],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      };
    }
    throw new Error(`kutilmagan getList: ${url}`);
  }),
}));

vi.mock('@/shared/lib/api', () => ({
  getList: getListMock,
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import OrdersPage from './OrdersPage';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';

function setRole(role: UserRole) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, permissions: rolePermissions(role), phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

function renderPage(role: UserRole) {
  setRole(role);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <OrdersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockClear();
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe.each<UserRole>(['ADMIN', 'MENEJER'])('OrdersPage — %s', (role) => {
  it("moliyaviy KPI kartalari ko'rinadi", async () => {
    renderPage(role);

    await screen.findByText('SOT-2026-000001');
    // "Jami sotuv"/"O'rtacha chek" faqat KPI kartalarida uchraydi (filtr
    // `Select`laridagi "To'langan"/"To'lanmagan" bilan bir xil matn
    // qaytmasligi uchun shu ikkisi tanlandi — unikal).
    expect(screen.getByText('Jami sotuv')).toBeInTheDocument();
    expect(screen.getByText("O'rtacha chek")).toBeInTheDocument();

    // "summary" so'rovi (limit=200) kerak — kartalar shundan hisoblanadi.
    await waitFor(() => {
      expect(getListMock).toHaveBeenCalledWith('/orders', expect.objectContaining({ limit: 200 }));
    });
  });
});

for (const role of ['OMBORCHI', 'SOTUVCHI'] as const) {
  describe(`OrdersPage — ${role}`, () => {
    it("moliyaviy KPI kartalari YO'Q va qo'shimcha summary so'rovi yuborilmaydi", async () => {
      renderPage(role);

      await screen.findByText('SOT-2026-000001');
      expect(screen.queryByText('Jami sotuv')).not.toBeInTheDocument();
      expect(screen.queryByText("O'rtacha chek")).not.toBeInTheDocument();

      // Asosiy jadval so'rovi (limit=10) ketadi, lekin summary (limit=200)
      // so'rovi UMUMAN yuborilmaydi.
      const summaryCalls = getListMock.mock.calls.filter(
        ([url, params]) => url === '/orders' && (params as ListParams | undefined)?.limit === 200,
      );
      expect(summaryCalls).toHaveLength(0);
    });
  });
}
