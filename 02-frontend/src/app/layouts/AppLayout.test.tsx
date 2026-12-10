/**
 * AppLayout — topbar qidiruv, bildirishnoma va yordam tugmalari endi haqiqiy
 * funksiyaga ulangan (BASELINE.md 5.4-bo'limda "vizual-stub" deb topilgan
 * uchta joy). Bu testlar har biri ishlayotganini tekshiradi:
 *   - Qidiruv: `/products` (va boshqalar) ga haqiqiy so'rov yuboradi, natija ko'rsatadi.
 *   - Bildirishnoma: `/products/low-stock` dan haqiqiy ma'lumot ko'rsatadi.
 *   - Yordam: modal ochiladi/yopiladi.
 */
import { act } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions } from '@/mocks/permissions';
import type { UserRole } from '@/shared/types/domain';

const navigateMock = vi.fn();

/**
 * SEC-05 — sidebar havolalari testi (quyida) turli rollarni sinaydi, shu
 * sababli mock'langan `user` o'zgaruvchan bo'lishi kerak. `vi.hoisted` —
 * `vi.mock` fabrikasi faylning boshiga ko'tarilganda ham shu obyektga
 * xavfsiz murojaat qilish imkonini beradi.
 */
const { authState } = vi.hoisted(() => ({
  authState: {
    user: null as {
      id: number; full_name: string; role: string; email: string; permissions: string[];
    } | null,
  },
}));

/** Mirrors `GET /auth/me`: the user carries the default permissions of the role. */
function makeUser(id: number, full_name: string, role: UserRole, email: string) {
  return { id, full_name, role, email, permissions: rolePermissions(role) };
}

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigateMock };
});

vi.mock('@/features/auth/auth.store', () => ({
  useAuth: (selector: (s: { user: unknown; logout: () => Promise<void> }) => unknown) =>
    selector({
      user: authState.user,
      logout: vi.fn().mockResolvedValue(undefined),
    }),
}));

interface MockProduct {
  id: number;
  name: string;
  sku: string;
  stock_level?: 'KRITIK' | 'KAM' | 'YETARLI';
}

const lowStockProduct: MockProduct = { id: 7, name: 'Sement M400', sku: 'SKU-007', stock_level: 'KRITIK' };
const searchResultProduct: MockProduct = { id: 9, name: "G'isht to'liq", sku: 'SKU-009' };

const getListMock = vi.fn(async (url: string, params?: Record<string, unknown>) => {
  if (url === '/products/low-stock') {
    return {
      data: [lowStockProduct],
      meta: { page: 1, limit: 5, total: 3, totalPages: 1 },
    };
  }
  if (url === '/products' && params?.search) {
    return { data: [searchResultProduct], meta: { page: 1, limit: 5, total: 1, totalPages: 1 } };
  }
  return { data: [], meta: { page: 1, limit: 5, total: 0, totalPages: 1 } };
});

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

async function renderLayout() {
  const { AppLayout } = await import('./AppLayout');
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<AppLayout />}>
            <Route index element={<div>Sahifa tarkibi</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  authState.user = makeUser(1, 'Test Admin', 'ADMIN', 'admin@binokor.uz');
  getListMock.mockClear();
  navigateMock.mockClear();
});

afterEach(() => {
  vi.doUnmock('react-router-dom');
  // SEC-05 — har bir testdan keyin ADMIN'ga qaytaramiz, boshqa testlarga
  // ta'sir qilmasligi uchun.
  authState.user = makeUser(1, 'Test Admin', 'ADMIN', 'admin@binokor.uz');
});

describe('AppLayout — Bildirishnomalar (haqiqiy /products/low-stock)', () => {
  it("kritik qoldiqdagi mahsulotni ko'rsatadi va bosilganda mahsulot sahifasiga o'tadi", async () => {
    await renderLayout();
    const user = userEvent.setup();

    await waitFor(() => expect(getListMock).toHaveBeenCalledWith('/products/low-stock', { limit: 5 }));

    await user.click(screen.getByLabelText('Bildirishnomalar'));
    expect(await screen.findByText(/Sement M400/)).toBeInTheDocument();
    expect(screen.getByText(/Barcha mahsulotlarni ko'rish \(3\)/)).toBeInTheDocument();

    await user.click(screen.getByText(/Sement M400/));
    expect(navigateMock).toHaveBeenCalledWith('/products/7');
  });
});

describe("AppLayout — Qidiruv (haqiqiy /products, /customers, /orders)", () => {
  it("2+ belgi kiritilganda so'rov yuboradi va natijani ko'rsatadi", async () => {
    await renderLayout();
    const user = userEvent.setup();

    const input = screen.getByLabelText('Qidirish');
    await user.type(input, "g'isht");

    await waitFor(() => {
      expect(getListMock).toHaveBeenCalledWith('/products', { search: "g'isht", limit: 5 });
    }, { timeout: 2000 });

    expect(await screen.findByText(/G'isht to'liq/)).toBeInTheDocument();

    await user.click(screen.getByText(/G'isht to'liq/));
    expect(navigateMock).toHaveBeenCalledWith('/products/9');
  });

  it('1 belgida so\'rov yubormaydi (minimal uzunlik)', async () => {
    await renderLayout();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Qidirish'), 'a');

    await act(async () => new Promise((r) => setTimeout(r, 400)));
    expect(getListMock).not.toHaveBeenCalledWith('/products', expect.objectContaining({ search: 'a' }));
  });
});

describe('AppLayout — Yordam', () => {
  it('bosilganda yordam modalini ochadi, yopish tugmasi yopadi', async () => {
    await renderLayout();
    const user = userEvent.setup();

    expect(screen.queryByText('Yordam uchun murojaat')).not.toBeInTheDocument();

    await user.click(screen.getByLabelText('Yordam'));
    expect(screen.getByText('Yordam uchun murojaat')).toBeInTheDocument();
    expect(screen.getByText('support@binokor.uz')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Yopish'));
    await waitFor(() => expect(screen.queryByText('Yordam uchun murojaat')).not.toBeInTheDocument());
  });
});

/**
 * SEC-05 (ACCEPTANCE.md, B-bo'lim) — sidebar: "Yetkazib beruvchilar",
 * "Kategoriyalar", "Hisobotlar" ADMIN/MENEJER uchun, "Foydalanuvchilar"
 * faqat ADMIN uchun ko'rinadi; OMBORCHI/SOTUVCHI uchun to'rttasi ham yo'q.
 */
describe('AppLayout — sidebar havolalari (rol matritsasi)', () => {
  it('ADMIN — barcha boshqaruv havolalari ko\'rinadi', async () => {
    authState.user = makeUser(1, 'Admin', 'ADMIN', 'admin@binokor.uz');
    await renderLayout();

    expect(screen.getByText('Yetkazib beruvchilar')).toBeInTheDocument();
    expect(screen.getByText('Kategoriyalar')).toBeInTheDocument();
    expect(screen.getByText('Hisobotlar')).toBeInTheDocument();
    expect(screen.getByText('Foydalanuvchilar')).toBeInTheDocument();
    expect(screen.getByText('Kassa apparatlari')).toBeInTheDocument();
  });

  it('MENEJER — "Foydalanuvchilar"dan boshqa boshqaruv havolalari ko\'rinadi', async () => {
    authState.user = makeUser(2, 'Menejer', 'MENEJER', 'menejer@binokor.uz');
    await renderLayout();

    expect(screen.getByText('Yetkazib beruvchilar')).toBeInTheDocument();
    expect(screen.getByText('Kategoriyalar')).toBeInTheDocument();
    expect(screen.getByText('Hisobotlar')).toBeInTheDocument();
    expect(screen.queryByText('Foydalanuvchilar')).not.toBeInTheDocument();
    expect(screen.getByText('Kassa apparatlari')).toBeInTheDocument();
  });

  it("OMBORCHI — boshqaruv havolalarining HECH BIRI ko'rinmaydi", async () => {
    authState.user = makeUser(3, 'Omborchi', 'OMBORCHI', 'omborchi@binokor.uz');
    await renderLayout();

    expect(screen.queryByText('Yetkazib beruvchilar')).not.toBeInTheDocument();
    expect(screen.queryByText('Kategoriyalar')).not.toBeInTheDocument();
    expect(screen.queryByText('Hisobotlar')).not.toBeInTheDocument();
    expect(screen.queryByText('Foydalanuvchilar')).not.toBeInTheDocument();
    expect(screen.queryByText('Kassa apparatlari')).not.toBeInTheDocument();
    // Hammaga ochiq havolalar saqlanadi
    expect(screen.getByText('Mahsulotlar')).toBeInTheDocument();
  });

  it("SOTUVCHI — boshqaruv havolalarining HECH BIRI ko'rinmaydi", async () => {
    authState.user = makeUser(4, 'Sotuvchi', 'SOTUVCHI', 'sotuvchi@binokor.uz');
    await renderLayout();

    expect(screen.queryByText('Yetkazib beruvchilar')).not.toBeInTheDocument();
    expect(screen.queryByText('Kategoriyalar')).not.toBeInTheDocument();
    expect(screen.queryByText('Hisobotlar')).not.toBeInTheDocument();
    expect(screen.queryByText('Foydalanuvchilar')).not.toBeInTheDocument();
    // ADR-13: sellers read registers for the shift form, but get no settings page.
    expect(screen.queryByText('Kassa apparatlari')).not.toBeInTheDocument();
    expect(screen.getByText('Mahsulotlar')).toBeInTheDocument();
  });
});
