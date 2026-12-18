/**
 * SEC-01 amaliy qism (ACCEPTANCE.md, B-bo'lim) — ADMIN tasdiqlashini
 * kutayotgan (`is_active=false`) hisoblar `UsersPage`da ko'zga tashlanib
 * turishi kerak: ogohlantirish, "Kutmoqda" belgisi, holat filtri va
 * bir bosishda faollashtirish tugmasi (`PATCH /users/:id {is_active:true}`).
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@/shared/types/domain';
import type { ListParams, ListResponse } from '@/shared/lib/api';

const ACTIVE_USER: User = {
  id: 1, full_name: 'Qodirova Dilnoza', email: 'menejer@binokor.uz', role: 'MENEJER',
  phone: '+998901234567', is_active: true, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
};

const PENDING_USER: User = {
  id: 5, full_name: 'Rasulov Sardor', email: 'sardor@binokor.uz', role: 'SOTUVCHI',
  phone: '+998916280973', is_active: false, created_at: '2026-01-02T00:00:00.000Z', updated_at: '2026-01-02T00:00:00.000Z',
};

const ALL_USERS = [ACTIVE_USER, PENDING_USER];

function response(rows: User[]): ListResponse<User> {
  return { data: rows, meta: { page: 1, limit: 10, total: rows.length, totalPages: 1 } };
}

const { getListMock, patchItemMock, postItemMock, defaultGetListImpl } = vi.hoisted(() => {
  const defaultGetListImpl = async (_url: string, params?: Record<string, unknown>) => {
    let rows = ALL_USERS;
    if (params?.isActive === 'true' || params?.isActive === true) rows = rows.filter((u) => u.is_active);
    if (params?.isActive === 'false' || params?.isActive === false) rows = rows.filter((u) => !u.is_active);
    return response(rows);
  };
  return {
    defaultGetListImpl,
    getListMock: vi.fn(defaultGetListImpl),
    patchItemMock: vi.fn(async () => ({ ...PENDING_USER, is_active: true })),
    postItemMock: vi.fn(async () => ({ ...ACTIVE_USER, id: 77 })),
  };
});

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return {
    ...actual,
    getList: getListMock,
    postItem: postItemMock,
    patchItem: patchItemMock,
    deleteItem: vi.fn(),
  };
});

import UsersPage from './UsersPage';
import { RequireRole } from '@/app/guards';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';
import type { UserRole } from '@/shared/types/domain';

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <UsersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function setRole(role: UserRole) {
  useAuth.setState({
    user: { id: 99, full_name: 'Test', email: 't@binokor.uz', role, permissions: rolePermissions(role), phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

/**
 * `/users` marshruti `router.tsx`da `<RequireRole roles={['ADMIN']}>` bilan
 * o'ralgan — mana shu guardni haqiqiy `useAuth` do'koni bilan sinaydi (route
 * fayliga tegmasdan), ADMIN bo'lmagan rol sahifaga kira olmasligini tasdiqlash
 * uchun (regress testi).
 */
function renderWithRoleGuard(role: UserRole) {
  setRole(role);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <RequireRole roles={['ADMIN']}>
          <UsersPage />
        </RequireRole>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockReset();
  getListMock.mockImplementation(defaultGetListImpl);
  patchItemMock.mockClear();
});

describe('UsersPage — yangi xodim yaratish', () => {
  async function fillAndSave(password: string) {
    setRole('ADMIN');
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Yangi foydalanuvchi/ }));
    const input = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
    await user.type(input('full_name'), 'Yangi Xodim');
    await user.type(input('email'), 'yangi@binokor.uz');
    await user.type(input('password'), password);
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    return user;
  }

  it('sends the password (the backend requires it, otherwise POST /users is a 400)', async () => {
    postItemMock.mockClear();
    await fillAndSave('Parol1234');
    await waitFor(() => expect(postItemMock).toHaveBeenCalled());
    expect(postItemMock).toHaveBeenCalledWith('/users', expect.objectContaining({
      email: 'yangi@binokor.uz', password: 'Parol1234',
    }));
  });

  it('rejects a password the backend would reject (under 8 characters or without a digit)', async () => {
    postItemMock.mockClear();
    await fillAndSave('abcdefgh');
    expect(await screen.findByText(/kamida 8 ta belgi, harf va raqam/)).toBeInTheDocument();
    expect(postItemMock).not.toHaveBeenCalled();
  });
});

describe('UsersPage — kutayotgan hisoblar (SEC-01 amaliy qism)', () => {
  it('kutayotgan hisobni jadvalda "Kutmoqda" belgisi bilan ko\'rsatadi', async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');

    const row = screen.getByText('Rasulov Sardor').closest('tr');
    expect(row).not.toBeNull();
    expect(within(row!).getByText('Kutmoqda')).toBeInTheDocument();
  });

  it('1 ta hisob kutayotganda sahifa yuqorisida ogohlantirish chiqadi', async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    expect(await screen.findByText(/ta hisob tasdiqlashni kutmoqda/)).toBeInTheDocument();
  });

  it('kutayotgan hisob bo\'lmasa ogohlantirish chiqmaydi', async () => {
    getListMock.mockImplementation(async (_url: string, params?: ListParams) => {
      if (params?.isActive === 'false' || params?.isActive === false) return response([]);
      return response([ACTIVE_USER]);
    });
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    expect(screen.queryByText(/ta hisob tasdiqlashni kutmoqda/)).not.toBeInTheDocument();
  });

  it('holat filtri "Kutayotgan (nofaol)" tanlanganda isActive=false bilan so\'rov yuboradi', async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');

    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText('Holat bo\'yicha filtr'), 'false');

    await waitFor(() => {
      const call = getListMock.mock.calls.find(
        (c) => c[0] === '/users' && (c[1] as ListParams)?.isActive === 'false',
      );
      expect(call).toBeDefined();
    });
  });

  it('"Faollashtirish" tugmasi PATCH /users/:id {is_active:true} yuboradi', async () => {
    renderPage();
    await screen.findByText('Rasulov Sardor');

    const row = screen.getByText('Rasulov Sardor').closest('tr');
    const activateBtn = within(row!).getByLabelText('Faollashtirish');

    const user = userEvent.setup();
    await user.click(activateBtn);

    await waitFor(() => {
      expect(patchItemMock).toHaveBeenCalledWith('/users/5', { is_active: true });
    });
  });

  it('faol hisob uchun "Faollashtirish" tugmasi ko\'rinmaydi', async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');

    const row = screen.getByText('Qodirova Dilnoza').closest('tr');
    expect(within(row!).queryByLabelText('Faollashtirish')).not.toBeInTheDocument();
  });

  it('server manageable=false desa qatorda tahrirlash va o\'chirish tugmalari yo\'q', async () => {
    getListMock.mockImplementation(async () => ({
      data: [{ ...ACTIVE_USER, role: 'SOTUVCHI', manageable: false }],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    }));
    renderPage();
    await screen.findByText('Qodirova Dilnoza');

    const row = screen.getByText('Qodirova Dilnoza').closest('tr');
    expect(within(row!).queryByLabelText('Tahrirlash')).not.toBeInTheDocument();
    expect(within(row!).queryByLabelText("O'chirish")).not.toBeInTheDocument();
  });

  it('manageable maydoni bo\'lmasa (mock rejim) tugmalar ko\'rinadi', async () => {
    getListMock.mockImplementation(async () => ({
      data: [{ ...ACTIVE_USER, role: 'SOTUVCHI' }],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    }));
    renderPage();
    await screen.findByText('Qodirova Dilnoza');

    const row = screen.getByText('Qodirova Dilnoza').closest('tr');
    expect(within(row!).getByLabelText('Tahrirlash')).toBeInTheDocument();
  });
});

/**
 * UX-FIX (2026-11-14) — "N tasi faol" ilgari FAQAT joriy sahifadagi 10
 * qatordan hisoblanardi, yonidagi "Jami N ta foydalanuvchi" esa
 * `meta.total` (global) edi — masalan "Jami 64 ta foydalanuvchi · 10 tasi
 * faol", garchi bazada 63 tasi faol bo'lsa ham. Endi "faol" soni ham
 * alohida `isActive=true&limit=1` so'rovidagi `meta.total`dan (global)
 * keladi — joriy sahifada nechta qator ko'rsatilishidan MUSTAQIL.
 */
describe('UsersPage — "N tasi faol" global hisob (UX-FIX)', () => {
  it('joriy sahifada atigi 1 tasi faol bo\'lsa ham, global faol son (14) ko\'rsatiladi', async () => {
    // Joriy sahifa (filtrsiz, limit=10) — 10 qatordan FAQAT 1 tasi faol.
    const pageRows: User[] = [
      ACTIVE_USER,
      ...Array.from({ length: 9 }, (_, i) => ({
        ...PENDING_USER, id: 100 + i, full_name: `Kutayotgan ${i}`,
      })),
    ];
    getListMock.mockImplementation(async (_url: string, params?: ListParams) => {
      if (params?.isActive === 'true') {
        return { data: [], meta: { page: 1, limit: 1, total: 14, totalPages: 14 } };
      }
      if (params?.isActive === 'false') {
        return { data: [], meta: { page: 1, limit: 1, total: 1, totalPages: 1 } };
      }
      return { data: pageRows, meta: { page: 1, limit: 10, total: 15, totalPages: 2 } };
    });

    renderPage();
    await screen.findByText('Qodirova Dilnoza');

    // "Jami 15" (global, mainQuery) · "14 tasi faol" (global, alohida
    // so'rov) — EMAS "1 tasi faol" (joriy sahifadagi qatorlar sonidan).
    expect(screen.getByText(/Jami 15 ta foydalanuvchi/)).toBeInTheDocument();
    expect(screen.getByText(/14 tasi faol/)).toBeInTheDocument();
    expect(screen.queryByText(/1 tasi faol/)).not.toBeInTheDocument();
  });
});

describe('UsersPage — marshrut himoyasi (regress)', () => {
  for (const role of ['MENEJER', 'OMBORCHI', 'SOTUVCHI'] as const) {
    it(`${role} uchun sahifa o'rniga "Ruxsat yo'q" chiqadi`, () => {
      renderWithRoleGuard(role);
      expect(screen.getByText("Ruxsat yo'q")).toBeInTheDocument();
      expect(screen.queryByText('Foydalanuvchilar')).not.toBeInTheDocument();
    });
  }

  it('ADMIN uchun sahifa ochiladi', async () => {
    renderWithRoleGuard('ADMIN');
    expect(await screen.findByText('Qodirova Dilnoza')).toBeInTheDocument();
  });
});
