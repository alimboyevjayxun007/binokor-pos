/** ADR-15/16 — Payme transactions list. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaymentRow } from '@/shared/types/subscription';

const PAYMENT: PaymentRow = {
  id: 1, store_id: 1, store_name: 'Binokor demo', invoice_id: 7, tariff_name: 'Standart', payme_id: '64a1f0c2e3b4a5d6c7e8f901',
  amount: 199000, amount_tiyin: 19900000, state: 2, reason: null, create_time: 1, perform_time: 2, cancel_time: 0,
  created_at: '2026-12-01T10:00:00.000Z',
};

const { getListMock } = vi.hoisted(() => ({ getListMock: vi.fn() }));
vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return { ...actual, getList: getListMock };
});

import SuperadminPaymentsPage from './SuperadminPaymentsPage';

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter><SuperadminPaymentsPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockReset().mockResolvedValue({
    data: [PAYMENT, { ...PAYMENT, id: 2, state: -2, payme_id: 'b' }],
    meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
  });
});

describe('SuperadminPaymentsPage', () => {
  it('lists transactions with the amount and state', async () => {
    renderPage();
    const row = (await screen.findByText('64a1f0c2e3b4a5d6c7e8f901')).closest('tr')!;
    expect(within(row).getByText("To'langan")).toBeInTheDocument();
    expect(within(row).getByText('Binokor demo')).toHaveAttribute('href', '/superadmin/stores/1');
    expect(within(row).getByText(/199/)).toBeInTheDocument();
    expect(screen.getByText('Qaytarilgan', { selector: 'span' })).toBeInTheDocument();
  });

  it('sends the state filter', async () => {
    renderPage();
    await screen.findByText('64a1f0c2e3b4a5d6c7e8f901');
    await userEvent.selectOptions(screen.getByLabelText("Holat bo'yicha filtr"), '2');
    await waitFor(() => expect(getListMock).toHaveBeenLastCalledWith('/superadmin/payments', expect.objectContaining({ state: '2' })));
  });

  it('shows empty and error states', async () => {
    getListMock.mockResolvedValueOnce({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 } });
    const first = renderPage();
    expect(await screen.findByText("To'lov topilmadi")).toBeInTheDocument();
    first.unmount();
    getListMock.mockRejectedValueOnce({ isAxiosError: true, response: { status: 500, data: { message: 'Xato yuz berdi' } } });
    renderPage();
    expect(await screen.findByText('Xato yuz berdi')).toBeInTheDocument();
  });
});
