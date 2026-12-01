/**
 * B.4 (SA-PANEL-SPEC.md) — PRM-02 uch-holat matritsasi ASOSIY: do'kon
 * tanlanmaganda jadval render bo'lmasligi, har uch holatning to'g'ri
 * `Badge`/`Switch` holati, xavfli ruxsat ON qilishda `ConfirmModal`,
 * GRANT→REVOKE (DELETE) oqimi, SUPERADMIN uchun tab o'rniga matn.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  PermissionCatalogItem, PlatformUser, SuperadminStoreAssignment, UserPermissionsView,
} from '@/shared/types/domain';

const USER: PlatformUser = {
  id: 5, full_name: 'Rasulov Sardor', email: 'sardor@binokor.uz', role: 'SOTUVCHI',
  phone: null, is_active: true, created_at: '', updated_at: '',
};

const SUPERADMIN_USER: PlatformUser = {
  ...USER, id: 9, role: 'SUPERADMIN', full_name: 'Super Admin', email: 'super@binokor.uz',
};

const ASSIGNED_STORES: SuperadminStoreAssignment[] = [
  { id: 1, name: 'Chilonzor filiali', is_active: true, assigned_at: '2026-01-01T00:00:00.000Z' },
];

const CATALOG: PermissionCatalogItem[] = [
  { code: 'products.read', description: 'Mahsulotlarni ko\'rish', created_at: '' },
  { code: 'customers.read', description: 'Mijozlarni ko\'rish', created_at: '' },
  { code: 'orders.create', description: 'Sotuv yaratish', created_at: '' },
  { code: 'orders.payments.create', description: "To'lov qo'shish", created_at: '' },
  { code: 'audit_logs.read', description: 'Audit jurnalini ko\'rish', created_at: '' },
];

const PERMISSIONS_VIEW: UserPermissionsView = {
  user_id: 5, role: 'SOTUVCHI',
  role_permissions: ['products.read'],
  overrides: [
    { store_id: 1, permission_code: 'customers.read', granted: false, granted_by: 1, granted_at: '' },
    { store_id: 1, permission_code: 'orders.payments.create', granted: true, granted_by: 1, granted_at: '' },
  ],
};

const { getItemMock, getListMock, postItemMock, patchItemMock, deleteItemMock } = vi.hoisted(() => ({
  getItemMock: vi.fn(async (url: string) => {
    if (url === '/superadmin/users/5') return USER;
    if (url === '/superadmin/users/9') return SUPERADMIN_USER;
    if (url.endsWith('/stores')) return ASSIGNED_STORES;
    if (url === '/superadmin/permissions') return CATALOG;
    if (url.endsWith('/permissions')) return PERMISSIONS_VIEW;
    throw new Error(`unexpected getItem url: ${url}`);
  }),
  getListMock: vi.fn(async () => ({ data: [], meta: { page: 1, limit: 200, total: 0, totalPages: 1 } })),
  postItemMock: vi.fn(async () => ({ id: 1, name: 'Chilonzor filiali', is_active: true, assigned_at: '' })),
  patchItemMock: vi.fn(async () => ({})),
  deleteItemMock: vi.fn(async () => undefined),
}));

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return {
    ...actual,
    getItem: getItemMock,
    getList: getListMock,
    postItem: postItemMock,
    patchItem: patchItemMock,
    deleteItem: deleteItemMock,
  };
});

import SuperadminUserDetailPage from './SuperadminUserDetailPage';

function renderPage(userId: number) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/superadmin/users/${userId}`]}>
        <Routes>
          <Route path="/superadmin/users/:id" element={<SuperadminUserDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getItemMock.mockClear();
  getListMock.mockClear();
  postItemMock.mockClear();
  patchItemMock.mockClear();
  deleteItemMock.mockClear();
});

describe('SuperadminUserDetailPage — sarlavha va tablar', () => {
  it('F.I.Sh./email/rol ko\'rsatadi, tablar mavjud', async () => {
    renderPage(5);
    expect(await screen.findByText(/sardor@binokor.uz/)).toBeInTheDocument();
    expect(screen.getAllByText('Rasulov Sardor').length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: "Do'konlar" })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Ruxsatlar' })).toBeInTheDocument();
  });

  it('SUPERADMIN nishonli foydalanuvchi uchun tab o\'rniga tushuntirish matni chiqadi', async () => {
    renderPage(9);
    expect(await screen.findByText(/sardor@binokor.uz|super@binokor.uz/)).toBeInTheDocument();
    expect(screen.getAllByText('Super Admin').length).toBeGreaterThan(0);
    expect(screen.queryByRole('tab', { name: "Do'konlar" })).not.toBeInTheDocument();
    expect(screen.getByText(/do'konlarga biriktirilmaydi/)).toBeInTheDocument();
  });
});

describe('SuperadminUserDetailPage — Ruxsatlar tab (uch-holat matritsasi)', () => {
  it('har uch holat uchun to\'g\'ri Badge matni va Switch holati', async () => {
    renderPage(5);
    await screen.findByText(/sardor@binokor.uz/);
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Ruxsatlar' }));

    const roleRow = await screen.findByText('products.read');
    expect(within(roleRow.closest('tr')!).getByText('Roldan')).toBeInTheDocument();
    expect(within(roleRow.closest('tr')!).getByRole('checkbox')).toBeChecked();

    const deniedRow = screen.getByText('customers.read').closest('tr')!;
    expect(within(deniedRow).getByText("Qo'lda taqiqlangan")).toBeInTheDocument();
    expect(within(deniedRow).getByRole('checkbox')).not.toBeChecked();

    const grantedRow = screen.getByText('orders.payments.create').closest('tr')!;
    expect(within(grantedRow).getByText("Qo'lda berilgan")).toBeInTheDocument();
    expect(within(grantedRow).getByRole('checkbox')).toBeChecked();

    const defaultRow = screen.getByText('orders.create').closest('tr')!;
    expect(within(defaultRow).queryByText(/Roldan|Qo'lda/)).not.toBeInTheDocument();
    expect(within(defaultRow).getByRole('checkbox')).not.toBeChecked();
  });

  it('xavfli ruxsatni ON qilishda ConfirmModal ochiladi, oddiy ruxsatda ochilmaydi', async () => {
    renderPage(5);
    await screen.findByText(/sardor@binokor.uz/);
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Ruxsatlar' }));

    // Oddiy (xavfsiz) default-off ruxsat — darhol ishlaydi, modal yo'q.
    const plainRow = screen.getByText('orders.create').closest('tr')!;
    await user.click(within(plainRow).getByRole('checkbox'));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalledWith(
      '/superadmin/users/5/permissions',
      { permission_code: 'orders.create', granted: true, store_id: 1 },
    ));
    expect(screen.queryByText('Nozik ruxsat')).not.toBeInTheDocument();

    // Xavfli, default-off ruxsat — ConfirmModal chiqadi, PATCH darhol YUBORILMAYDI.
    const sensitiveRow = screen.getByText('audit_logs.read').closest('tr')!;
    await user.click(within(sensitiveRow).getByRole('checkbox'));
    expect(await screen.findByText('Nozik ruxsat')).toBeInTheDocument();
    expect(patchItemMock).not.toHaveBeenCalledWith(
      '/superadmin/users/5/permissions',
      expect.objectContaining({ permission_code: 'audit_logs.read' }),
    );

    await user.click(screen.getByRole('button', { name: 'Berish' }));
    await waitFor(() => expect(patchItemMock).toHaveBeenCalledWith(
      '/superadmin/users/5/permissions',
      { permission_code: 'audit_logs.read', granted: true, store_id: 1 },
    ));
  });

  it('GRANT holatini OFF qilish DELETE (standart holatga qaytarish) chaqiradi', async () => {
    renderPage(5);
    await screen.findByText(/sardor@binokor.uz/);
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Ruxsatlar' }));

    const grantedRow = screen.getByText('orders.payments.create').closest('tr')!;
    await user.click(within(grantedRow).getByRole('checkbox'));
    await waitFor(() => expect(deleteItemMock).toHaveBeenCalledWith(
      '/superadmin/users/5/permissions/orders.payments.create?store_id=1',
    ));
  });
});

describe('SuperadminUserDetailPage — do\'kon tanlanmagan holat', () => {
  it('0 ta do\'konga biriktirilgan foydalanuvchida ruxsat jadvali render BO\'LMAYDI', async () => {
    getItemMock.mockImplementation(async (url: string) => {
      if (url === '/superadmin/users/5') return USER;
      if (url.endsWith('/stores')) return [];
      if (url === '/superadmin/permissions') return CATALOG;
      throw new Error(`unexpected: ${url}`);
    });
    renderPage(5);
    await screen.findByText(/sardor@binokor.uz/);
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Ruxsatlar' }));
    expect(await screen.findByText('Avval do\'konga biriktiring')).toBeInTheDocument();
    expect(screen.queryByText('products.read')).not.toBeInTheDocument();
    expect(getItemMock.mock.calls.some((c) => (c[0] as string).endsWith('/5/permissions'))).toBe(false);
  });
});

describe("SuperadminUserDetailPage — o'zgartirib bo'lmaydigan ruxsatlar", () => {
  it('platform.*, units.read va shop_config.read uchun Switch taklif qilinmaydi', async () => {
    const locked = ['platform.stores.manage', 'platform.permissions.manage', 'units.read', 'shop_config.read'];
    getItemMock.mockImplementation(async (url: string) => {
      if (url === '/superadmin/users/5') return USER;
      if (url.endsWith('/stores')) return ASSIGNED_STORES;
      if (url === '/superadmin/permissions') {
        return [...CATALOG, ...locked.map((code) => ({ code, description: `Tavsif ${code}`, created_at: '' }))];
      }
      if (url.endsWith('/permissions')) return PERMISSIONS_VIEW;
      throw new Error(`unexpected: ${url}`);
    });
    renderPage(5);
    await screen.findByText(/sardor@binokor.uz/);
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Ruxsatlar' }));

    await screen.findByText('products.read');
    for (const code of locked) {
      const row = screen.getByText(code).closest('tr')!;
      expect(within(row).queryByRole('checkbox'), code).not.toBeInTheDocument();
      expect(within(row).getByText("O'zgartirib bo'lmaydi")).toBeInTheDocument();
    }
    const editable = screen.getByText('orders.create').closest('tr')!;
    expect(within(editable).getByRole('checkbox')).toBeInTheDocument();
  });
});
