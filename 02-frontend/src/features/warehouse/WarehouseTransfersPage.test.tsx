/**
 * RET-06 (ACCEPTANCE.md, D-bo'lim) — "Yangi ko'chirish" tugmasi va
 * qabul/bekor qilish amallari ADMIN/MENEJER/OMBORCHI uchun ko'rinadi,
 * SOTUVCHI uchun butunlay yo'q (backend @Roles bilan bir xil matritsa —
 * `MovementsPage.test.tsx`dagi SEC-05 naqshiga o'xshash).
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@/shared/types/domain';

const { getListMock } = vi.hoisted(() => ({
  getListMock: vi.fn(async (url: string) => {
    if (url === '/warehouse-transfers') {
      return {
        data: [{
          id: 1, from_warehouse_id: 1, to_warehouse_id: 2, status: 'YUBORILDI',
          sent_by: 1, received_by: null, sent_at: '2026-11-01T10:00:00.000Z', received_at: null,
          note: null, from_warehouse: { id: 1, name: 'Markaziy ombor' }, to_warehouse: { id: 2, name: 'Filial' },
          sender: { id: 1, full_name: 'Omborchi' }, receiver: null,
        }],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      };
    }
    return { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } };
  }),
}));

vi.mock('@/shared/lib/api', () => ({
  getList: getListMock,
  getItem: vi.fn(),
  postItem: vi.fn(),
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import WarehouseTransfersPage from './WarehouseTransfersPage';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';

function setRole(role: UserRole) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, permissions: rolePermissions(role), phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <WarehouseTransfersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockClear();
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe.each<UserRole>(['ADMIN', 'MENEJER', 'OMBORCHI'])('WarehouseTransfersPage — %s (ombor huquqi bor)', (role) => {
  it('"Yangi ko\'chirish" va "Qabul qilish"/"Bekor qilish" ko\'rinadi', async () => {
    setRole(role);
    renderPage();

    expect(await screen.findByText("Hujjatlar jurnali")).toBeInTheDocument();
    expect(screen.getByText("Yangi ko'chirish")).toBeInTheDocument();
    expect(await screen.findByText('Qabul qilish')).toBeInTheDocument();
    expect(screen.getByText('Bekor qilish')).toBeInTheDocument();
  });
});

describe("WarehouseTransfersPage — SOTUVCHI (ombor huquqi yo'q)", () => {
  it('"Yangi ko\'chirish" va "Qabul qilish"/"Bekor qilish" KO\'RINMAYDI', async () => {
    setRole('SOTUVCHI');
    renderPage();

    expect(await screen.findByText("Hujjatlar jurnali")).toBeInTheDocument();
    expect(screen.queryByText("Yangi ko'chirish")).not.toBeInTheDocument();
    expect(screen.queryByText('Qabul qilish')).not.toBeInTheDocument();
    expect(screen.queryByText('Bekor qilish')).not.toBeInTheDocument();
  });
});
