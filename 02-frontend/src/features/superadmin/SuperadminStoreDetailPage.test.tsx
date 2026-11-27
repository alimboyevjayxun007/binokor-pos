/**
 * B.2 (SA-PANEL-SPEC.md) — SA-02: do'kon tafsiloti, xodim biriktirish/olib
 * tashlash, SUPERADMIN foydalanuvchi tanlov ro'yxatida YO'Qligi, PII
 * maydon YO'Qligi (salbiy tasdiq).
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlatformUser, SuperadminStoreDetail } from '@/shared/types/domain';

const STORE_DETAIL: SuperadminStoreDetail = {
  id: 7, name: 'Chilonzor filiali', legal_name: 'Binokor MChJ', inn: '123456789',
  address: 'Toshkent', phone: '+998712001455', is_active: true,
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
  employee_count: 1, active_warehouse_count: 2, last_sale_at: null,
  staff: [
    { id: 11, full_name: 'Qodirova Dilnoza', email: 'dilnoza@binokor.uz', role: 'MENEJER', is_active: true, assigned_at: '2026-02-01T00:00:00.000Z' },
  ],
};

const UNASSIGNED_USERS: PlatformUser[] = [
  { id: 20, full_name: 'Yangi Xodim', email: 'yangi@binokor.uz', role: 'SOTUVCHI', phone: null, is_active: true, created_at: '', updated_at: '' },
  { id: 21, full_name: 'Super Admin', email: 'super@binokor.uz', role: 'SUPERADMIN', phone: null, is_active: true, created_at: '', updated_at: '' },
];

const { getItemMock, getListMock, postItemMock, deleteItemMock } = vi.hoisted(() => ({
  getItemMock: vi.fn(async () => STORE_DETAIL),
  getListMock: vi.fn(async () => ({ data: UNASSIGNED_USERS, meta: { page: 1, limit: 100, total: 2, totalPages: 1 } })),
  postItemMock: vi.fn(async () => ({ id: 7, name: 'Chilonzor filiali', is_active: true, assigned_at: '2026-03-01' })),
  deleteItemMock: vi.fn(async () => undefined),
}));

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return {
    ...actual,
    getItem: getItemMock,
    getList: getListMock,
    postItem: postItemMock,
    deleteItem: deleteItemMock,
  };
});

import SuperadminStoreDetailPage from './SuperadminStoreDetailPage';

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/superadmin/stores/7']}>
        <Routes>
          <Route path="/superadmin/stores/:id" element={<SuperadminStoreDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getItemMock.mockClear();
  getListMock.mockClear();
  postItemMock.mockClear();
  deleteItemMock.mockClear();
});

describe('SuperadminStoreDetailPage', () => {
  it("do'kon va xodimlar ro'yxatini render qiladi", async () => {
    renderPage();
    expect(await screen.findByText('Qodirova Dilnoza')).toBeInTheDocument();
    expect(screen.getAllByText('Chilonzor filiali').length).toBeGreaterThan(0);
  });

  it('ko\'rsatkichlar (StatBox) blokida telefon/email-shaklidagi PII qatori YO\'Q (salbiy tasdiq)', async () => {
    // B.2 cheklovi FAQAT "Ko'rsatkichlar" (StatBox) blokiga tegishli — do'konning
    // O'ZINING telefoni/STIR'i "Do'kon ma'lumotlari" kartasida ATAYLAB
    // ko'rsatiladi (bu mijoz PII emas, spetsifikatsiya shuni talab qiladi).
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    const statBoxes = screen.getByRole('group', { name: "Ko'rsatkichlar" });
    expect(within(statBoxes).queryByText(/\+998\d{9}/)).not.toBeInTheDocument();
    expect(within(statBoxes).queryByText(/@binokor\.uz/)).not.toBeInTheDocument();
  });

  it('"Xodim biriktirish" tanlov ro\'yxatida SUPERADMIN foydalanuvchi YO\'Q', async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    const user = userEvent.setup();
    await user.click(screen.getByText('Xodim biriktirish'));
    expect(screen.queryByText(/Super Admin/)).not.toBeInTheDocument();
    expect(screen.getByText(/Yangi Xodim/)).toBeInTheDocument();
  });

  it('xodim tanlab biriktirilganda POST /superadmin/users/:id/stores {store_id} yuboradi', async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    const user = userEvent.setup();
    await user.click(screen.getByText('Xodim biriktirish'));
    await user.selectOptions(screen.getByLabelText('Foydalanuvchi'), '20');
    await user.click(screen.getByText('Biriktirish'));
    await waitFor(() => expect(postItemMock).toHaveBeenCalledWith('/superadmin/users/20/stores', { store_id: 7 }));
  });

  it('"Olib tashlash" tasdiqlangandan keyin DELETE /superadmin/users/:id/stores/:storeId yuboradi', async () => {
    renderPage();
    await screen.findByText('Qodirova Dilnoza');
    const row = screen.getByText('Qodirova Dilnoza').closest('tr');
    const user = userEvent.setup();
    await user.click(within(row!).getByLabelText('Olib tashlash'));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Olib tashlash' }));
    await waitFor(() => expect(deleteItemMock).toHaveBeenCalledWith('/superadmin/users/11/stores/7'));
  });

  it('404da "Do\'kon topilmadi" ko\'rsatadi', async () => {
    getItemMock.mockRejectedValueOnce({ isAxiosError: true, response: { status: 404 } });
    renderPage();
    expect(await screen.findByText("Do'kon topilmadi")).toBeInTheDocument();
  });
});
