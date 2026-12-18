/**
 * ADR-15/16 — store subscription page: current plan, limits/usage, plans,
 * Payme redirect (incl. 503), card payment steps (and that card data is wiped),
 * invoices, permission gating.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions } from '@/mocks/permissions';
import { useToastStore } from '@/shared/ui/toast.store';
import { useAuth } from '@/features/auth/auth.store';
import type { UserRole } from '@/shared/types/domain';
import type { InvoiceView, StoreSubscription, TariffView } from '@/shared/types/subscription';

const { getItemMock, getListMock, postItemMock, redirectMock } = vi.hoisted(() => ({
  getItemMock: vi.fn(),
  getListMock: vi.fn(),
  postItemMock: vi.fn(),
  redirectMock: vi.fn(),
}));

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return {
    ...actual,
    getItem: getItemMock,
    getList: getListMock,
    postItem: postItemMock,
    patchItem: vi.fn(),
    deleteItem: vi.fn(),
    tokenStore: { get: () => null, getRefresh: () => null, set: vi.fn(), clear: vi.fn() },
  };
});
vi.mock('@/shared/lib/navigation', () => ({ redirectTo: redirectMock }));

import SubscriptionPage from './SubscriptionPage';

const TARIFF: TariffView = {
  id: 2, code: 'standard', name: 'Standart', description: 'Kichik do\'konlar', price: 199000, period_days: 30, trial_days: 0,
  max_users: 10, max_warehouses: null, max_products: 5000, features: {}, is_active: true, sort_order: 1,
};

const SUB: StoreSubscription = {
  store_id: 1, status: 'ACTIVE', tariff: TARIFF, trial_ends_at: null, period_start: '2026-12-01T00:00:00.000Z',
  period_end: '2027-01-01T00:00:00.000Z', days_left: 14, access_restricted: false, restricted_reason: null,
  restricted_at: null, limits: { max_users: 10, max_warehouses: null, max_products: 5000 },
  usage: { users: 4, warehouses: 2, products: 120 },
};

const INVOICE: InvoiceView = {
  id: 9, tariff_id: 2, tariff_name: 'Standart', amount: 199000, period_days: 30, status: 'PENDING', paid_at: null,
  created_at: '2026-12-10T10:00:00.000Z', checkout_url: 'https://checkout.test.paycom.uz/abc',
};

let sub: StoreSubscription;

function route(url: string) {
  if (url === '/subscription') return sub;
  if (url === '/subscription/tariffs') return [TARIFF];
  throw new Error(`unexpected GET ${url}`);
}

function signIn(role: UserRole) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, permissions: rolePermissions(role), phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/subscription']}>
        <SubscriptionPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const axiosError = (status: number, message: string, code?: string) => ({
  isAxiosError: true, response: { status, data: { statusCode: status, message, code } },
});

beforeEach(() => {
  sub = { ...SUB };
  getItemMock.mockReset().mockImplementation(async (url: string) => route(url));
  getListMock.mockReset().mockResolvedValue({ data: [INVOICE], meta: { page: 1, limit: 10, total: 1, totalPages: 1 } });
  postItemMock.mockReset();
  redirectMock.mockReset();
  useToastStore.setState({ items: [] });
  signIn('ADMIN');
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe('SubscriptionPage', () => {
  it('shows status, days left, limits with "Cheksiz" for null and usage', async () => {
    renderPage();
    expect(await screen.findByText('Faol')).toBeInTheDocument();
    expect(screen.getByTestId('days-left')).toHaveTextContent('14 kun');
    const usage = screen.getByText('Omborlar').closest('tr')!;
    expect(within(usage).getByText('2')).toBeInTheDocument();
    expect(within(usage).getByText('Cheksiz')).toBeInTheDocument();
    expect(within(screen.getByText('Foydalanuvchilar').closest('tr')!).getByText('10')).toBeInTheDocument();
  });

  it('lists active tariffs and invoices', async () => {
    renderPage();
    const tariff = await screen.findByRole('region', { name: 'Tarif Standart' });
    expect(within(tariff).getByText(/199/)).toBeInTheDocument();
    expect(await screen.findByText('Kutilmoqda')).toBeInTheDocument();
    expect(getListMock).toHaveBeenCalledWith('/subscription/invoices', { page: 1, limit: 10 });
  });

  it('shows the restricted alert', async () => {
    sub = { ...SUB, status: 'EXPIRED', access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED', days_left: 0 };
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Obuna muddati tugagan');
  });

  it('shows an error block with retry when the subscription fails', async () => {
    getItemMock.mockImplementation(async (url: string) => {
      if (url === '/subscription') throw axiosError(500, 'Server xatosi');
      return route(url);
    });
    renderPage();
    expect(await screen.findByText('Server xatosi')).toBeInTheDocument();
  });

  it('shows an empty state without invoices', async () => {
    getListMock.mockResolvedValue({ data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 1 } });
    renderPage();
    expect(await screen.findByText("Hisob-faktura yo'q")).toBeInTheDocument();
  });

  it('MENEJER sees the plan but no payment buttons (subscription.pay is ADMIN only)', async () => {
    signIn('MENEJER');
    renderPage();
    await screen.findByRole('region', { name: 'Tarif Standart' });
    expect(screen.queryByRole('button', { name: "Payme orqali to'lash" })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "Karta bilan to'lash" })).not.toBeInTheDocument();
  });

  it('"Payme orqali to\'lash" creates an invoice and goes to checkout_url', async () => {
    postItemMock.mockResolvedValue(INVOICE);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: "Payme orqali to'lash" }));
    await waitFor(() => expect(redirectMock).toHaveBeenCalledWith('https://checkout.test.paycom.uz/abc'));
    expect(postItemMock).toHaveBeenCalledWith('/subscription/invoices', { tariff_id: 2 });
  });

  it('shows a clear message on 503 (Payme not configured) and does not redirect', async () => {
    postItemMock.mockRejectedValue(axiosError(503, 'Payme sozlanmagan'));
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: "Payme orqali to'lash" }));
    await waitFor(() =>
      expect(useToastStore.getState().items.map((t) => t.description)).toContain(
        "To'lov tizimi hozircha sozlanmagan. Administratorga murojaat qiling.",
      ),
    );
    expect(redirectMock).not.toHaveBeenCalled();
  });
});

describe('card payment', () => {
  const CARD = { number: '860012******3456', expire: '1229', token: 'tok-1', recurrent: false, verify: false };

  async function openForm() {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: "Karta bilan to'lash" }));
    return within(await screen.findByRole('dialog'));
  }

  async function fillCard(dialog: ReturnType<typeof within>) {
    await userEvent.type(dialog.getByLabelText('Karta raqami'), '8600123412343456');
    await userEvent.type(dialog.getByLabelText('Amal qilish muddati (MMYY)'), '1229');
    await userEvent.click(dialog.getByRole('button', { name: 'SMS-kod olish' }));
  }

  it('runs invoice -> card -> verify-code -> verify -> pay-by-card and wipes card data', async () => {
    postItemMock.mockImplementation(async (url: string) => {
      switch (url) {
        case '/subscription/invoices': return INVOICE;
        case '/subscription/cards': return CARD;
        case '/subscription/cards/verify-code': return { sent: true, phone: '99890*****67', wait: 60000 };
        case '/subscription/cards/verify': return { ...CARD, verify: true };
        case '/subscription/invoices/9/pay-by-card': return { paid: true, invoice: { ...INVOICE, status: 'PAID' } };
        default: throw new Error(`unexpected POST ${url}`);
      }
    });
    const dialog = await openForm();
    await fillCard(dialog);

    expect(await dialog.findByLabelText('SMS-kod')).toBeInTheDocument();
    expect(postItemMock).toHaveBeenCalledWith('/subscription/cards', { number: '8600123412343456', expire: '1229' });
    expect(postItemMock).toHaveBeenCalledWith('/subscription/cards/verify-code', { token: 'tok-1' });
    // Raw card data is gone from the DOM once the card is registered.
    expect(document.body.innerHTML).not.toContain('8600123412343456');
    expect(document.body.innerHTML).not.toContain('8600 1234 1234 3456');

    await userEvent.type(dialog.getByLabelText('SMS-kod'), '123456');
    await userEvent.click(dialog.getByRole('button', { name: "To'lash" }));

    expect(await dialog.findByText("To'lov muvaffaqiyatli amalga oshirildi.")).toBeInTheDocument();
    expect(postItemMock).toHaveBeenCalledWith('/subscription/cards/verify', { token: 'tok-1', code: '123456' });
    expect(postItemMock).toHaveBeenCalledWith('/subscription/invoices/9/pay-by-card', { token: 'tok-1' });
    expect(document.body.innerHTML).not.toContain('tok-1');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('validates number and expiry before calling the API', async () => {
    const dialog = await openForm();
    await userEvent.type(dialog.getByLabelText('Karta raqami'), '8600');
    await userEvent.click(dialog.getByRole('button', { name: 'SMS-kod olish' }));
    expect(dialog.getByRole('alert')).toHaveTextContent("16 ta raqamdan");
    expect(postItemMock).not.toHaveBeenCalled();
  });

  it('shows the Payme error when the SMS code is wrong and stays on the code step', async () => {
    postItemMock.mockImplementation(async (url: string) => {
      switch (url) {
        case '/subscription/invoices': return INVOICE;
        case '/subscription/cards': return CARD;
        case '/subscription/cards/verify-code': return { sent: true, phone: '99890*****67', wait: 60000 };
        default: throw axiosError(400, "SMS-kod noto'g'ri", 'PAYME_ERROR');
      }
    });
    const dialog = await openForm();
    await fillCard(dialog);
    await userEvent.type(await dialog.findByLabelText('SMS-kod'), '000000');
    await userEvent.click(dialog.getByRole('button', { name: "To'lash" }));
    expect(await dialog.findByText("SMS-kod noto'g'ri")).toBeInTheDocument();
    expect(dialog.getByLabelText('SMS-kod')).toBeInTheDocument();
  });

  it('shows the 503 message when the invoice cannot be created', async () => {
    postItemMock.mockRejectedValue(axiosError(503, 'Payme sozlanmagan'));
    const dialog = await openForm();
    await fillCard(dialog);
    expect(await dialog.findByText("To'lov tizimi hozircha sozlanmagan. Administratorga murojaat qiling.")).toBeInTheDocument();
  });
});
