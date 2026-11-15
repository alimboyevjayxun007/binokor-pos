/**
 * AuditLogsPage (SYS-02, faqat ADMIN) — yozuvlar jadvalda ko'rinishini va
 * "Modul" filtri bosilganda yangi parametr bilan so'rov yuborilishini
 * tekshiradi.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditLog } from '@/shared/types/domain';
import { getList, type ListResponse } from '@/shared/lib/api';
import AuditLogsPage from './AuditLogsPage';

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return { ...actual, getList: vi.fn() };
});

const getListMock = getList as unknown as ReturnType<typeof vi.fn>;

const ROW: AuditLog = {
  id: 1,
  user_id: 2,
  user_role: 'MENEJER',
  action: 'UPDATE',
  entity: 'products',
  entity_id: '3',
  method: 'PATCH',
  path: '/api/v1/products/3',
  status_code: 200,
  ip_address: '192.168.1.5',
  user_agent: 'Mozilla/5.0',
  summary: '{"sale_price":52000}',
  old_value: { sale_price: 48000 },
  new_value: { sale_price: 52000 },
  created_at: '2026-11-10T08:00:00.000Z',
  user: { id: 2, full_name: 'Qodirova Dilnoza', email: 'menejer@binokor.uz' },
};

function response(rows: AuditLog[]): ListResponse<AuditLog> {
  return { data: rows, meta: { page: 1, limit: 20, total: rows.length, totalPages: 1 } };
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuditLogsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockReset();
  getListMock.mockResolvedValue(response([ROW]));
});

describe('AuditLogsPage', () => {
  it("yozuvlarni jadvalda ko'rsatadi (harakat, modul, foydalanuvchi, IP)", async () => {
    renderPage();

    expect(await screen.findByText('Qodirova Dilnoza')).toBeInTheDocument();
    expect(screen.getByText('products #3')).toBeInTheDocument();
    expect(screen.getByText('192.168.1.5')).toBeInTheDocument();
    expect(screen.getByText('200')).toBeInTheDocument();
    // 'UPDATE' filtr select'ida HAM, jadval qatorida HAM bor — ikkisi kerak
    expect(screen.getAllByText('UPDATE').length).toBeGreaterThanOrEqual(2);
  });

  it("'Modul' filtri to'ldirilganda yangi entity parametri bilan so'rov yuboradi", async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Modul'), 'orders');

    await waitFor(() => {
      const lastCall = getListMock.mock.calls.at(-1);
      expect(lastCall?.[0]).toBe('/audit-logs');
      expect(lastCall?.[1]).toMatchObject({ entity: 'orders' });
    });
  });

  it("'Yozuv ID' filtri to'ldirilganda entity_id parametri bilan so'rov yuboradi (soha mutaxassisi auditi, A++ 2-band)", async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Yozuv ID'), '42');

    await waitFor(() => {
      const lastCall = getListMock.mock.calls.at(-1);
      expect(lastCall?.[0]).toBe('/audit-logs');
      expect(lastCall?.[1]).toMatchObject({ entity_id: '42' });
    });
  });

  it('bo\'sh natijada "Yozuvlar topilmadi" ko\'rsatadi', async () => {
    getListMock.mockResolvedValue(response([]));
    renderPage();
    expect(await screen.findByText('Yozuvlar topilmadi')).toBeInTheDocument();
  });

  it("o'zgargan maydonni eski → yangi qiymat bilan (so'm formatida) ko'rsatadi (SYS-02)", async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');

    expect(screen.getByText('sale_price', { exact: false })).toBeInTheDocument();
    // `formatMoney` mingliklarni bo'sh joy bilan ajratadi va "so'm" qo'shadi.
    expect(document.body.textContent).toContain('48 000 so\'m');
    expect(document.body.textContent).toContain('52 000 so\'m');
    expect(document.body.textContent).toContain('→');
  });

  it("old_value/new_value bo'lmagan yozuv uchun tireyaziq ko'rsatadi", async () => {
    getListMock.mockResolvedValue(response([{ ...ROW, old_value: null, new_value: null }]));
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    expect(screen.queryByText('sale_price', { exact: false })).not.toBeInTheDocument();
  });
});
