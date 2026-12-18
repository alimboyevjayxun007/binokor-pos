/** ADR-15/16 — subscriptions list: status filter, days left, restrict / unrestrict. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubscriptionListItem } from '@/shared/types/subscription';

const ROW = (over: Partial<SubscriptionListItem>): SubscriptionListItem => ({
  id: 1, store_id: 1, store_name: 'Binokor demo', store_is_active: true, access_restricted: false, restricted_reason: null,
  tariff_id: 2, tariff_code: 'standard', tariff_name: 'Standart', status: 'ACTIVE', trial_ends_at: null,
  period_start: '2026-12-01T00:00:00.000Z', period_end: '2027-01-10T00:00:00.000Z', days_left: 23, ...over,
});

const { getListMock, postItemMock } = vi.hoisted(() => ({ getListMock: vi.fn(), postItemMock: vi.fn() }));

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return { ...actual, getList: getListMock, postItem: postItemMock };
});

import SuperadminSubscriptionsPage from './SuperadminSubscriptionsPage';

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter><SuperadminSubscriptionsPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockReset().mockResolvedValue({
    data: [
      ROW({}),
      ROW({ id: 2, store_id: 2, store_name: 'Chilonzor filiali', status: 'EXPIRED', days_left: 0, access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED' }),
    ],
    meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
  });
  postItemMock.mockReset().mockResolvedValue({});
});

describe('SuperadminSubscriptionsPage', () => {
  it('shows store, tariff, status, days left and restricted state', async () => {
    renderPage();
    const open = (await screen.findByText('Binokor demo')).closest('tr')!;
    expect(within(open).getByText('Standart')).toBeInTheDocument();
    expect(within(open).getByText('23 kun')).toBeInTheDocument();
    expect(within(open).getByText('Ochiq')).toBeInTheDocument();
    const closed = screen.getByText('Chilonzor filiali').closest('tr')!;
    expect(within(closed).getByText('Muddati tugagan')).toBeInTheDocument();
    expect(within(closed).getByText('Bugun tugaydi')).toBeInTheDocument();
    expect(within(closed).getByText(/Cheklangan/)).toBeInTheDocument();
  });

  it('sends the status filter to the API', async () => {
    renderPage();
    await screen.findByText('Binokor demo');
    await userEvent.selectOptions(screen.getByLabelText("Holat bo'yicha filtr"), 'EXPIRED');
    await waitFor(() => expect(getListMock).toHaveBeenLastCalledWith(
      '/superadmin/subscriptions', expect.objectContaining({ status: 'EXPIRED', page: 1 }),
    ));
  });

  it('restricts an open store after confirmation', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Binokor demo: cheklash' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cheklash' }));
    await waitFor(() => expect(postItemMock).toHaveBeenCalledWith('/superadmin/stores/1/restrict'));
  });

  it('unrestricts a closed store after confirmation', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Chilonzor filiali: cheklovni olib tashlash' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Olib tashlash' }));
    await waitFor(() => expect(postItemMock).toHaveBeenCalledWith('/superadmin/stores/2/unrestrict'));
  });

  it('shows empty and error states', async () => {
    getListMock.mockResolvedValueOnce({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 } });
    const first = renderPage();
    expect(await screen.findByText('Obuna topilmadi')).toBeInTheDocument();
    first.unmount();
    getListMock.mockRejectedValueOnce({ isAxiosError: true, response: { status: 500, data: { message: 'Xato yuz berdi' } } });
    renderPage();
    expect(await screen.findByText('Xato yuz berdi')).toBeInTheDocument();
  });
});
