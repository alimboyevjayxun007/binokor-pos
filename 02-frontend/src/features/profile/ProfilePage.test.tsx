/**
 * O'RQ-547 (ACCEPTANCE.md, B-bo'lim) — "Mening ma'lumotlarimni yuklab
 * olish" tugmasi `/auth/me/export`ni chaqiradi va `password_hash`ni
 * HECH QACHON ko'rsatmaydi (chunki backend javobida bu maydon umuman yo'q).
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// `useAuth` (haqiqiy do'kon) `@/shared/lib/api`ni import qiladi — shu
// sababli bu mocklarni `vi.hoisted` orqali yaratamiz.
const { getItemMock, getListMock } = vi.hoisted(() => ({
  getItemMock: vi.fn(async (url: string) => {
    if (url === '/auth/me/export') {
      return {
        full_name: 'Test Foydalanuvchi',
        email: 'test@binokor.uz',
        phone: '+998901234567',
        role: 'SOTUVCHI',
        created_at: new Date().toISOString(),
      };
    }
    throw new Error(`kutilmagan getItem: ${url}`);
  }),
  getListMock: vi.fn(async () => ({ data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } })),
}));

vi.mock('@/shared/lib/api', () => ({
  getItem: getItemMock,
  getList: getListMock,
  postItem: vi.fn(),
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import ProfilePage from './ProfilePage';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';

function renderPage() {
  useAuth.setState({
    user: {
      id: 1, full_name: 'Test Foydalanuvchi', email: 'test@binokor.uz', role: 'SOTUVCHI', permissions: rolePermissions('SOTUVCHI'),
      phone: '+998901234567', is_active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    },
    initialized: true,
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getItemMock.mockClear();
  getListMock.mockClear();
  // jsdom `URL.createObjectURL` ni amalga oshirmaydi — `downloadCsv` buni
  // chaqiradi, shuning uchun bu yerda soxtalashtiramiz.
  URL.createObjectURL = vi.fn(() => 'blob:mock') as unknown as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe("ProfilePage — ma'lumotlarni eksport qilish (O'RQ-547)", () => {
  it('tugma bosilganda /auth/me/export chaqiriladi', async () => {
    renderPage();
    const user = userEvent.setup();

    const button = screen.getByText("Mening ma'lumotlarimni yuklab olish");
    await user.click(button);

    await waitFor(() => expect(getItemMock).toHaveBeenCalledWith('/auth/me/export'));
  });

  it("javobda password_hash hech qachon yo'q (sahifada chiqmaydi)", () => {
    renderPage();
    expect(screen.queryByText(/password_hash/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\$2b\$/)).not.toBeInTheDocument();
  });
});
