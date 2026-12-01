/**
 * RET-05 (ACCEPTANCE.md, D-bo'lim) — ta'minotchi tafsiloti: qarz (`debt`)
 * ko'rsatiladi, "Yangi faktura" doim, "To'lov qilish" faqat qarz > 0
 * bo'lganda ko'rinadi.
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getItemMock } = vi.hoisted(() => ({
  getItemMock: vi.fn(async (url: string): Promise<any> => {
    if (url === '/suppliers/1') {
      return {
        id: 1, name: "Qizilqum Sement AJ", contact_person: 'Rahmonov Ulug\'bek', phone: '+998712001455',
        email: 'info@qizilqumsement.uz', address: 'Navoiy', inn: '201456783', is_active: true,
        created_at: '', product_count: 3, debt: 600000,
      };
    }
    if (url === '/suppliers/1/statement') {
      return {
        supplier: { id: 1, name: 'Qizilqum Sement AJ' }, from: null, to: null,
        opening_balance: 0, lines: [], closing_balance: 600000,
      };
    }
    throw new Error(`kutilmagan getItem: ${url}`);
  }),
}));

vi.mock('@/shared/lib/api', () => ({
  getItem: getItemMock,
  getList: vi.fn(async () => ({ data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } })),
  postItem: vi.fn(),
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import SupplierDetailPage from './SupplierDetailPage';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';

function renderPage() {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role: 'ADMIN', permissions: rolePermissions('ADMIN'), phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/suppliers/1']}>
        <Routes>
          <Route path="/suppliers/:id" element={<SupplierDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getItemMock.mockClear();
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe('SupplierDetailPage', () => {
  it("qarz ko'rsatiladi va qarz > 0 bo'lsa \"To'lov qilish\" ko'rinadi", async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Qizilqum Sement AJ' })).toBeInTheDocument();
    expect(screen.getAllByText((content) => content.replace(/\s/g, ' ').includes('600 000')).length).toBeGreaterThan(0);
    expect(screen.getByText("Yangi faktura")).toBeInTheDocument();
    expect(screen.getByText("To'lov qilish")).toBeInTheDocument();
  });

  it('qarz 0 bo\'lsa "To\'lov qilish" KO\'RINMAYDI', async () => {
    getItemMock.mockImplementation(async (url: string) => {
      if (url === '/suppliers/1') {
        return {
          id: 1, name: 'Qarzsiz Ta\'minotchi', contact_person: null, phone: null,
          email: null, address: null, inn: null,
          is_active: true, created_at: '', product_count: 0, debt: 0,
        };
      }
      if (url === '/suppliers/1/statement') {
        return { supplier: { id: 1, name: 'Qarzsiz Ta\'minotchi' }, from: null, to: null, opening_balance: 0, lines: [], closing_balance: 0 };
      }
      throw new Error(`kutilmagan getItem: ${url}`);
    });
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Qarzsiz Ta\'minotchi' })).toBeInTheDocument();
    expect(screen.queryByText("To'lov qilish")).not.toBeInTheDocument();
    expect(screen.getByText("Yangi faktura")).toBeInTheDocument();
  });
});
