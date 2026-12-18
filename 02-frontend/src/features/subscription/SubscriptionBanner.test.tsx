/** ADR-15/16 — global banner (<= 7 days or restricted) and the 402 redirect hook. */
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions } from '@/mocks/permissions';
import { useAuth } from '@/features/auth/auth.store';
import { emitSubscriptionRequired } from '@/shared/lib/subscriptionRequired';
import { useToastStore } from '@/shared/ui/toast.store';
import type { UserRole } from '@/shared/types/domain';
import type { StoreSubscription } from '@/shared/types/subscription';
import { bannerKind } from './subscription.util';

const { getItemMock } = vi.hoisted(() => ({ getItemMock: vi.fn() }));

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return {
    ...actual, getItem: getItemMock, postItem: vi.fn(), getList: vi.fn(),
    tokenStore: { get: () => null, getRefresh: () => null, set: vi.fn(), clear: vi.fn() },
  };
});

import { SubscriptionBanner } from './SubscriptionBanner';
import { useSubscriptionRedirect } from './useSubscriptionRedirect';

const base: StoreSubscription = {
  store_id: 1, status: 'ACTIVE', tariff: null, trial_ends_at: null, period_start: null, period_end: null, days_left: 30,
  access_restricted: false, restricted_reason: null, restricted_at: null,
  limits: { max_users: null, max_warehouses: null, max_products: null }, usage: { users: 1, warehouses: 1, products: 1 },
};

function signIn(role: UserRole, extra: { store_restricted?: boolean } = {}) {
  useAuth.setState({
    user: {
      id: 1, full_name: 'T', email: 't@x.uz', role, permissions: rolePermissions(role), phone: null, is_active: true,
      created_at: '', updated_at: '', ...extra,
    },
    initialized: true,
  });
}

function Probe() {
  const { pathname } = useLocation();
  return <span data-testid="path">{pathname}</span>;
}

function Shell() {
  useSubscriptionRedirect();
  return <><SubscriptionBanner /><Probe /></>;
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="*" element={<Shell />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getItemMock.mockReset().mockResolvedValue(base);
  useToastStore.setState({ items: [] });
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe('bannerKind', () => {
  it('is null above 7 days, "ending" at 7 or less, "restricted" wins', () => {
    expect(bannerKind({ access_restricted: false, days_left: 8 })).toBeNull();
    expect(bannerKind({ access_restricted: false, days_left: null })).toBeNull();
    expect(bannerKind({ access_restricted: false, days_left: 7 })).toBe('ending');
    expect(bannerKind({ access_restricted: false, days_left: 0 })).toBe('ending');
    expect(bannerKind({ access_restricted: true, days_left: 20 })).toBe('restricted');
    expect(bannerKind(undefined)).toBeNull();
  });
});

describe('SubscriptionBanner', () => {
  it('stays hidden with plenty of days left', async () => {
    signIn('ADMIN');
    renderAt('/orders');
    await screen.findByTestId('path');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the days left when 7 or fewer remain', async () => {
    getItemMock.mockResolvedValue({ ...base, days_left: 3 });
    signIn('ADMIN');
    renderAt('/orders');
    expect(await screen.findByRole('alert')).toHaveTextContent('3 kun qoldi');
    expect(screen.getByRole('link', { name: 'Obunani uzaytirish' })).toHaveAttribute('href', '/subscription');
  });

  it('shows the restricted message', async () => {
    getItemMock.mockResolvedValue({ ...base, access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED', days_left: 0 });
    signIn('ADMIN');
    renderAt('/orders');
    expect(await screen.findByRole('alert')).toHaveTextContent('Obuna muddati tugagan');
  });

  it('uses store_restricted from /auth/me for roles that cannot read the subscription', async () => {
    signIn('SOTUVCHI', { store_restricted: true });
    renderAt('/orders');
    expect(await screen.findByRole('alert')).toHaveTextContent('Administratorga murojaat qiling');
    expect(getItemMock).not.toHaveBeenCalled();
  });

  it('is hidden on the subscription page itself', async () => {
    getItemMock.mockResolvedValue({ ...base, days_left: 1 });
    signIn('ADMIN');
    renderAt('/subscription');
    await screen.findByTestId('path');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('402 SUBSCRIPTION_REQUIRED redirect', () => {
  it('sends a user who can read the subscription to /subscription', async () => {
    signIn('ADMIN');
    renderAt('/orders');
    expect(screen.getByTestId('path')).toHaveTextContent('/orders');
    act(() => emitSubscriptionRequired());
    expect(screen.getByTestId('path')).toHaveTextContent('/subscription');
  });

  it('does nothing when already on /subscription (no loop)', async () => {
    signIn('ADMIN');
    renderAt('/subscription');
    act(() => { emitSubscriptionRequired(); emitSubscriptionRequired(); });
    expect(screen.getByTestId('path')).toHaveTextContent('/subscription');
    expect(useToastStore.getState().items).toHaveLength(0);
  });

  it('keeps users without subscription.read where they are and shows a message', async () => {
    signIn('SOTUVCHI');
    renderAt('/orders');
    act(() => emitSubscriptionRequired());
    expect(screen.getByTestId('path')).toHaveTextContent('/orders');
    expect(useToastStore.getState().items[0]?.title).toBe('Obuna muddati tugagan');
  });
});
