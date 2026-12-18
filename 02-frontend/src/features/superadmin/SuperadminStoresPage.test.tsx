/**
 * B.1 (SA-PANEL-SPEC.md) — SA-01/SA-02 ro'yxat/yaratish/bloklash-faollashtirish
 * va marshrut himoyasi (SA-08). `@/shared/lib/api` mock qilinadi —
 * `UsersPage.test.tsx` bilan BIR XIL naqsh.
 *
 * "Tahrirlash"/"O'chirish" testlari ATAYLAB YO'Q — backend (2026-11-27
 * tasdiqlangan) `PATCH /superadmin/stores/:id`ni FAQAT `{is_active}` bilan
 * cheklab qo'shdi va `DELETE` UMUMAN qo'shilmadi (`SuperadminStoresPage.tsx`
 * boshidagi izohga qarang) — bu ikki amal UI'da YO'Q, demak test ham yo'q.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListResponse } from '@/shared/lib/api';
import type { SuperadminStore } from '@/shared/types/domain';
import type { UserRole } from '@/shared/types/domain';

const ACTIVE_STORE: SuperadminStore = {
  id: 1, name: 'Chilonzor filiali', legal_name: 'Binokor MChJ', inn: '123456789',
  address: null, phone: null, is_active: true,
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
  employee_count: 5, active_warehouse_count: 2, last_sale_at: null,
};

const BLOCKED_STORE: SuperadminStore = {
  ...ACTIVE_STORE, id: 2, name: 'Yunusobod filiali', is_active: false, employee_count: 0,
};

function response(rows: SuperadminStore[]): ListResponse<SuperadminStore> {
  return { data: rows, meta: { page: 1, limit: 10, total: rows.length, totalPages: 1 } };
}

const { getListMock, postItemMock, patchItemMock } = vi.hoisted(() => ({
  getListMock: vi.fn(async (_url: string, _params?: Record<string, unknown>) => response([ACTIVE_STORE, BLOCKED_STORE])),
  postItemMock: vi.fn(async () => ({ ...ACTIVE_STORE, id: 99, name: 'Yangi dokon' })),
  patchItemMock: vi.fn(async () => ACTIVE_STORE),
}));

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return {
    ...actual,
    getList: getListMock,
    postItem: postItemMock,
    patchItem: patchItemMock,
  };
});

import SuperadminStoresPage from './SuperadminStoresPage';
import { RequireRole } from '@/app/guards';
import { useAuth } from '@/features/auth/auth.store';

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SuperadminStoresPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function setRole(role: UserRole) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

function renderWithRoleGuard(role: UserRole) {
  setRole(role);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <RequireRole roles={['SUPERADMIN']}>
          <SuperadminStoresPage />
        </RequireRole>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockClear();
  postItemMock.mockClear();
  patchItemMock.mockClear();
});

describe('SuperadminStoresPage — ro\'yxat', () => {
  it('do\'konlar ro\'yxatini render qiladi, ustunlar to\'g\'ri', async () => {
    renderPage();
    await screen.findByText('Chilonzor filiali');
    expect(screen.getByText('Yunusobod filiali')).toBeInTheDocument();
    const row = screen.getByText('Chilonzor filiali').closest('tr');
    expect(within(row!).getByText('Faol')).toBeInTheDocument();
    const blockedRow = screen.getByText('Yunusobod filiali').closest('tr');
    expect(within(blockedRow!).getByText('Bloklangan')).toBeInTheDocument();
  });

  it('obunasi tugagan do\'konda "Obuna tugagan", qo\'lda cheklanganda "Cheklangan" belgisi chiqadi', async () => {
    getListMock.mockResolvedValueOnce(response([
      { ...ACTIVE_STORE, access_restricted: true, restricted_reason: 'SUBSCRIPTION_EXPIRED' },
      { ...ACTIVE_STORE, id: 3, name: 'Sergeli filiali', access_restricted: true, restricted_reason: 'MANUAL' },
    ]));
    renderPage();
    const expired = (await screen.findByText('Chilonzor filiali')).closest('tr');
    expect(within(expired!).getByText('Obuna tugagan')).toBeInTheDocument();
    const manual = screen.getByText('Sergeli filiali').closest('tr');
    expect(within(manual!).getByText('Cheklangan')).toBeInTheDocument();
  });

  it('qidiruv so\'rov parametriga ta\'sir qiladi', async () => {
    renderPage();
    await screen.findByText('Chilonzor filiali');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Do'konlarni qidirish"), 'Chil');
    await waitFor(() => {
      const call = getListMock.mock.calls.find(
        (c) => c[0] === '/superadmin/stores' && (c[1] as Record<string, unknown>)?.search === 'Chil',
      );
      expect(call).toBeDefined();
    }, { timeout: 2000 });
  });
});

describe('SuperadminStoresPage — yaratish', () => {
  it("bo'sh nom bilan submit qilinganda xato ko'rsatadi, so'rov yuborilmaydi", async () => {
    renderPage();
    await screen.findByText('Chilonzor filiali');
    const user = userEvent.setup();
    await user.click(screen.getByText("Yangi do'kon"));
    await user.click(screen.getByText('Saqlash'));
    expect(postItemMock).not.toHaveBeenCalled();
  });

  it("to'g'ri forma bilan POST /superadmin/stores chaqiradi", async () => {
    renderPage();
    await screen.findByText('Chilonzor filiali');
    const user = userEvent.setup();
    await user.click(screen.getByText("Yangi do'kon"));
    await user.type(screen.getByLabelText('Nom'), 'Yangi dokon');
    await user.click(screen.getByText('Saqlash'));
    await waitFor(() => expect(postItemMock).toHaveBeenCalledWith('/superadmin/stores', expect.objectContaining({ name: 'Yangi dokon' })));
  });
});

describe('SuperadminStoresPage — bloklash/faollashtirish', () => {
  it('"Bloklash" tasdiqlangandan keyin PATCH {is_active:false} yuboradi', async () => {
    renderPage();
    await screen.findByText('Chilonzor filiali');
    const row = screen.getByText('Chilonzor filiali').closest('tr');
    const user = userEvent.setup();
    await user.click(within(row!).getByLabelText('Bloklash'));
    await user.click(screen.getByText('Bloklash', { selector: 'span' }));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalledWith('/superadmin/stores/1', { is_active: false }));
  });

  it('"Faollashtirish" bir bosishda PATCH {is_active:true} yuboradi (ConfirmModal yo\'q)', async () => {
    renderPage();
    await screen.findByText('Yunusobod filiali');
    const row = screen.getByText('Yunusobod filiali').closest('tr');
    const user = userEvent.setup();
    await user.click(within(row!).getByLabelText('Faollashtirish'));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalledWith('/superadmin/stores/2', { is_active: true }));
  });
});

describe('SuperadminStoresPage — marshrut himoyasi (SA-08)', () => {
  for (const role of ['ADMIN', 'MENEJER', 'OMBORCHI', 'SOTUVCHI'] as const) {
    it(`${role} uchun sahifa o'rniga "Ruxsat yo'q" chiqadi`, () => {
      renderWithRoleGuard(role);
      expect(screen.getByText("Ruxsat yo'q")).toBeInTheDocument();
      expect(screen.queryByText("Do'konlar")).not.toBeInTheDocument();
    });
  }

  it('SUPERADMIN uchun sahifa ochiladi', async () => {
    renderWithRoleGuard('SUPERADMIN');
    expect(await screen.findByText('Chilonzor filiali')).toBeInTheDocument();
  });
});
