/**
 * SEC-05 (ACCEPTANCE.md, B-bo'lim) — `/warehouse/movements` dagi "Yangi
 * harakat" formasi (va "Kirim"/"Chiqim" tugmalari) ADMIN/MENEJER/OMBORCHI
 * uchun ko'rinadi, SOTUVCHI uchun butunlay yo'q.
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@/shared/types/domain';

// `useAuth` (haqiqiy do'kon) `@/shared/lib/api`ni import qiladi — shu
// sababli bu mockni `vi.hoisted` orqali yaratamiz.
const { getListMock } = vi.hoisted(() => ({
  getListMock: vi.fn(async () => ({ data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } })),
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

import MovementsPage from './MovementsPage';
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
        <MovementsPage />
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

describe.each<UserRole>(['ADMIN', 'MENEJER', 'OMBORCHI'])('MovementsPage — %s (ombor huquqi bor)', (role) => {
  it("\"Yangi harakat\" formasi va Kirim/Chiqim tugmalari ko'rinadi", async () => {
    setRole(role);
    renderPage();

    expect(await screen.findByText('Harakatlar jurnali')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Kirim' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Chiqim' }).length).toBeGreaterThan(0);
    expect(screen.getByText("Yangi harakat qo'shish")).toBeInTheDocument();
  });
});

describe("MovementsPage — SOTUVCHI (ombor huquqi yo'q)", () => {
  it('"Yangi harakat" formasi va Kirim/Chiqim tugmalari KO\'RINMAYDI', async () => {
    setRole('SOTUVCHI');
    renderPage();

    expect(await screen.findByText('Harakatlar jurnali')).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Kirim' })).toHaveLength(0);
    expect(screen.queryAllByRole('button', { name: 'Chiqim' })).toHaveLength(0);
    expect(screen.queryByText("Yangi harakat qo'shish")).not.toBeInTheDocument();
  });
});
