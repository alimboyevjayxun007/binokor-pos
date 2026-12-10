/**
 * POS-03 (ACCEPTANCE.md, E-bo'lim) — kassa smenasi sahifasi: ochish →
 * X-hisobot → yopish (Z-hisobot) oqimi, rol matritsasi (tarix faqat
 * ADMIN/MENEJER, majburan yopish faqat ADMIN).
 */
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@/shared/types/domain';

const WAREHOUSE = { id: 1, name: 'Markaziy ombor', address: null, manager_id: null, is_active: true, created_at: '' };

/** Standart — ochiq smena yo'q (404). Har bir test o'ziga kerak bo'lsa ustidan yozadi. */
async function defaultGetItemImpl(): Promise<unknown> {
  const err = Object.assign(new Error('not found'), { response: { status: 404 } });
  throw err;
}

const { getListMock, getItemMock, postItemMock, patchItemMock } = vi.hoisted(() => ({
  getListMock: vi.fn(async (url: string) => {
    if (url === '/warehouses') return { data: [WAREHOUSE], meta: { page: 1, limit: 200, total: 1, totalPages: 1 } };
    if (url === '/cash-shifts') {
      return {
        data: [{ id: 9, warehouse_id: 1, status: 'YOPIQ', difference: -2000, is_forced: false, warehouse: { id: 1, name: 'Markaziy ombor' } }],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      };
    }
    return { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 } };
  }),
  getItemMock: vi.fn(defaultGetItemImpl),
  postItemMock: vi.fn(async () => ({ id: 1 })),
  patchItemMock: vi.fn(async () => ({ id: 1 })),
}));

vi.mock('@/shared/lib/api', () => ({
  getList: getListMock,
  getItem: getItemMock,
  postItem: postItemMock,
  patchItem: patchItemMock,
  deleteItem: vi.fn(),
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import CashShiftPage from './CashShiftPage';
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
      <MemoryRouter initialEntries={['/cash-shifts']}>
        <CashShiftPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockClear();
  getItemMock.mockReset();
  getItemMock.mockImplementation(defaultGetItemImpl);
  postItemMock.mockClear();
  patchItemMock.mockClear();
  setRole('SOTUVCHI');
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe('CashShiftPage — POS-03', () => {
  it("bo'sh holat sarlavhasi: SOTUVCHI uchun \"sizning\" smenangiz, MENEJER uchun umumiy", async () => {
    renderPage();
    await screen.findByText("Sizning ochiq smenangiz yo'q");
    cleanup();

    setRole('MENEJER');
    renderPage();
    await screen.findByText("Ochiq smena yo'q");
  });

  it("ochiq smena yo'q holatda ochish formasi ko'rinadi, ochish POST /cash-shifts chaqiradi", async () => {
    renderPage();
    // Ombor ro'yxati YUKLANGUNCHA kutamiz (aks holda `effectiveWarehouseId`
    // hali bo'sh "" bo'lgan oraliq render'da "Ochiq smena yo'q" bo'lsa ham
    // tugma bosilganda ombor ID'si yuborilmay qolishi mumkin edi — ANIQ
    // shu poyga holati sabab oldin beqaror edi, `CashShiftPage.tsx`dagi
    // `warehousesQuery.isLoading` tekshiruvi buni oldini oladi, bu yerda
    // qo'shimcha himoya qatlami sifatida ombor tanlangunicha kutamiz).
    await screen.findByText('Markaziy ombor');
    await screen.findByText("Sizning ochiq smenangiz yo'q");

    fireEvent.click(screen.getByText('Smenani ochish'));
    await waitFor(() => {
      expect(postItemMock).toHaveBeenCalledWith('/cash-shifts', expect.objectContaining({ warehouse_id: 1 }));
    });
  });

  it("ochiq smena BOR holatda kutilgan naqd (X-hisobot) ko'rinadi, yopish PATCH chaqiradi", async () => {
    getItemMock.mockImplementation(async () => ({
      id: 5, warehouse_id: 1, opened_by: 1, opened_at: '', starting_cash: 50000, closed_by: null,
      closed_at: null, expected_cash: 80000, actual_cash: null, difference: null, status: 'OCHIQ', is_forced: false,
    }));
    renderPage();

    await screen.findByText('Smenani yopish (Z-hisobot)');
    expect(screen.getByText(/80 000/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('Smenani yopish (Z-hisobot)'));
    await waitFor(() => {
      expect(patchItemMock).toHaveBeenCalledWith('/cash-shifts/5/close', expect.objectContaining({ actual_cash: 0 }));
    });
  });

  it('SOTUVCHI uchun tarix va majburan yopish KO\'RINMAYDI', async () => {
    renderPage();
    await screen.findByText("Sizning ochiq smenangiz yo'q");
    expect(screen.queryByText('Smenalar tarixi')).not.toBeInTheDocument();
  });

  /**
   * UX-2-FIX (🔵 5-band) — `GET /cash-shifts` ADMIN/MENEJER-only (backend),
   * SOTUVCHI uchun ilgari bu so'rov BARIBIR yuborilib "jim" 403 qaytarardi.
   */
  it("SOTUVCHI uchun GET /cash-shifts so'rovi UMUMAN yuborilmaydi", async () => {
    renderPage();
    await screen.findByText("Sizning ochiq smenangiz yo'q");

    const historyCalls = getListMock.mock.calls.filter(([url]) => url === '/cash-shifts');
    expect(historyCalls).toHaveLength(0);
  });

  it("ADMIN uchun tarix ko'rinadi, majburan yopish tugmasi ochiq smenada bor va GET /cash-shifts so'raladi", async () => {
    setRole('ADMIN');
    getItemMock.mockImplementation(async () => ({
      id: 5, warehouse_id: 1, opened_by: 2, opened_at: '', starting_cash: 0, closed_by: null,
      closed_at: null, expected_cash: 0, actual_cash: null, difference: null, status: 'OCHIQ', is_forced: false,
    }));
    renderPage();

    await screen.findByText('Smenalar tarixi');
    expect(await screen.findByText(/Majburan yopish/)).toBeInTheDocument();

    const historyCalls = getListMock.mock.calls.filter(([url]) => url === '/cash-shifts');
    expect(historyCalls.length).toBeGreaterThan(0);
  });

  it('MENEJER uchun majburan yopish tugmasi KO\'RINMAYDI (faqat ADMIN)', async () => {
    setRole('MENEJER');
    getItemMock.mockImplementation(async () => ({
      id: 5, warehouse_id: 1, opened_by: 2, opened_at: '', starting_cash: 0, closed_by: null,
      closed_at: null, expected_cash: 0, actual_cash: null, difference: null, status: 'OCHIQ', is_forced: false,
    }));
    renderPage();

    await screen.findByText('Smenalar tarixi');
    expect(screen.queryByText(/Majburan yopish/)).not.toBeInTheDocument();
  });
});
