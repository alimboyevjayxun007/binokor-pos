/**
 * RET-07 (ACCEPTANCE.md, D-bo'lim) — `KORREKSIYA` tanlanganida "Ayirish"/
 * "Qo'shish" yo'nalish tanlovi ko'rinadi, standart holat "Ayirish" (eski
 * xatti-harakat, regress yo'q), "Qo'shish" tanlansa `POST /stock-movements`
 * tanasida `is_increase: true` yuboriladi.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getListMock, postItemMock } = vi.hoisted(() => ({
  getListMock: vi.fn(async (url: string) => {
    if (url === '/warehouses') {
      return {
        data: [{ id: 1, name: 'Markaziy ombor', address: null, manager_id: null, is_active: true, created_at: '' }],
        meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
      };
    }
    if (url === '/products') {
      return {
        data: [{
          id: 1, sku: 'SM-001', name: 'Sement M400', category_id: 1, unit_id: 1, supplier_id: null,
          purchase_price: 1000, sale_price: 2000, min_stock: 5, description: null, image_url: null,
          is_active: true, created_at: '', updated_at: '', unit: { id: 1, name: 'Qop', short_name: 'qop' },
        }],
        meta: { page: 1, limit: 200, total: 1, totalPages: 1 },
      };
    }
    if (url === '/stock') {
      return {
        data: [{
          product_id: 1, sku: 'SM-001', name: 'Sement M400', unit: 'qop', min_stock: 5,
          per_warehouse: [{ warehouse_id: 1, warehouse_name: 'Markaziy ombor', quantity: 50 }],
          total: 50, level: 'YETARLI', value: 50000,
        }],
        meta: { page: 1, limit: 1, total: 1, totalPages: 1 },
      };
    }
    throw new Error(`kutilmagan getList: ${url}`);
  }),
  postItemMock: vi.fn(async (_url: string, _body?: unknown) => ({})),
}));

vi.mock('@/shared/lib/api', () => ({
  getList: getListMock,
  getItem: vi.fn(),
  postItem: postItemMock,
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import { NewMovementForm } from './NewMovementForm';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';

function renderForm() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <NewMovementForm type="KORREKSIYA" onTypeChange={() => {}} />
    </QueryClientProvider>,
  );
}

async function selectWarehouseAndProduct() {
  // Variantlar yuklanishini kutamiz — aks holda `value` hali mavjud
  // bo'lmagan `<option>`ga o'rnatilib, standart (0) qiymatga qaytib ketadi.
  await screen.findByText('Markaziy ombor');
  await screen.findByText('Sement M400');

  const comboboxes = screen.getAllByRole('combobox');
  // JSX tartibi: Ombor, Mahsulot.
  fireEvent.change(comboboxes[0]!, { target: { value: '1' } });
  fireEvent.change(comboboxes[1]!, { target: { value: '1' } });
  await waitFor(() => expect(screen.getByText(/Joriy qoldiq/)).toBeInTheDocument());
}

beforeEach(() => {
  getListMock.mockClear();
  postItemMock.mockClear();
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role: 'OMBORCHI', permissions: rolePermissions('OMBORCHI'), phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe("NewMovementForm — RET-07 (KORREKSIYA yo'nalishi)", () => {
  it('standart holat "Ayirish" — qoldiq kamayadi (eski xatti-harakat, regress yo\'q)', async () => {
    renderForm();
    expect(screen.getByText('Ayirish (kam chiqdi)')).toBeInTheDocument();
    expect(screen.getByText("Qo'shish (ortiqcha chiqdi)")).toBeInTheDocument();

    await selectWarehouseAndProduct();
    const inputs = screen.getAllByRole('spinbutton');
    // OMBORCHI: faqat Miqdor (narx maydoni yo'q).
    fireEvent.change(inputs[0]!, { target: { value: '10' } });

    await waitFor(() => expect(screen.getByText(/amaldan keyin/)).toBeInTheDocument());
    expect(screen.getByText(/40\s*qop/)).toBeInTheDocument();
  });

  it('"Qo\'shish" tanlansa qoldiq ortadi va POST tanasida is_increase=true yuboriladi', async () => {
    renderForm();
    await selectWarehouseAndProduct();

    const inputs = screen.getAllByRole('spinbutton');
    fireEvent.change(inputs[0]!, { target: { value: '10' } });

    fireEvent.click(screen.getByText("Qo'shish (ortiqcha chiqdi)"));
    await waitFor(() => expect(screen.getByText(/60\s*qop/)).toBeInTheDocument());

    fireEvent.click(screen.getByText('Korreksiyani saqlash'));

    await waitFor(() => expect(postItemMock).toHaveBeenCalledTimes(1));
    const [url, body] = postItemMock.mock.calls[0]!;
    expect(url).toBe('/stock-movements');
    expect(body).toMatchObject({ type: 'KORREKSIYA', quantity: 10, is_increase: true });
    expect(body).not.toHaveProperty('unit_price');
  });

  it('OMBORCHI narx va summani ko\'rmaydi, ADMIN ko\'radi (ADR-12)', async () => {
    renderForm();
    await selectWarehouseAndProduct();
    expect(screen.queryByText('Birlik narxi')).not.toBeInTheDocument();
    expect(screen.queryByText('Jami summa')).not.toBeInTheDocument();
    expect(screen.getAllByRole('spinbutton')).toHaveLength(1);
  });

  it('ADMIN narx maydoni va jami summani ko\'radi', async () => {
    useAuth.setState({
      user: { id: 2, full_name: 'Admin', email: 'a@binokor.uz', role: 'ADMIN', permissions: rolePermissions('ADMIN'), phone: null, is_active: true, created_at: '', updated_at: '' },
      initialized: true,
    });
    renderForm();
    await selectWarehouseAndProduct();
    expect(screen.getAllByText('Birlik narxi').length).toBeGreaterThan(0);
    expect(screen.getByText('Jami summa')).toBeInTheDocument();
  });
});
