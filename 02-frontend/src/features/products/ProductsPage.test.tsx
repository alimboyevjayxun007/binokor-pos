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
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCsv } from '@/shared/lib/csv';
import type { Product, UserRole } from '@/shared/types/domain';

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
const { getListMock } = vi.hoisted(() => ({
  getListMock: vi.fn(async (url: string) => {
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

import ProductsPage, { buildProductCsv } from './ProductsPage';
import { useAuth } from '@/features/auth/auth.store';

function setRole(role: UserRole) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ProductsPage />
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
