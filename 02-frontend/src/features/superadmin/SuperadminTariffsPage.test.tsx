/** ADR-15/16 — tariffs: list, create/edit dialog (limits null = unlimited), active toggle. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SuperadminTariff } from '@/shared/types/subscription';

const TARIFFS: SuperadminTariff[] = [
  {
    id: 1, code: 'standard', name: 'Standart', description: null, price: 199000, period_days: 30, trial_days: 0,
    max_users: 10, max_warehouses: null, max_products: 5000, features: {}, is_active: true, sort_order: 1, subscriptions_count: 3,
  },
  {
    id: 2, code: 'old', name: 'Eski', description: 'x', price: 0, period_days: 30, trial_days: 14,
    max_users: null, max_warehouses: null, max_products: null, features: {}, is_active: false, sort_order: 2, subscriptions_count: 0,
  },
];

const { getListMock, postItemMock, patchItemMock } = vi.hoisted(() => ({
  getListMock: vi.fn(), postItemMock: vi.fn(), patchItemMock: vi.fn(),
}));

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return { ...actual, getList: getListMock, postItem: postItemMock, patchItem: patchItemMock };
});

import SuperadminTariffsPage from './SuperadminTariffsPage';

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter><SuperadminTariffsPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockReset().mockResolvedValue({ data: TARIFFS, meta: { page: 1, limit: 20, total: 2, totalPages: 1 } });
  postItemMock.mockReset().mockResolvedValue(TARIFFS[0]);
  patchItemMock.mockReset().mockResolvedValue(TARIFFS[0]);
});

describe('SuperadminTariffsPage', () => {
  it('lists tariffs with limits (Cheksiz for null) and subscription counts', async () => {
    renderPage();
    const row = (await screen.findByText('standard')).closest('tr')!;
    expect(within(row).getByText('10 / Cheksiz / 5000')).toBeInTheDocument();
    expect(within(row).getByText('3')).toBeInTheDocument();
    expect(within(screen.getByText('old').closest('tr')!).getByText('Cheksiz / Cheksiz / Cheksiz')).toBeInTheDocument();
    expect(getListMock).toHaveBeenCalledWith('/superadmin/tariffs', expect.objectContaining({ page: 1, limit: 20 }));
  });

  it('shows empty and error states', async () => {
    getListMock.mockResolvedValueOnce({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 } });
    const first = renderPage();
    expect(await screen.findByText('Tarif topilmadi')).toBeInTheDocument();
    first.unmount();
    getListMock.mockRejectedValueOnce({ isAxiosError: true, response: { status: 500, data: { message: 'Xato yuz berdi' } } });
    renderPage();
    expect(await screen.findByText('Xato yuz berdi')).toBeInTheDocument();
  });

  it('creates a tariff; empty limits are sent as null (unlimited)', async () => {
    renderPage();
    await screen.findByText('standard');
    await userEvent.click(screen.getByRole('button', { name: 'Yangi tarif' }));
    const dialog = within(await screen.findByRole('dialog'));
    await userEvent.type(dialog.getByLabelText('Kod'), 'pro-plus');
    await userEvent.type(dialog.getByLabelText('Nomi'), 'Pro Plus');
    await userEvent.clear(dialog.getByLabelText("Narx (so'm)"));
    await userEvent.type(dialog.getByLabelText("Narx (so'm)"), '299000');
    await userEvent.type(dialog.getByLabelText('Foydalanuvchilar limiti'), '25');
    await userEvent.click(dialog.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(postItemMock).toHaveBeenCalled());
    expect(postItemMock).toHaveBeenCalledWith('/superadmin/tariffs', expect.objectContaining({
      code: 'pro-plus', name: 'Pro Plus', price: 299000, period_days: 30, max_users: 25, max_warehouses: null, max_products: null,
    }));
  });

  it('rejects an invalid code and an empty name without calling the API', async () => {
    renderPage();
    await screen.findByText('standard');
    await userEvent.click(screen.getByRole('button', { name: 'Yangi tarif' }));
    const dialog = within(await screen.findByRole('dialog'));
    await userEvent.type(dialog.getByLabelText('Kod'), 'Bad Code');
    await userEvent.click(dialog.getByRole('button', { name: 'Saqlash' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Kod kichik harf');
    expect(postItemMock).not.toHaveBeenCalled();
  });

  it('shows the server message on a duplicate code (409)', async () => {
    postItemMock.mockRejectedValue({ isAxiosError: true, response: { status: 409, data: { message: 'Bu kodli tarif mavjud' } } });
    renderPage();
    await screen.findByText('standard');
    await userEvent.click(screen.getByRole('button', { name: 'Yangi tarif' }));
    const dialog = within(await screen.findByRole('dialog'));
    await userEvent.type(dialog.getByLabelText('Kod'), 'standard');
    await userEvent.type(dialog.getByLabelText('Nomi'), 'Dup');
    await userEvent.click(dialog.getByRole('button', { name: 'Saqlash' }));
    expect(await dialog.findByText('Bu kodli tarif mavjud')).toBeInTheDocument();
  });

  it('edits a tariff: the code is locked and cleared limit becomes null', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Standart tahrirlash' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByLabelText('Kod')).toBeDisabled();
    await userEvent.clear(dialog.getByLabelText('Mahsulotlar limiti'));
    await userEvent.click(dialog.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalled());
    const [url, body] = patchItemMock.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe('/superadmin/tariffs/1');
    expect(body).toMatchObject({ max_users: 10, max_warehouses: null, max_products: null });
    expect(body).not.toHaveProperty('code');
  });

  it('toggles active through PATCH /:id/active', async () => {
    renderPage();
    await userEvent.click(await screen.findByLabelText('Eski faol'));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalledWith('/superadmin/tariffs/2/active', { is_active: true }));
  });
});
