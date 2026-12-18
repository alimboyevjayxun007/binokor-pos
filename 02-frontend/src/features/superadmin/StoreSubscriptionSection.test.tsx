/** ADR-15/16 — "Obuna" block on the superadmin store page: assign, period, status, restrict / unrestrict. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions } from '@/mocks/permissions';
import { useAuth } from '@/features/auth/auth.store';
import type { SuperadminStoreDetail } from '@/shared/types/domain';
import type { SuperadminStoreSubscription, SuperadminTariff } from '@/shared/types/subscription';

const STORE: SuperadminStoreDetail = {
  id: 7, name: 'Chilonzor filiali', legal_name: null, inn: null, address: null, phone: null, is_active: true,
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '', employee_count: 0, active_warehouse_count: 0, last_sale_at: null, staff: [],
};

const TARIFF = { id: 2, code: 'standard', name: 'Standart', price: 199000, period_days: 30 } as unknown as SuperadminTariff;
const BUSINESS = { id: 3, code: 'business', name: 'Biznes', price: 499000, period_days: 30 } as unknown as SuperadminTariff;

let sub: SuperadminStoreSubscription;
const SUB: SuperadminStoreSubscription = {
  id: 7, store_id: 7, store_name: 'Chilonzor filiali', store_is_active: true, access_restricted: false, restricted_reason: null,
  tariff_id: 2, status: 'ACTIVE', trial_ends_at: null, period_start: '2026-12-01T00:00:00.000Z',
  period_end: '2027-01-10T12:00:00.000Z', days_left: 23, tariff: { ...TARIFF, description: null, trial_days: 0, max_users: 10, max_warehouses: null, max_products: 100, features: {}, is_active: true, sort_order: 1 },
  limits: { max_users: 10, max_warehouses: null, max_products: 100 }, usage: { users: 4, warehouses: 2, products: 50 },
};

const { getItemMock, getListMock, postItemMock, patchItemMock } = vi.hoisted(() => ({
  getItemMock: vi.fn(), getListMock: vi.fn(), postItemMock: vi.fn(), patchItemMock: vi.fn(),
}));

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return {
    ...actual, getItem: getItemMock, getList: getListMock, postItem: postItemMock, patchItem: patchItemMock, deleteItem: vi.fn(),
    tokenStore: { get: () => null, getRefresh: () => null, set: vi.fn(), clear: vi.fn() },
  };
});

import SuperadminStoreDetailPage from './SuperadminStoreDetailPage';

function signIn(permissions: string[]) {
  useAuth.setState({
    user: { id: 99, full_name: 'Super', email: 's@x.uz', role: 'SUPERADMIN', permissions, phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/superadmin/stores/7']}>
        <Routes><Route path="/superadmin/stores/:id" element={<SuperadminStoreDetailPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  sub = { ...SUB };
  getItemMock.mockReset().mockImplementation(async (url: string) => {
    if (url === '/superadmin/stores/7') return STORE;
    if (url === '/superadmin/stores/7/subscription') return sub;
    throw new Error(`unexpected GET ${url}`);
  });
  getListMock.mockReset().mockImplementation(async (url: string) => ({
    data: url === '/superadmin/tariffs' ? [TARIFF, BUSINESS] : [], meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
  }));
  postItemMock.mockReset().mockResolvedValue({});
  patchItemMock.mockReset().mockResolvedValue(SUB);
  signIn(rolePermissions('SUPERADMIN'));
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe('StoreSubscriptionSection', () => {
  it('is not rendered and loads nothing without platform.subscriptions.manage', async () => {
    signIn(['platform.stores.manage']);
    renderPage();
    await screen.findByRole('heading', { name: 'Chilonzor filiali' });
    expect(screen.queryByText('Obuna')).not.toBeInTheDocument();
    expect(getItemMock).not.toHaveBeenCalledWith('/superadmin/stores/7/subscription');
  });

  it('shows status, tariff, days left, usage and no restricted badge for an open store', async () => {
    renderPage();
    expect(await screen.findByText('Obuna')).toBeInTheDocument();
    expect(await screen.findByText('Faol', { selector: 'span.badge' })).toBeInTheDocument();
    expect(screen.getByText(/23 kun/)).toBeInTheDocument();
    expect(screen.getByText(/F 4\/10, O 2\/Cheksiz, M 50\/100/)).toBeInTheDocument();
    expect(screen.queryByText(/Cheklangan/)).not.toBeInTheDocument();
  });

  it('assigns a new tariff and sends only the changed fields', async () => {
    renderPage();
    await screen.findByRole('option', { name: 'Biznes' });
    await userEvent.selectOptions(screen.getByLabelText('Tarif tayinlash'), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Obunani saqlash' }));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalledWith('/superadmin/stores/7/subscription', { tariff_id: 3 }));
  });

  it('changes period_end (ISO) and status', async () => {
    renderPage();
    const date = await screen.findByLabelText('Tugash sanasi');
    await userEvent.clear(date);
    await userEvent.type(date, '2027-03-01');
    await userEvent.selectOptions(screen.getByLabelText('Obuna holati'), 'PAST_DUE');
    await userEvent.click(screen.getByRole('button', { name: 'Obunani saqlash' }));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalled());
    const [, body] = patchItemMock.mock.calls[0] as [string, { period_end: string; status: string }];
    expect(body.status).toBe('PAST_DUE');
    expect(new Date(body.period_end).getFullYear()).toBe(2027);
    expect(body.period_end).toMatch(/^2027-03-0[12]T/);
  });

  it('refuses to save when nothing changed', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Obunani saqlash' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("O'zgartirilgan maydon yo'q");
    expect(patchItemMock).not.toHaveBeenCalled();
  });

  it('restricts the store after confirmation', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: "Do'konni cheklash" }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cheklash' }));
    await waitFor(() => expect(postItemMock).toHaveBeenCalledWith('/superadmin/stores/7/restrict'));
  });

  it('shows the restricted badge and unrestricts', async () => {
    sub = { ...SUB, access_restricted: true, restricted_reason: 'MANUAL' };
    renderPage();
    expect(await screen.findByText(/Cheklangan \(Qo'lda cheklangan\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cheklovni olib tashlash' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Olib tashlash' }));
    await waitFor(() => expect(postItemMock).toHaveBeenCalledWith('/superadmin/stores/7/unrestrict'));
  });

  it('shows an error block when the subscription cannot be loaded', async () => {
    getItemMock.mockImplementation(async (url: string) => {
      if (url === '/superadmin/stores/7') return STORE;
      throw { isAxiosError: true, response: { status: 500, data: { message: 'Obuna yuklanmadi' } } };
    });
    renderPage();
    expect(await screen.findByText('Obuna yuklanmadi')).toBeInTheDocument();
  });
});
