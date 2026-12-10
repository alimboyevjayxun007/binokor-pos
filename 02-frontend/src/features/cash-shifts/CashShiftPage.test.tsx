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

const { getListMock, getItemMock, postItemMock, patchItemMock, registersState } = vi.hoisted(() => ({
  /** ADR-13 — active registers of the warehouse; empty = the old register-less flow. */
  registersState: { rows: [] as Array<Record<string, unknown>> },
  getListMock: vi.fn(async (url: string, _params?: unknown) => {
    if (url === '/cash-registers') {
      return { data: registersState.rows, meta: { page: 1, limit: 200, total: registersState.rows.length, totalPages: 1 } };
    }
    if (url === '/warehouses') return { data: [WAREHOUSE], meta: { page: 1, limit: 200, total: 1, totalPages: 1 } };
    if (url === '/cash-shifts') {
      return {
        data: [{ id: 9, warehouse_id: 1, status: 'YOPIQ', difference: -2000, is_forced: false, warehouse: { id: 1, name: 'Markaziy ombor' } }],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      };
    }
    return { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 } };
  }),
  getItemMock: vi.fn(async (_url: string, _params?: unknown): Promise<unknown> => defaultGetItemImpl()),
  postItemMock: vi.fn(async (_url: string, _body?: unknown) => ({ id: 1 })),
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
  registersState.rows = [];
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

  it("kassasiz omborda kassa tanlovi yo'q va POST cash_register_id yubormaydi", async () => {
    renderPage();
    await screen.findByText('Markaziy ombor');
    await screen.findByText("Sizning ochiq smenangiz yo'q");
    expect(screen.queryByLabelText('Kassa')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Smenani ochish'));
    await waitFor(() => expect(postItemMock).toHaveBeenCalled());
    expect(postItemMock.mock.calls[0]?.[1]).not.toHaveProperty('cash_register_id');
  });
});

describe('CashShiftPage — ADR-13 kassa tanlovi', () => {
  const REGISTERS = [
    { id: 11, warehouse_id: 1, name: 'Kassa 1', is_active: true },
    { id: 12, warehouse_id: 1, name: 'Kassa 2', is_active: true },
  ];
  const shiftOn12 = (openedBy: number) => ({
    id: 5, warehouse_id: 1, opened_by: openedBy, opened_at: '', starting_cash: 0, closed_by: null, closed_at: null,
    expected_cash: 0, actual_cash: null, difference: null, status: 'OCHIQ', is_forced: false,
    cash_register_id: 12, cash_register: { id: 12, name: 'Kassa 2', paper_width: 58, printer_connection: 'USB' },
  });
  /** Answers `/cash-shifts/current` like the backend: own shift first, or the shift of the given register. */
  function serveShift(shift: ReturnType<typeof shiftOn12> | null, { visibleWithoutRegister }: { visibleWithoutRegister: boolean }) {
    getItemMock.mockImplementation(async (_url: string, params?: unknown) => {
      const registerId = (params as { cashRegisterId?: number } | undefined)?.cashRegisterId;
      const match = registerId === undefined ? visibleWithoutRegister : registerId === shift?.cash_register_id;
      if (shift && match) return shift;
      return defaultGetItemImpl();
    });
  }
  const currentCalls = () => getItemMock.mock.calls.filter(([url]) => url === '/cash-shifts/current');

  beforeEach(() => {
    registersState.rows = REGISTERS;
  });

  it("MENEJER kassani tanlamaguncha joriy smena so'ralmaydi va yopish/ochish tugmalari yo'q", async () => {
    setRole('MENEJER');
    serveShift(shiftOn12(4), { visibleWithoutRegister: true });
    renderPage();
    const select = await screen.findByLabelText('Kassa');
    expect(await screen.findByText('Kassani tanlang', { selector: '.empty-state__title' })).toBeInTheDocument();
    expect(select).toHaveValue('');
    expect(currentCalls()).toHaveLength(0);
    expect(screen.queryByText('Smenani yopish (Z-hisobot)')).not.toBeInTheDocument();
    expect(screen.queryByText('Smenani ochish')).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: '12' } });
    fireEvent.click(await screen.findByText('Smenani yopish (Z-hisobot)'));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalledWith('/cash-shifts/5/close', { actual_cash: 0 }));
    expect(currentCalls().every(([, params]) => (params as { cashRegisterId?: number }).cashRegisterId === 12)).toBe(true);
  });

  it("SOTUVCHI o'z ochiq smenasining kassasi oldindan tanlangan holda ko'radi", async () => {
    serveShift(shiftOn12(1), { visibleWithoutRegister: true });
    renderPage();
    await screen.findByText('Smenani yopish (Z-hisobot)');
    expect(screen.getByLabelText('Kassa')).toHaveValue('12');
    // The card row shows the register name (the select also has an option with it).
    expect(screen.getAllByText('Kassa 2').some((el) => el.tagName === 'SPAN')).toBe(true);
    expect(getItemMock).toHaveBeenCalledWith('/cash-shifts/current', { warehouseId: 1 });
    expect(getItemMock).toHaveBeenCalledWith('/cash-shifts/current', { warehouseId: 1, cashRegisterId: 12 });
  });

  it("SOTUVCHI ochiq smenasi bo'lmasa kassa tanlab ochadi, cash_register_id yuboriladi", async () => {
    renderPage();
    const select = await screen.findByLabelText('Kassa');
    expect(await screen.findByText('Kassani tanlang', { selector: '.empty-state__title' })).toBeInTheDocument();
    expect(screen.queryByText('Smenani ochish')).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: '11' } });
    fireEvent.click(await screen.findByText('Smenani ochish'));
    await waitFor(() => {
      expect(postItemMock).toHaveBeenCalledWith('/cash-shifts', expect.objectContaining({ warehouse_id: 1, cash_register_id: 11 }));
    });
  });
});
