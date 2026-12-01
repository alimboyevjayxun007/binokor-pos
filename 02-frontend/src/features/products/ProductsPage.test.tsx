/**
 * SEC-05 (ACCEPTANCE.md, B-bo'lim) — `/products` sahifasidagi "Yangi
 * mahsulot"/"Tahrirlash"/"O'chirish" faqat ADMIN/MENEJER uchun ko'rinishi,
 * OMBORCHI/SOTUVCHI uchun butunlay yo'q bo'lishi kerak. Shuningdek CSV
 * eksportida "Kelish narxi" ustuni faqat ADMIN/MENEJER uchun bor.
 *
 * Rol haqiqiy `useAuth` (zustand) do'konida o'rnatiladi — `isManager`
 * yordamchisi HAQIQIY ishlatiladi, mock qilinmaydi (SEC-05 "render
 * vaqtida useAuth'dan o'qiladi" talabini aynan shu tarzda tekshiramiz).
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCsv } from '@/shared/lib/csv';
import type { Product, UserRole } from '@/shared/types/domain';

/** `getList(url, params)` ikkinchi argumentidan testga kerak bo'ladigan qismi. */
type MockListParams = { page?: number; limit?: number };

const SAMPLE_PRODUCT: Product = {
  id: 1,
  sku: 'SKU-1',
  name: 'Sement M400',
  category_id: 1,
  unit_id: 1,
  supplier_id: null,
  purchase_price: 40000,
  sale_price: 55000,
  min_stock: 10,
  description: null,
  image_url: null,
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  total_stock: 100,
  stock_level: 'YETARLI',
};

// `useAuth` (haqiqiy do'kon) `@/shared/lib/api`ni import qiladi — shu
// sababli bu mockni real `getListMock`gacha ishlatish uchun `vi.hoisted`
// shart (`vi.mock` faylning boshiga ko'tariladi, oddiy `const` esa TDZ
// xatosiga olib keladi).
const { getListMock } = vi.hoisted(() => {
  /** Mock javobining shakli — testlar uni `mockImplementation` bilan almashtiradi. */
  type MockListResponse = {
    data: unknown[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  };
  return {
  getListMock: vi.fn(async (url: string, _params?: MockListParams): Promise<MockListResponse> => {
    if (url === '/products') {
      return {
        data: [{
          id: 1, sku: 'SKU-1', name: 'Sement M400', category_id: 1, unit_id: 1, supplier_id: null,
          purchase_price: 40000, sale_price: 55000, min_stock: 10, description: null, image_url: null,
          is_active: true, created_at: '', updated_at: '', total_stock: 100, stock_level: 'YETARLI',
        }],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      };
    }
    return { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } };
  }),
  };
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

import ProductsPage from './ProductsPage';
import { buildProductCsv } from './products.csv';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';

function setRole(role: UserRole) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, permissions: rolePermissions(role), phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

/** Joriy URL query qismini DOM ga chiqaradi — URL holatini tekshirish uchun. */
function LocationProbe() {
  return <span data-testid="location-search">{useLocation().search}</span>;
}

function renderPage(initialEntry = '/products') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ProductsPage />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

beforeEach(() => {
  getListMock.mockClear();
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe.each<UserRole>(['ADMIN', 'MENEJER'])('ProductsPage — %s (boshqaruv huquqi bor)', (role) => {
  it('"Yangi mahsulot" tugmasi va qator amallari ko\'rinadi', async () => {
    setRole(role);
    renderPage();

    expect(await screen.findByText('Sement M400')).toBeInTheDocument();
    expect(screen.getByText('Yangi mahsulot')).toBeInTheDocument();
    expect(screen.getByLabelText('Tahrirlash')).toBeInTheDocument();
    expect(screen.getByLabelText("O'chirish")).toBeInTheDocument();
  });
});

describe.each<UserRole>(['OMBORCHI', 'SOTUVCHI'])('ProductsPage — %s (boshqaruv huquqi yo\'q)', (role) => {
  it('"Yangi mahsulot" tugmasi va qator amallari KO\'RINMAYDI', async () => {
    setRole(role);
    renderPage();

    expect(await screen.findByText('Sement M400')).toBeInTheDocument();
    expect(screen.queryByText('Yangi mahsulot')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Tahrirlash')).not.toBeInTheDocument();
    expect(screen.queryByLabelText("O'chirish")).not.toBeInTheDocument();
    // Ko'rish imkoniyati saqlanadi
    expect(screen.getByLabelText("Ko'rish")).toBeInTheDocument();
  });
});

describe('ProductsPage — CSV eksporti ustunlari (SEC-02/SEC-05)', () => {
  it('ADMIN/MENEJER uchun "Kelish narxi" ustuni bor', () => {
    const csv = buildCsv([SAMPLE_PRODUCT], buildProductCsv(true));
    expect(csv).toContain('Kelish narxi');
  });

  it("OMBORCHI/SOTUVCHI uchun 'Kelish narxi' ustuni YO'Q", () => {
    const csv = buildCsv([SAMPLE_PRODUCT], buildProductCsv(false));
    expect(csv).not.toContain('Kelish narxi');
  });
});

/**
 * NUQSON (sahifalash) — oxirgi sahifadagi mahsulotlar o'chirilgach (yoki
 * boshqa xodim o'chirgach) `totalPages` kamayadi, `page` esa eskisicha
 * qolardi: server bo'sh ro'yxat qaytarib, jadval "Mahsulot topilmadi"
 * holatiga tushardi va sahifalash "5 tadan 21-5 ko'rsatilmoqda" degan
 * mantiqsiz matnni chiqarardi.
 */
describe('ProductsPage — sahifalash chegarasi', () => {
  /** Serverni taqlid qiladi: `total` o'zgarsa, sahifalar soni ham o'zgaradi. */
  function mockServer(getTotal: () => number) {
    getListMock.mockImplementation(async (url: string, params?: MockListParams) => {
      if (url !== '/products') return { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } };
      const total = getTotal();
      const page = Number(params?.page ?? 1);
      const limit = Number(params?.limit ?? 10);
      const all = Array.from({ length: total }, (_, i) => ({
        ...SAMPLE_PRODUCT, id: i + 1, sku: `SKU-${i + 1}`, name: `Mahsulot ${i + 1}`,
      }));
      return {
        data: all.slice((page - 1) * limit, page * limit),
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    });
  }

  it("sahifa raqami URL dan o'qiladi (ortga qaytganda holat tiklanadi)", async () => {
    mockServer(() => 25);
    setRole('ADMIN');
    renderPage('/products?page=3');

    // Tuzatishgacha: `page` `useState(1)` da edi — URL dagi `?page=3` e'tiborsiz
    // qolib, ro'yxat doim 1-sahifadan ochilardi.
    expect(await screen.findByText('Mahsulot 21')).toBeInTheDocument();
    expect(screen.getByText(/25 tadan 21–25 ko'rsatilmoqda/)).toBeInTheDocument();
  });

  it('sahifa almashganda URL yangilanadi, filtr esa sahifani 1 ga qaytaradi', async () => {
    mockServer(() => 25);
    setRole('ADMIN');
    renderPage();

    expect(await screen.findByText('Mahsulot 1')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '2' }));
    await waitFor(() => {
      expect(screen.getByTestId('location-search')).toHaveTextContent('page=2');
    });

    // Filtr o'zgarsa — `page` URL dan olib tashlanadi (1-sahifa)
    await userEvent.type(screen.getByLabelText(/qidirish/i), 'sement');
    await waitFor(() => {
      expect(screen.getByTestId('location-search')).toHaveTextContent('search=sement');
    });
    expect(screen.getByTestId('location-search')).not.toHaveTextContent('page=2');
  });

  it("ro'yxat qisqarsa, mavjud oxirgi sahifaga qaytariladi (bo'sh jadval qolmaydi)", async () => {
    let total = 25; // 3 sahifa
    mockServer(() => total);
    setRole('ADMIN');
    const queryClient = renderPage();

    expect(await screen.findByText('Mahsulot 1')).toBeInTheDocument();

    // 3-sahifaga o'tamiz
    await userEvent.click(screen.getByRole('button', { name: '3' }));
    expect(await screen.findByText('Mahsulot 21')).toBeInTheDocument();

    // Serverda mahsulotlar 5 taga tushdi → endi bitta sahifa qoldi
    total = 5;
    await queryClient.invalidateQueries({ queryKey: ['products'] });

    // Tuzatishgacha: jadval bo'sh + "Mahsulot topilmadi" ko'rinardi
    expect(await screen.findByText('Mahsulot 1')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Mahsulot topilmadi')).not.toBeInTheDocument();
    });
    expect(screen.getByText(/5 tadan 1–5 ko'rsatilmoqda/)).toBeInTheDocument();
  });
});
