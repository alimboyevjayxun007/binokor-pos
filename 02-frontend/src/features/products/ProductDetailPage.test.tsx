/**
 * SEC-05/SEC-02 (ACCEPTANCE.md, B-bo'lim) — `/products/:id` sahifasidagi
 * "Narxlar" bloki va "Tahrirlash"/"O'chirish" tugmalari faqat ADMIN/MENEJER
 * uchun ko'rinadi. OMBORCHI/SOTUVCHI uchun backend `purchase_price`ni
 * butunlay olib tashlaydi — shu holatga ham chidamli bo'lishi tekshiriladi
 * (`NaN`/yiqilish yo'q).
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product, UserRole } from '@/shared/types/domain';

const FULL_PRODUCT: Product = {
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
};

// SEC-02 — OMBORCHI/SOTUVCHI uchun backend javobida `purchase_price` maydoni
// BUTUNLAY yo'q (boshqa agent tomonidan niqoblanadi) — bu yerda xuddi shunga
// o'xshatib, maydonni butunlay olib tashlaymiz (`undefined`, `null` emas).
const MASKED_PRODUCT = { ...FULL_PRODUCT } as Partial<Product>;
delete MASKED_PRODUCT.purchase_price;

let currentProduct: Partial<Product> = FULL_PRODUCT;

// `useAuth` (haqiqiy do'kon) `@/shared/lib/api`ni import qiladi — shu
// sababli bu mocklarni `vi.hoisted` orqali yaratamiz (`vi.mock` faylning
// boshiga ko'tariladi, oddiy `const` TDZ xatosiga olib keladi).
const { getItemMock, getListMock } = vi.hoisted(() => ({
  getItemMock: vi.fn(async (url: string) => {
    if (url === '/products/1') return currentProduct;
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

import ProductDetailPage from './ProductDetailPage';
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
      <MemoryRouter initialEntries={['/products/1']}>
        <Routes>
          <Route path="/products/:id" element={<ProductDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockClear();
  getItemMock.mockClear();
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe.each<UserRole>(['ADMIN', 'MENEJER'])('ProductDetailPage — %s', (role) => {
  it('"Narxlar" bloki, "Tahrirlash" va "O\'chirish" ko\'rinadi', async () => {
    currentProduct = FULL_PRODUCT;
    setRole(role);
    renderPage();

    expect(await screen.findByText('Narxlar')).toBeInTheDocument();
    expect(screen.getByText('Tahrirlash')).toBeInTheDocument();
    expect(screen.getByText("O'chirish")).toBeInTheDocument();
  });
});

describe.each<UserRole>(['OMBORCHI', 'SOTUVCHI'])('ProductDetailPage — %s', (role) => {
  it('"Narxlar" bloki va boshqaruv tugmalari KO\'RINMAYDI, purchase_price yo\'qligida yiqilmaydi', async () => {
    currentProduct = MASKED_PRODUCT;
    setRole(role);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Sement M400' })).toBeInTheDocument();
    expect(screen.queryByText('Narxlar')).not.toBeInTheDocument();
    expect(screen.queryByText('Tahrirlash')).not.toBeInTheDocument();
    expect(screen.queryByText("O'chirish")).not.toBeInTheDocument();
  });
});
