/**
 * A.1 (SA-PANEL-SPEC.md) — SuperadminLayout: sidebar 4(+1) havola render
 * bo'ladi, do'kon-skopli so'rov (`/products`, `/customers`, `/orders`,
 * `/products/low-stock`) HECH QACHON chaqirilmaydi — SA-09ning frontend
 * tomoni, `AppLayout.test.tsx` bilan BIR XIL "mock chaqiruvlari bo'sh"
 * tekshiruv uslubi.
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/features/auth/auth.store', () => ({
  useAuth: (selector: (s: { user: unknown; logout: () => Promise<void> }) => unknown) =>
    selector({
      user: { id: 1, full_name: 'Super Admin', role: 'SUPERADMIN', email: 'super@binokor.uz' },
      logout: vi.fn().mockResolvedValue(undefined),
    }),
}));

const getListMock = vi.fn();
const getItemMock = vi.fn();

vi.mock('@/shared/lib/api', () => ({
  getList: getListMock,
  getItem: getItemMock,
  postItem: vi.fn(),
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

async function renderLayout() {
  const { SuperadminLayout } = await import('./SuperadminLayout');
  render(
    <MemoryRouter initialEntries={['/superadmin/stores']}>
      <Routes>
        <Route path="/superadmin" element={<SuperadminLayout />}>
          <Route path="stores" element={<div>Sahifa tarkibi</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('SuperadminLayout', () => {
  it("sidebar'da 4 asosiy havola + Maxfiylik siyosati ko'rinadi", async () => {
    await renderLayout();
    expect(screen.getByText('Boshqaruv paneli')).toBeInTheDocument();
    expect(screen.getByText("Do'konlar")).toBeInTheDocument();
    expect(screen.getByText('Foydalanuvchilar')).toBeInTheDocument();
    expect(screen.getByText("Audit (barcha do'konlar)")).toBeInTheDocument();
    expect(screen.getByText('Maxfiylik siyosati')).toBeInTheDocument();
  });

  it("do'kon-skopli so'rovlar UMUMAN chaqirilmaydi (SA-09, struktura darajasida)", async () => {
    await renderLayout();
    expect(screen.getByText('Sahifa tarkibi')).toBeInTheDocument();
    expect(getListMock).not.toHaveBeenCalled();
    expect(getItemMock).not.toHaveBeenCalled();
  });

  it("qidiruv maydoni va 'kam qoldiq' bildirishnomasi YO'Q (SA-09 — bu narsalar do'kon ichida, SUPERADMIN uchun ma'nosiz)", async () => {
    await renderLayout();
    expect(screen.queryByLabelText('Qidirish')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Bildirishnomalar')).not.toBeInTheDocument();
  });
});
