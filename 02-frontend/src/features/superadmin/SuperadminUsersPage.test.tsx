/**
 * B.3 (SA-PANEL-SPEC.md) — SA-03/SA-05: ro'yxat/filtrlar, yaratish
 * (SUPERADMIN tanlanganda do'kon blokining yo'qolishi), rolni SUPERADMINga
 * o'zgartirishda ogohlantirish, marshrut himoyasi.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListParams } from '@/shared/lib/api';
import type { PlatformUser, UserRole } from '@/shared/types/domain';

const ASSIGNED: PlatformUser = {
  id: 1, full_name: 'Qodirova Dilnoza', email: 'menejer@binokor.uz', role: 'MENEJER',
  phone: '+998901234567', is_active: true, created_at: '', updated_at: '',
  stores: [{ id: 5, name: 'Chilonzor filiali', is_active: true, assigned_at: '' }],
};

const UNASSIGNED: PlatformUser = {
  id: 2, full_name: 'Rasulov Sardor', email: 'sardor@binokor.uz', role: 'SOTUVCHI',
  phone: null, is_active: false, created_at: '', updated_at: '', stores: [],
};

function response(rows: PlatformUser[]) {
  return { data: rows, meta: { page: 1, limit: 10, total: rows.length, totalPages: 1 } };
}

const { getListMock, postItemMock, patchItemMock, deleteItemMock } = vi.hoisted(() => ({
  getListMock: vi.fn(async (_url: string, _params?: Record<string, unknown>) => response([ASSIGNED, UNASSIGNED])),
  postItemMock: vi.fn(async () => ({ ...ASSIGNED, id: 99 })),
  patchItemMock: vi.fn(async () => ASSIGNED),
  deleteItemMock: vi.fn(async () => undefined),
}));

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return {
    ...actual,
    getList: getListMock,
    postItem: postItemMock,
    patchItem: patchItemMock,
    deleteItem: deleteItemMock,
  };
});

import SuperadminUsersPage from './SuperadminUsersPage';
import { RequireRole } from '@/app/guards';
import { useAuth } from '@/features/auth/auth.store';

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SuperadminUsersPage />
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
          <SuperadminUsersPage />
        </RequireRole>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockClear();
  postItemMock.mockClear();
  patchItemMock.mockClear();
  deleteItemMock.mockClear();
});

describe('SuperadminUsersPage — ro\'yxat', () => {
  it('biriktirilgan foydalanuvchida chip, biriktirilmaganda "Biriktirilmagan" badge ko\'rsatadi', async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    expect(screen.getByText('Chilonzor filiali')).toBeInTheDocument();
    const row = screen.getByText('Rasulov Sardor').closest('tr');
    expect(within(row!).getByText('Biriktirilmagan')).toBeInTheDocument();
  });

  it('"Biriktirilmagan" filtri so\'rovga unassigned=true qo\'shadi', async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("Do'kon bo'yicha filtr"), 'unassigned');
    await waitFor(() => {
      const call = getListMock.mock.calls.find(
        (c) => c[0] === '/superadmin/users' && (c[1] as ListParams)?.unassigned === true,
      );
      expect(call).toBeDefined();
    });
  });
});

describe('SuperadminUsersPage — yaratish', () => {
  it('rol SUPERADMIN tanlanganda "Boshlang\'ich do\'kon" bloki yo\'qoladi', async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    const user = userEvent.setup();
    await user.click(screen.getByText('Yangi foydalanuvchi'));
    expect(screen.getByLabelText(/Boshlang'ich do'kon/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Rol'), 'SUPERADMIN');
    expect(screen.queryByLabelText(/Boshlang'ich do'kon/)).not.toBeInTheDocument();
  });

  it("to'g'ri forma bilan POST /superadmin/users chaqiradi", async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    const user = userEvent.setup();
    await user.click(screen.getByText('Yangi foydalanuvchi'));
    await user.type(screen.getByLabelText('F.I.Sh.'), 'Yangi Xodim');
    await user.type(screen.getByLabelText('Email'), 'yangi@binokor.uz');
    await user.type(screen.getByLabelText('Parol'), 'Parol123!');
    await user.click(screen.getByText('Saqlash'));
    await waitFor(() => expect(postItemMock).toHaveBeenCalledWith(
      '/superadmin/users',
      expect.objectContaining({ full_name: 'Yangi Xodim', email: 'yangi@binokor.uz' }),
    ));
  });
});

describe('SuperadminUsersPage — rolni SUPERADMINga o\'zgartirish', () => {
  it('tahrirlashda rol SUPERADMINga o\'zgartirilsa ogohlantirish modal chiqadi', async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    const row = screen.getByText('Qodirova Dilnoza').closest('tr');
    const user = userEvent.setup();
    await user.click(within(row!).getByLabelText('Tahrirlash'));
    await user.selectOptions(screen.getByLabelText('Rol'), 'SUPERADMIN');
    await user.click(screen.getByText('Saqlash'));
    expect(await screen.findByText('Rolni SUPERADMINga o\'zgartirish')).toBeInTheDocument();
    expect(patchItemMock).not.toHaveBeenCalled();
  });
});

describe('SuperadminUsersPage — marshrut himoyasi (SA-08)', () => {
  for (const role of ['ADMIN', 'MENEJER', 'OMBORCHI', 'SOTUVCHI'] as const) {
    it(`${role} uchun "Ruxsat yo'q" chiqadi`, () => {
      renderWithRoleGuard(role);
      expect(screen.getByText("Ruxsat yo'q")).toBeInTheDocument();
    });
  }

  it('SUPERADMIN uchun sahifa ochiladi', async () => {
    renderWithRoleGuard('SUPERADMIN');
    expect(await screen.findByText('Qodirova Dilnoza')).toBeInTheDocument();
  });
});
