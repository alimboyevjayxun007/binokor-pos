/**
 * RET-04 (ACCEPTANCE.md, D-bo'lim) — `CustomersPage` dagi "To'lov qabul
 * qilish" (FIFO) modali uchun frontend testi.
 *
 * NACHALNIK KO'RIGI — D1 ishchi agenti bu testni yozmagan edi (backend
 * `customers.e2e-spec.ts`da RET-04 FIFO stsenariysi bor, lekin frontend
 * tarafda yo'q edi). Shu bilan birga, tugmaning o'zi `OrderDetailPage.tsx`
 * dagi "To'lov qo'shish" (SEC-05 — `canSell`) bilan BIR XIL rol matritsasiga
 * ega bo'lishi kerak edi (backend `@Roles(ADMIN,MENEJER,SOTUVCHI)`), lekin
 * ilgari rolga qaramasdan har doim ko'rsatilardi — shu nuqson ham shu
 * ko'rikda tuzatildi (`CustomersPage.tsx`ga `canSell` tekshiruvi qo'shildi).
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Customer, UserRole } from '@/shared/types/domain';
import type { ListResponse } from '@/shared/lib/api';

const DEBTOR: Customer = {
  id: 1,
  full_name: 'Qarzdor Aziz',
  type: 'JISMONIY',
  phone: '+998901234567',
  email: null,
  address: null,
  inn: null,
  debt: 36_000,
  price_type: 'CHAKANA',
  debt_limit: 0,
  default_payment_days: 15,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  order_count: 3,
  total_purchase: 36_000,
  last_order_at: '2026-01-05T00:00:00.000Z',
};

const PAID_UP: Customer = {
  ...DEBTOR,
  id: 2,
  full_name: "To'liq to'lagan Vali",
  debt: 0,
};

const ALL_CUSTOMERS = [DEBTOR, PAID_UP];

function response(rows: Customer[]): ListResponse<Customer> {
  return { data: rows, meta: { page: 1, limit: 10, total: rows.length, totalPages: 1 } };
}

/** The part of the `getList(url, params)` argument this file needs. */
type MockListParams = { page?: number; limit?: number };

const { getListMock, postItemMock, deleteItemMock, defaultGetListImpl } = vi.hoisted(() => {
  const defaultGetListImpl = async (
    _url: string, _params?: MockListParams,
  ): Promise<ListResponse<Customer>> => response(ALL_CUSTOMERS);
  return {
    defaultGetListImpl,
    getListMock: vi.fn(defaultGetListImpl),
    postItemMock: vi.fn(async () => ({ ...DEBTOR, debt: 0 })),
    deleteItemMock: vi.fn(async (_url: string): Promise<unknown> => undefined),
  };
});

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return {
    ...actual,
    getList: getListMock,
    postItem: postItemMock,
    patchItem: vi.fn(),
    deleteItem: deleteItemMock,
  };
});

import CustomersPage from './CustomersPage';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';

function setRole(role: UserRole) {
  useAuth.setState({
    user: { id: 99, full_name: 'Test', email: 't@binokor.uz', role, permissions: rolePermissions(role), phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

function renderPage(role: UserRole) {
  setRole(role);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <CustomersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockReset();
  getListMock.mockImplementation(defaultGetListImpl);
  postItemMock.mockReset();
  postItemMock.mockImplementation(async () => ({ ...DEBTOR, debt: 0 }));
  deleteItemMock.mockReset();
  deleteItemMock.mockImplementation(async () => undefined);
});

describe("CustomersPage — RET-04 to'lov qabul qilish tugmasi (rol matritsasi)", () => {
  for (const role of ['ADMIN', 'MENEJER', 'SOTUVCHI'] as const) {
    it(`${role} uchun qarzdor mijozda "To'lov qabul qilish" tugmasi ko'rinadi`, async () => {
      renderPage(role);
      await screen.findByText('Qarzdor Aziz');

      const row = screen.getByText('Qarzdor Aziz').closest('tr');
      expect(within(row!).getByLabelText("To'lov qabul qilish")).toBeInTheDocument();
    });
  }

  it("OMBORCHI uchun qarzdor mijozda ham \"To'lov qabul qilish\" tugmasi YO'Q (backend @Roles bilan bir xil)", async () => {
    renderPage('OMBORCHI');
    await screen.findByText('Qarzdor Aziz');

    const row = screen.getByText('Qarzdor Aziz').closest('tr');
    expect(within(row!).queryByLabelText("To'lov qabul qilish")).not.toBeInTheDocument();
  });

  it("qarzi yo'q mijozda hech qaysi rol uchun tugma ko'rinmaydi", async () => {
    renderPage('ADMIN');
    await screen.findByText("To'liq to'lagan Vali");

    const row = screen.getByText("To'liq to'lagan Vali").closest('tr');
    expect(within(row!).queryByLabelText("To'lov qabul qilish")).not.toBeInTheDocument();
  });
});

/**
 * SEC-05 (UX-FIX 2026-11-14) — "+ Yangi mijoz" va qatordagi
 * "Tahrirlash"/"O'chirish" ilgari HECH QANDAY rol tekshiruvisiz (shartsiz)
 * render qilinardi — OMBORCHI formani to'ldirib "Saqlash" bosgandan keyin
 * gina 403 ko'rardi (Phantom-UI). Backend ruxsat matritsasiga mos:
 * `POST/PATCH /customers` -> ADMIN/MENEJER/SOTUVCHI, `DELETE` -> faqat
 * ADMIN/MENEJER.
 */
describe('CustomersPage — SEC-05 CRUD tugmalari (rol matritsasi)', () => {
  for (const role of ['ADMIN', 'MENEJER', 'SOTUVCHI'] as const) {
    it(`${role} uchun "Yangi mijoz" va "Tahrirlash" ko'rinadi`, async () => {
      renderPage(role);
      await screen.findByText('Qarzdor Aziz');

      expect(screen.getByRole('button', { name: 'Yangi mijoz' })).toBeInTheDocument();
      const row = screen.getByText('Qarzdor Aziz').closest('tr');
      expect(within(row!).getByLabelText('Tahrirlash')).toBeInTheDocument();
    });
  }

  for (const role of ['ADMIN', 'MENEJER'] as const) {
    it(`${role} uchun "O'chirish" ham ko'rinadi`, async () => {
      renderPage(role);
      await screen.findByText('Qarzdor Aziz');

      const row = screen.getByText('Qarzdor Aziz').closest('tr');
      expect(within(row!).getByLabelText("O'chirish")).toBeInTheDocument();
    });
  }

  it('SOTUVCHI uchun "O\'chirish" YO\'Q (backend @Roles bilan bir xil — faqat ADMIN/MENEJER)', async () => {
    renderPage('SOTUVCHI');
    await screen.findByText('Qarzdor Aziz');

    const row = screen.getByText('Qarzdor Aziz').closest('tr');
    expect(within(row!).queryByLabelText("O'chirish")).not.toBeInTheDocument();
  });

  it('OMBORCHI uchun "Yangi mijoz"/"Tahrirlash"/"O\'chirish" UCHALASI HAM YO\'Q', async () => {
    renderPage('OMBORCHI');
    await screen.findByText('Qarzdor Aziz');

    expect(screen.queryByRole('button', { name: 'Yangi mijoz' })).not.toBeInTheDocument();
    const row = screen.getByText('Qarzdor Aziz').closest('tr');
    expect(within(row!).queryByLabelText('Tahrirlash')).not.toBeInTheDocument();
    expect(within(row!).queryByLabelText("O'chirish")).not.toBeInTheDocument();
  });
});

describe("CustomersPage — RET-04 FIFO to'lov modali", () => {
  it('modal umumiy qarzni ko\'rsatadi va summa unga teng bo\'lib oldindan to\'ldiriladi', async () => {
    renderPage('SOTUVCHI');
    await screen.findByText('Qarzdor Aziz');

    const user = userEvent.setup();
    const row = screen.getByText('Qarzdor Aziz').closest('tr');
    await user.click(within(row!).getByLabelText("To'lov qabul qilish"));

    expect(await screen.findByText(/Umumiy qarz/)).toBeInTheDocument();
    expect(screen.getByDisplayValue('36000')).toBeInTheDocument();
  });

  it("\"Qabul qilish\" bosilsa POST /customers/:id/payments {amount, method} yuboradi", async () => {
    renderPage('SOTUVCHI');
    await screen.findByText('Qarzdor Aziz');

    const user = userEvent.setup();
    const row = screen.getByText('Qarzdor Aziz').closest('tr');
    await user.click(within(row!).getByLabelText("To'lov qabul qilish"));
    await screen.findByText(/Umumiy qarz/);

    await user.click(screen.getByRole('button', { name: 'Qabul qilish' }));

    await waitFor(() => {
      expect(postItemMock).toHaveBeenCalledWith('/customers/1/payments', { amount: 36_000, method: 'NAQD' });
    });
  });

  it('muvaffaqiyatli to\'lovdan keyin modal yopiladi', async () => {
    renderPage('SOTUVCHI');
    await screen.findByText('Qarzdor Aziz');

    const user = userEvent.setup();
    const row = screen.getByText('Qarzdor Aziz').closest('tr');
    await user.click(within(row!).getByLabelText("To'lov qabul qilish"));
    await screen.findByText(/Umumiy qarz/);

    await user.click(screen.getByRole('button', { name: 'Qabul qilish' }));

    await waitFor(() => {
      expect(screen.queryByText(/Umumiy qarz/)).not.toBeInTheDocument();
    });
  });
});

/**
 * Pagination defect: after the only customer on the last page was deleted, `page`
 * stayed out of range and the table showed the "not found" state.
 */
describe('CustomersPage — sahifalash chegarasi', () => {
  /** Fake server: the page count follows `total`. */
  function mockServer(getTotal: () => number) {
    getListMock.mockImplementation(async (_url: string, params?: MockListParams) => {
      const total = getTotal();
      const page = Number(params?.page ?? 1);
      const limit = Number(params?.limit ?? 10);
      const all = Array.from({ length: total }, (_, i) => ({
        ...DEBTOR, id: i + 1, full_name: `Mijoz ${i + 1}`,
      }));
      return {
        data: all.slice((page - 1) * limit, page * limit),
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    });
  }

  it("oxirgi sahifadagi yakka mijoz o'chirilsa, mavjud oxirgi sahifaga qaytariladi", async () => {
    // 21 customers = 3 pages with a single row on the last one.
    let total = 21;
    mockServer(() => total);
    deleteItemMock.mockImplementation(async () => { total = 20; return undefined; });

    renderPage('ADMIN');
    expect(await screen.findByText('Mijoz 1')).toBeInTheDocument();

    // The search debounce calls `setPage(1)` 350 ms after mount; let it fire first.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 400)); });

    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: '3' }));
    expect(await screen.findByText('Mijoz 21')).toBeInTheDocument();

    const row = screen.getByText('Mijoz 21').closest('tr');
    await user.click(within(row!).getByLabelText("O'chirish"));
    const dialog = await screen.findByRole('dialog', { name: "Mijozni o'chirish" });
    await user.click(within(dialog).getByRole('button', { name: "O'chirish" }));

    await waitFor(() => {
      expect(deleteItemMock).toHaveBeenCalledWith('/customers/21');
    });

    expect(await screen.findByText('Mijoz 20')).toBeInTheDocument();
    expect(screen.queryByText('Mijozlar topilmadi')).not.toBeInTheDocument();
    expect(screen.getByText(/20 mijozdan 11–20 ko'rsatilmoqda/)).toBeInTheDocument();
  });
});
