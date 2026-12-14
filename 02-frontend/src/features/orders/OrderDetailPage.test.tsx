/**
 * SEC-05 (ACCEPTANCE.md, B-bo'lim) — `/orders/:id` sahifasidagi status
 * o'zgartirish / "Bekor qilish" faqat ADMIN/MENEJER uchun, "To'lov
 * qo'shish" va "Chop etish" ADMIN/MENEJER/SOTUVCHI uchun (OMBORCHI uchun
 * ikkisi ham yo'q) ko'rinishi tekshiriladi.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@/shared/types/domain';

// `useAuth` (haqiqiy do'kon) `@/shared/lib/api`ni import qiladi — shu
// sababli bu mockni `vi.hoisted` orqali yaratamiz.
// D3 (ACCEPTANCE.md, D-bo'lim izohi) -- `/orders/2` = tayinlanmagan,
// `/orders/3` = joriy OMBORCHIga (id=1) tayinlangan va hali yakunlanmagan
// (backend shu holatda customer.phone/address ni ochadi), `/orders/4` =
// allaqachon YETKAZILDI (PII yana yashirin bo'lishi kerak).
// DE-FIX band 1 (POS-02) — `/config/receipt` javobi testlar orasida
// o'zgartiriladi (masalan "sozlanmagan" holatni tekshirish uchun), shuning
// uchun o'zgaruvchan obyekt sifatida `vi.hoisted`ga chiqariladi.
const { getItemMock, patchItemMock, receiptConfigState } = vi.hoisted(() => ({
  receiptConfigState: {
    value: {
      legal_name: 'BINOKOR TEST MChJ', inn: '123456789', address: 'Toshkent, Chilonzor',
      phone: '+998901234567', fiscal_module_number: 'FM-0001',
    } as { legal_name: string; inn: string | null; address: string | null; phone: string | null; fiscal_module_number: string | null; serial_number?: string | null },
  },
  getItemMock: vi.fn(async (url: string, params?: Record<string, unknown>) => {
    if (url === '/orders/1') {
      return {
        id: 1, order_number: 'SOT-2026-000001', customer_id: 1, warehouse_id: 1, user_id: 1,
        status: 'YANGI', payment_status: 'QISMAN', subtotal: 100000, discount: 0, total_amount: 100000,
        paid_amount: 40000, note: null, created_at: '', updated_at: '', items: [], payments: [],
        delivery_status: 'TAYINLANMAGAN', delivery_user_id: null,
      };
    }
    if (url === '/orders/2') {
      return {
        id: 2, order_number: 'SOT-2026-000002', customer_id: 1, warehouse_id: 1, user_id: 1,
        status: 'YANGI', payment_status: 'TOLANMAGAN', subtotal: 50000, discount: 0, total_amount: 50000,
        paid_amount: 0, note: null, created_at: '', updated_at: '', items: [], payments: [],
        delivery_status: 'TAYINLANMAGAN', delivery_user_id: null,
        customer: { id: 1, full_name: 'Test mijoz', type: 'JISMONIY' },
      };
    }
    if (url === '/orders/3') {
      return {
        id: 3, order_number: 'SOT-2026-000003', customer_id: 1, warehouse_id: 1, user_id: 1,
        status: 'YANGI', payment_status: 'TOLANMAGAN', subtotal: 50000, discount: 0, total_amount: 50000,
        paid_amount: 0, note: null, created_at: '', updated_at: '', items: [], payments: [],
        delivery_status: 'TAYINLANDI', delivery_user_id: 1,
        delivery_user: { id: 1, full_name: 'Test' },
        customer: { id: 1, full_name: 'Test mijoz', type: 'JISMONIY', phone: '+998900000000', address: 'Chilonzor' },
      };
    }
    if (url === '/orders/4') {
      return {
        id: 4, order_number: 'SOT-2026-000004', customer_id: 1, warehouse_id: 1, user_id: 1,
        status: 'YETKAZILGAN', payment_status: 'TOLANGAN', subtotal: 50000, discount: 0, total_amount: 50000,
        paid_amount: 50000, note: null, created_at: '', updated_at: '', items: [], payments: [],
        delivery_status: 'YETKAZILDI', delivery_user_id: 1,
        delivery_user: { id: 1, full_name: 'Test' },
        customer: { id: 1, full_name: 'Test mijoz', type: 'JISMONIY' },
      };
    }
    if (url === '/orders/5') {
      return {
        id: 5, order_number: 'SOT-2026-000005', customer_id: 1, warehouse_id: 1, user_id: 1,
        status: 'YANGI', payment_status: 'TOLANGAN', subtotal: 112000, discount: 0, total_amount: 112000,
        paid_amount: 112000, note: null, created_at: '2026-01-01T10:00:00.000Z', updated_at: '',
        vat_total: 12000, fiscal_status: 'MUVAFFAQIYATLI',
        delivery_status: 'TAYINLANMAGAN', delivery_user_id: null,
        user: { id: 1, full_name: 'Kassir Test' },
        items: [{
          id: 1, order_id: 5, product_id: 1, quantity: 2, unit_price: 56000, list_price: 56000, total_price: 112000,
          vat_percent: 12, vat_amount: 12000,
          product: { id: 1, name: 'Sement M400', sku: 'SM-1', mxik_code: '12345678901234567', barcode: '4780000000012' },
        }],
        payments: [{ id: 1, order_id: 5, amount: 112000, method: 'NAQD', type: 'TOLOV', user_id: 1, paid_at: '', note: null }],
      };
    }
    // DE-FIX band 3 (RET-02/SYS-02) — kassir qo'lda narx o'zgartirgan
    // (`list_price !== unit_price`) stsenariy: ADMIN/MENEJER chizilgan
    // standart narxni ko'rishi kerak, SOTUVCHI/OMBORCHI oddiy narxni.
    if (url === '/orders/6') {
      return {
        id: 6, order_number: 'SOT-2026-000006', customer_id: 1, warehouse_id: 1, user_id: 1,
        status: 'YANGI', payment_status: 'TOLANGAN', subtotal: 100000, discount: 0, total_amount: 100000,
        paid_amount: 100000, note: null, created_at: '2026-01-02T10:00:00.000Z', updated_at: '',
        delivery_status: 'TAYINLANMAGAN', delivery_user_id: null,
        user: { id: 1, full_name: 'Kassir Test' },
        items: [{
          id: 2, order_id: 6, product_id: 2, quantity: 1, unit_price: 40000, list_price: 50000, total_price: 40000,
          product: { id: 2, name: 'Armatura 12mm', sku: 'ARM-12' },
        }],
        payments: [],
      };
    }
    // Order sold on a register (ADR-13) with a refund receipt after the sale.
    if (url === '/orders/7') {
      return {
        id: 7, order_number: 'SOT-2026-000007', customer_id: 1, warehouse_id: 1, user_id: 1,
        status: 'YANGI', payment_status: 'TOLANGAN', subtotal: 56000, discount: 0, total_amount: 56000,
        paid_amount: 56000, note: null, created_at: '2026-01-03T10:00:00.000Z', updated_at: '',
        vat_total: 6000, fiscal_status: 'MUVAFFAQIYATLI',
        delivery_status: 'TAYINLANMAGAN', delivery_user_id: null,
        cash_register_id: 7, cash_register: { id: 7, name: 'Kassa 7' },
        user: { id: 1, full_name: 'Kassir Test' }, items: [], payments: [],
      };
    }
    if (url === '/fiscal/orders/7') {
      // Newest first, as the backend returns them.
      return {
        order_id: 7,
        fiscal_status: 'MUVAFFAQIYATLI',
        receipts: [
          {
            id: 12, order_id: 7, status: 'MUVAFFAQIYATLI', fiscal_sign: 'FS-REF', qr_url: 'https://ofd.uz/r/ref',
            receipt_number: 'CHEK-REF-2', error_message: null, attempt_count: 1, created_at: '',
            receipt_type: 'REFUND', refund_of_receipt_id: 11,
          },
          {
            id: 11, order_id: 7, status: 'MUVAFFAQIYATLI', fiscal_sign: 'FS-SALE', qr_url: 'https://ofd.uz/r/sale',
            receipt_number: 'CHEK-SALE-1', error_message: null, attempt_count: 2, created_at: '',
            receipt_type: 'SALE', refund_of_receipt_id: null,
          },
          {
            id: 10, order_id: 7, status: 'XATOLIK', fiscal_sign: null, qr_url: null,
            receipt_number: null, error_message: "MXIK kodi yo'q: Sement M400", attempt_count: 1, created_at: '',
            receipt_type: 'SALE', refund_of_receipt_id: null,
          },
        ],
      };
    }
    // Cancelled fiscalized sales: 8 — refund failed, 9 — refund confirmed, 10 — no refund yet.
    const cancelled = /^\/orders\/(8|9|10)$/.exec(url);
    if (cancelled) {
      const id = Number(cancelled[1]);
      return {
        id, order_number: `SOT-2026-00000${id}`, customer_id: 1, warehouse_id: 1, user_id: 1,
        status: 'BEKOR_QILINGAN', payment_status: 'TOLANGAN', subtotal: 56000, discount: 0, total_amount: 56000,
        paid_amount: 56000, note: null, created_at: '2026-01-04T10:00:00.000Z', updated_at: '',
        vat_total: 6000, fiscal_status: 'MUVAFFAQIYATLI', cash_register_id: null, cash_register: null,
        delivery_status: 'TAYINLANMAGAN', delivery_user_id: null,
        user: { id: 1, full_name: 'Kassir Test' }, items: [], payments: [],
      };
    }
    const cancelledFiscal = /^\/fiscal\/orders\/(8|9|10)$/.exec(url);
    if (cancelledFiscal) {
      const id = Number(cancelledFiscal[1]);
      const sale = {
        id: id * 10, order_id: id, status: 'MUVAFFAQIYATLI', fiscal_sign: 'FS-S', qr_url: `https://ofd.uz/r/sale-${id}`,
        receipt_number: `CHEK-SALE-${id}`, error_message: null, attempt_count: 1, created_at: '',
        receipt_type: 'SALE', refund_of_receipt_id: null,
      };
      const refund = {
        id: id * 10 + 1, order_id: id, status: id === 9 ? 'MUVAFFAQIYATLI' : 'XATOLIK', fiscal_sign: null, qr_url: null,
        receipt_number: id === 9 ? 'CHEK-REF-9' : null, error_message: id === 9 ? null : 'Operator javob bermadi',
        attempt_count: 1, created_at: '', receipt_type: 'REFUND', refund_of_receipt_id: id * 10,
      };
      return { order_id: id, fiscal_status: 'MUVAFFAQIYATLI', receipts: id === 10 ? [sale] : [refund, sale] };
    }
    if (url === '/orders/delivery-candidates') {
      return [{ id: 1, full_name: 'Test', role: 'OMBORCHI' }, { id: 2, full_name: 'Boshqa xodim', role: 'ADMIN' }];
    }
    // E1 — POS-05: fiskal holat. `/orders/5` MUVAFFAQIYATLI stsenariysi
    // uchun maxsus javob, boshqa barcha sotuvlar uchun standart SOZLANMAGAN.
    if (url === '/fiscal/orders/5') {
      return {
        order_id: 5,
        fiscal_status: 'MUVAFFAQIYATLI',
        receipts: [{
          id: 1, order_id: 5, status: 'MUVAFFAQIYATLI', fiscal_sign: 'FS-1', qr_url: 'https://ofd.uz/r/1',
          receipt_number: 'CHEK-000001', error_message: null, attempt_count: 1, created_at: '',
          receipt_type: 'SALE', refund_of_receipt_id: null,
        }],
      };
    }
    if (url.startsWith('/fiscal/orders/')) {
      return { order_id: Number(url.split('/').pop()), fiscal_status: 'SOZLANMAGAN', receipts: [] };
    }
    // DE-FIX band 1 (POS-02) — `ReceiptPrint.tsx` endi shu endpointni har
    // doim so'raydi (`OrderDetailPage` doim `<ReceiptPrint>`ni render
    // qiladi, ekranda yashirin bo'lsa ham). Javob `receiptConfigState`
    // orqali testlar orasida o'zgartiriladi.
    if (url === '/config/receipt') {
      if (params?.cashRegisterId === 7) {
        return { ...receiptConfigState.value, fiscal_module_number: 'FM-KASSA-7', serial_number: 'ZN-KASSA-7' };
      }
      return receiptConfigState.value;
    }
    throw new Error(`kutilmagan getItem: ${url}`);
  }),
  patchItemMock: vi.fn(async () => ({})),
}));

vi.mock('@/shared/lib/api', () => ({
  getItem: getItemMock,
  getList: vi.fn(async () => ({ data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } })),
  postItem: vi.fn(),
  patchItem: patchItemMock,
  deleteItem: vi.fn(),
  apiErrorMessage: () => 'xato',
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import OrderDetailPage from './OrderDetailPage';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';

function setRole(role: UserRole) {
  useAuth.setState({
    user: { id: 1, full_name: 'Test', email: 't@binokor.uz', role, permissions: rolePermissions(role), phone: null, is_active: true, created_at: '', updated_at: '' },
    initialized: true,
  });
}

function renderPage(orderId: number | string = 1) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/orders/${orderId}`]}>
        <Routes>
          <Route path="/orders/:id" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getItemMock.mockClear();
  patchItemMock.mockClear();
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
  receiptConfigState.value = {
    legal_name: 'BINOKOR TEST MChJ', inn: '123456789', address: 'Toshkent, Chilonzor',
    phone: '+998901234567', fiscal_module_number: 'FM-0001',
  };
});

describe.each<UserRole>(['ADMIN', 'MENEJER'])('OrderDetailPage — %s', (role) => {
  it("status select, \"Bekor qilish\", \"To'lov qo'shish\" va \"Chop etish\" ko'rinadi", async () => {
    setRole(role);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'SOT-2026-000001' })).toBeInTheDocument();
    expect(screen.getByLabelText('Sotuv holati')).toBeInTheDocument();
    expect(screen.getByText('Bekor qilish')).toBeInTheDocument();
    expect(screen.getByText("To'lov qo'shish")).toBeInTheDocument();
    expect(screen.getByText('Chek (80mm)')).toBeInTheDocument();
  });
});

describe('OrderDetailPage — SOTUVCHI', () => {
  it("status/\"Bekor qilish\" KO'RINMAYDI, \"To'lov qo'shish\"/\"Chop etish\" ko'rinadi", async () => {
    setRole('SOTUVCHI');
    renderPage();

    expect(await screen.findByRole('heading', { name: 'SOT-2026-000001' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Sotuv holati')).not.toBeInTheDocument();
    expect(screen.queryByText('Bekor qilish')).not.toBeInTheDocument();
    expect(screen.getByText("To'lov qo'shish")).toBeInTheDocument();
    expect(screen.getByText('Chek (80mm)')).toBeInTheDocument();
  });
});

describe('OrderDetailPage — OMBORCHI', () => {
  it('status/"Bekor qilish"/"To\'lov qo\'shish"/"Chop etish" — HECH BIRI ko\'rinmaydi', async () => {
    setRole('OMBORCHI');
    renderPage();

    expect(await screen.findByRole('heading', { name: 'SOT-2026-000001' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Sotuv holati')).not.toBeInTheDocument();
    expect(screen.queryByText('Bekor qilish')).not.toBeInTheDocument();
    expect(screen.queryByText("To'lov qo'shish")).not.toBeInTheDocument();
    expect(screen.queryByText('Chek (80mm)')).not.toBeInTheDocument();
  });

  /**
   * UX-2-FIX (🔵 5-band) — `GET /fiscal/orders/:id` backend
   * `@Roles(ADMIN, MENEJER, SOTUVCHI)` bilan himoyalangan (OMBORCHI uchun
   * 403). Ilgari `useFiscalStatus(orderId)` rolga qaramay HAR DOIM
   * chaqirilardi — har order sahifasida OMBORCHI uchun "jim" 403.
   */
  it("OMBORCHI uchun GET /fiscal/orders/1 so'rovi UMUMAN yuborilmaydi", async () => {
    setRole('OMBORCHI');
    renderPage();

    expect(await screen.findByRole('heading', { name: 'SOT-2026-000001' })).toBeInTheDocument();
    const fiscalCalls = getItemMock.mock.calls.filter(([url]) => url === '/fiscal/orders/1');
    expect(fiscalCalls).toHaveLength(0);
  });

  it("SOTUVCHI uchun esa GET /fiscal/orders/1 so'raladi (ruxsati bor)", async () => {
    setRole('SOTUVCHI');
    renderPage();

    expect(await screen.findByRole('heading', { name: 'SOT-2026-000001' })).toBeInTheDocument();
    await vi.waitFor(() => {
      const fiscalCalls = getItemMock.mock.calls.filter(([url]) => url === '/fiscal/orders/1');
      expect(fiscalCalls.length).toBeGreaterThan(0);
    });
  });
});

/**
 * UX-2-FIX (🟡 4-band) — "Sotuv tarkibi" jadvali wrapper'siz 768px'da sahifa
 * darajasida gorizontal skroll yaratardi (`760px` jadval, `679px` konteyner).
 * `TableWrap` (`.table-wrap`, `styles/shell.css`) 768px'da skrollni shu
 * konteyner ICHIDA ushlab qoladi.
 */
describe('OrderDetailPage — UX-2-FIX band 4 (jadval overflow konteyneri)', () => {
  it('"Sotuv tarkibi" jadvali `.table-wrap` konteyner ICHIDA render qilinadi', async () => {
    setRole('ADMIN');
    renderPage();

    expect(await screen.findByRole('heading', { name: 'SOT-2026-000001' })).toBeInTheDocument();
    const table = document.querySelector('table.table');
    expect(table).toBeInTheDocument();
    expect(table?.closest('.table-wrap')).toBeInTheDocument();
  });
});

/**
 * D3 (ACCEPTANCE.md, D-bo'lim izohi) -- yetkazishga tayinlash UI'si:
 * ADMIN/MENEJER uchun yetkazuvchi tanlash + "Tayinlash"; o'ziga tayinlangan
 * va hali yakunlanmagan OMBORCHI uchun "Yetkazildi" tugmasi va (javobda
 * borligi -- backend ochgan) mijoz telefoni/manzili.
 */
describe('OrderDetailPage -- D3 yetkazishga tayinlash', () => {
  it("ADMIN uchun yetkazuvchi tanlash va \"Tayinlash\" tugmasi ko'rinadi", async () => {
    setRole('ADMIN');
    renderPage(2);

    expect(await screen.findByRole('heading', { name: 'SOT-2026-000002' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Yetkazuvchi tanlash')).toBeInTheDocument();
    expect(screen.getByText('Tayinlash')).toBeInTheDocument();
    // Tayinlanmagan -- "Yetkazildi" tugmasi yo'q (bu ADMIN ham, uning o'ziga
    // tayinlanmagan).
    expect(screen.queryByText('Yetkazildi')).not.toBeInTheDocument();
  });

  it("OMBORCHI uchun yetkazuvchi tanlash YO'Q (faqat ADMIN/MENEJER tayinlaydi)", async () => {
    setRole('OMBORCHI');
    renderPage(2);

    expect(await screen.findByRole('heading', { name: 'SOT-2026-000002' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Yetkazuvchi tanlash')).not.toBeInTheDocument();
    expect(screen.queryByText('Tayinlash')).not.toBeInTheDocument();
  });

  it("o'ziga tayinlangan va hali yakunlanmagan OMBORCHI -- mijoz telefoni/manzili va \"Yetkazildi\" tugmasi ko'rinadi", async () => {
    setRole('OMBORCHI');
    renderPage(3);

    expect(await screen.findByRole('heading', { name: 'SOT-2026-000003' })).toBeInTheDocument();
    expect(screen.getByText('+998900000000')).toBeInTheDocument();
    expect(screen.getByText('Chilonzor')).toBeInTheDocument();
    expect(screen.getByText('Yetkazildi')).toBeInTheDocument();
  });

  it('boshqa buyurtmada (o\'ziga tayinlanmagan) OMBORCHI uchun mijoz aloqasi/"Yetkazildi" YO\'Q', async () => {
    setRole('OMBORCHI');
    renderPage(2);

    expect(await screen.findByRole('heading', { name: 'SOT-2026-000002' })).toBeInTheDocument();
    expect(screen.queryByText('+998900000000')).not.toBeInTheDocument();
    expect(screen.queryByText('Yetkazildi')).not.toBeInTheDocument();
  });

  it("yetkazish yakunlangandan (YETKAZILDI) keyin \"Yetkazildi\" tugmasi yana YO'Q (idempotentlik)", async () => {
    setRole('OMBORCHI');
    renderPage(4);

    expect(await screen.findByRole('heading', { name: 'SOT-2026-000004' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yetkazildi' })).not.toBeInTheDocument();
  });

  it('"Tayinlash" bosilganda PATCH /orders/:id/delivery chaqiriladi', async () => {
    setRole('MENEJER');
    renderPage(2);

    const select = await screen.findByLabelText('Yetkazuvchi tanlash');
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(select, { target: { value: '1' } });
    fireEvent.click(screen.getByText('Tayinlash'));

    await vi.waitFor(() => {
      expect(patchItemMock).toHaveBeenCalledWith('/orders/2/delivery', { delivery_user_id: 1 });
    });
  });

  it('"Yetkazildi" bosilganda PATCH /orders/:id/delivery/complete chaqiriladi', async () => {
    setRole('OMBORCHI');
    renderPage(3);

    const button = await screen.findByText('Yetkazildi');
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.click(button);

    await vi.waitFor(() => {
      expect(patchItemMock).toHaveBeenCalledWith('/orders/3/delivery/complete');
    });
  });
});

/**
 * POS-02 (ACCEPTANCE.md, E-bo'lim) — termal chek shabloni (`ReceiptPrint.tsx`)
 * majburiy maydonlarni render qiladi. Ekranda `.receipt-print` ko'rinmaydi
 * (CSS), lekin DOMda mavjud — testda shu tufayli topiladi.
 */
describe('OrderDetailPage — POS-02 chek shabloni', () => {
  it("chek majburiy maydonlarini render qiladi: sotuv raqami, qatorlar, jami, QQS", async () => {
    setRole('ADMIN');
    renderPage(5);

    await screen.findByRole('heading', { name: 'SOT-2026-000005' });

    expect(screen.getByText('Chek №')).toBeInTheDocument();
    expect(screen.getAllByText('SOT-2026-000005').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Sement M400').length).toBeGreaterThan(0);
    expect(screen.getByText('JAMI')).toBeInTheDocument();
    expect(screen.getByText('Shu jumladan QQS')).toBeInTheDocument();
  });

  it("fiskal MUVAFFAQIYATLI bo'lsa fiskal hujjat raqami ko'rinadi, soxta QR matni YO'Q", async () => {
    setRole('ADMIN');
    renderPage(5);

    await screen.findByRole('heading', { name: 'SOT-2026-000005' });
    await vi.waitFor(() => {
      expect(screen.getAllByText('CHEK-000001').length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('FISKAL CHEK EMAS — norasmiy nusxa')).not.toBeInTheDocument();
  });

  it("fiskal MUVAFFAQIYATLI BO'LMASA — \"FISKAL CHEK EMAS\" matni (soxta/bo'sh QR chiqarilmaydi)", async () => {
    setRole('ADMIN');
    renderPage(1);

    await screen.findByRole('heading', { name: 'SOT-2026-000001' });
    await vi.waitFor(() => {
      expect(screen.getByText('FISKAL CHEK EMAS — norasmiy nusxa')).toBeInTheDocument();
    });
  });
});

/**
 * DE-FIX band 1 (D/E-bo'lim soha mutaxassisi qabul auditi, POS-02) — chekda
 * qonuniy rekvizitlar: do'konning STIR/INN va rasmiy nomi, manzili,
 * telefoni (`.env` orqali, `GET /config/receipt`), kassa/fiskal modul
 * raqami, qator darajasida QQS stavkasi, mahsulot MXIK/shtrix-kodi.
 */
describe('OrderDetailPage — DE-FIX band 1 (chek qonuniy rekvizitlari)', () => {
  it("STIR/INN, manzil, telefon, kassa/fiskal modul raqami va qator QQS stavkasi ko'rinadi", async () => {
    setRole('ADMIN');
    renderPage(5);

    await screen.findByRole('heading', { name: 'SOT-2026-000005' });
    await vi.waitFor(() => {
      expect(screen.getByText('BINOKOR TEST MChJ')).toBeInTheDocument();
    });
    expect(screen.getByText('STIR: 123456789')).toBeInTheDocument();
    expect(screen.getByText('Toshkent, Chilonzor')).toBeInTheDocument();
    expect(screen.getByText('Tel: +998901234567')).toBeInTheDocument();
    expect(screen.getByText('FM-0001')).toBeInTheDocument();
    // Qator darajasidagi QQS stavkasi (12%) — ilgari faqat umumiy summa bor edi.
    expect(screen.getByText(/QQS 12%/)).toBeInTheDocument();
  });

  it("mahsulot MXIK kodi va shtrix-kodi qator ostida ko'rinadi", async () => {
    setRole('ADMIN');
    renderPage(5);

    await screen.findByRole('heading', { name: 'SOT-2026-000005' });
    await vi.waitFor(() => {
      expect(screen.getByText(/MXIK: 12345678901234567/)).toBeInTheDocument();
    });
    expect(screen.getByText(/Shtrix-kod: 4780000000012/)).toBeInTheDocument();
  });

  it("sozlanmagan holatda (STIR/manzil/telefon/fiskal raqam bo'sh) SOXTA qiymat chiqmaydi — \"—\"/\"sozlanmagan\" ko'rsatiladi", async () => {
    receiptConfigState.value = { legal_name: 'BINOKOR', inn: null, address: null, phone: null, fiscal_module_number: null };
    setRole('ADMIN');
    renderPage(1);

    await screen.findByRole('heading', { name: 'SOT-2026-000001' });
    await vi.waitFor(() => {
      expect(screen.getByText('STIR: —')).toBeInTheDocument();
    });
    expect(screen.getByText('sozlanmagan')).toBeInTheDocument();
    // Manzil/telefon qatorlari umuman render qilinmaydi (bo'sh qiymat bilan emas).
    expect(screen.queryByText(/^Tel:/)).not.toBeInTheDocument();
  });

  it("ADR-13: kassa zavod raqami faqat berilganda chekda ko'rinadi", async () => {
    setRole('ADMIN');
    renderPage(1);
    await screen.findByRole('heading', { name: 'SOT-2026-000001' });
    await vi.waitFor(() => {
      expect(screen.getByText('FM-0001')).toBeInTheDocument();
    });
    expect(screen.queryByText('Kassa zavod raqami')).not.toBeInTheDocument();
    cleanup();

    receiptConfigState.value = { ...receiptConfigState.value, serial_number: 'ZN-777' };
    renderPage(1);
    await screen.findByRole('heading', { name: 'SOT-2026-000001' });
    expect(await screen.findByText('Kassa zavod raqami')).toBeInTheDocument();
    expect(screen.getByText('ZN-777')).toBeInTheDocument();
  });

  it("tannarx, foyda, marja va mijoz PII chekda HECH QACHON ko'rinmaydi (regress)", async () => {
    setRole('ADMIN');
    renderPage(5);

    await screen.findByRole('heading', { name: 'SOT-2026-000005' });
    await vi.waitFor(() => {
      expect(screen.getByText('BINOKOR TEST MChJ')).toBeInTheDocument();
    });
    expect(screen.queryByText(/tannarx/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/foyda/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/marja/i)).not.toBeInTheDocument();
  });
});

/**
 * DE-FIX band 3 (D/E-bo'lim soha mutaxassisi qabul auditi, RET-02/SYS-02) —
 * kassir qo'lda narx o'zgartirgan qatorda standart narx (`list_price`)
 * chizilgan holda ko'rinadi, FAQAT ADMIN/MENEJER uchun.
 */
describe('OrderDetailPage — DE-FIX band 3 (narx override ko\'rinishi)', () => {
  it("ADMIN uchun standart narx chizilgan holda va \"chegirma\" belgisi bilan ko'rinadi", async () => {
    setRole('ADMIN');
    renderPage(6);

    await screen.findByRole('heading', { name: 'SOT-2026-000006' });
    expect(screen.getByText('chegirma')).toBeInTheDocument();
  });

  it("SOTUVCHI uchun \"chegirma\" belgisi KO'RINMAYDI (faqat ADMIN/MENEJER)", async () => {
    setRole('SOTUVCHI');
    renderPage(6);

    await screen.findByRole('heading', { name: 'SOT-2026-000006' });
    expect(screen.queryByText('chegirma')).not.toBeInTheDocument();
  });

  it("narx o'zgartirilmagan qatorda (list_price === unit_price, /orders/5) \"chegirma\" belgisi YO'Q", async () => {
    setRole('ADMIN');
    renderPage(5);

    await screen.findByRole('heading', { name: 'SOT-2026-000005' });
    expect(screen.queryByText('chegirma')).not.toBeInTheDocument();
  });
});

/** POS-05 (E2 yozgan, E1 ulaydi) — fiskal holat badge va "Qayta urinish" tugmasi. */
describe('OrderDetailPage — POS-05 fiskal holat', () => {
  it("fiskal holat badge ko'rinadi (SOZLANMAGAN standart)", async () => {
    setRole('ADMIN');
    renderPage(1);

    await screen.findByRole('heading', { name: 'SOT-2026-000001' });
    await vi.waitFor(() => {
      expect(screen.getByText(/sozlanmagan/i)).toBeInTheDocument();
    });
  });

  it("MUVAFFAQIYATLI holatda \"Qayta urinish\" tugmasi KO'RINMAYDI", async () => {
    setRole('ADMIN');
    renderPage(5);

    await screen.findByRole('heading', { name: 'SOT-2026-000005' });
    await vi.waitFor(() => {
      expect(screen.getByText(/fiskal: tasdiqlangan/i)).toBeInTheDocument();
    });
    expect(screen.queryByText('Qayta urinish')).not.toBeInTheDocument();
  });

  it("OMBORCHI uchun \"Qayta urinish\" tugmasi KO'RINMAYDI (ADMIN/MENEJER/SOTUVCHI emas)", async () => {
    setRole('OMBORCHI');
    renderPage(1);

    await screen.findByRole('heading', { name: 'SOT-2026-000001' });
    await vi.waitFor(() => {
      expect(screen.getByText(/sozlanmagan/i)).toBeInTheDocument();
    });
    expect(screen.queryByText('Qayta urinish')).not.toBeInTheDocument();
  });
});

/** ADR-13 — a sale bound to a cash register; refund receipts (SALE/REFUND). */
describe('OrderDetailPage — kassa va qaytarish cheki', () => {
  const receipt = () => document.querySelector<HTMLElement>('.receipt-print')!;

  it("\"Kassa: <nom>\" ko'rinadi va chek kassa rekvizitlarini (cashRegisterId) oladi", async () => {
    setRole('ADMIN');
    renderPage(7);

    await screen.findByRole('heading', { name: 'SOT-2026-000007' });
    expect(screen.getByText('Kassa')).toBeInTheDocument();
    expect(screen.getByText('Kassa 7')).toBeInTheDocument();
    await vi.waitFor(() => {
      expect(within(receipt()).getByText('ZN-KASSA-7')).toBeInTheDocument();
    });
    expect(within(receipt()).getByText('FM-KASSA-7')).toBeInTheDocument();
    expect(getItemMock).toHaveBeenCalledWith('/config/receipt', { cashRegisterId: 7 });
  });

  it("kassasiz sotuvda \"Kassa\" qatori yo'q va cashRegisterId yuborilmaydi", async () => {
    setRole('ADMIN');
    renderPage(5);

    await screen.findByRole('heading', { name: 'SOT-2026-000005' });
    await vi.waitFor(() => {
      expect(screen.getByText('FM-0001')).toBeInTheDocument();
    });
    expect(screen.queryByText('Kassa')).not.toBeInTheDocument();
    expect(getItemMock.mock.calls.filter(([url]) => url === '/config/receipt').every(([, p]) => p === undefined)).toBe(true);
  });

  it("chek QR/fiskal raqamni so'nggi MUVAFFAQIYATLI SOTUV chekidan oladi, qaytarish chekidan emas", async () => {
    setRole('ADMIN');
    renderPage(7);

    await screen.findByRole('heading', { name: 'SOT-2026-000007' });
    await vi.waitFor(() => {
      expect(within(receipt()).getByText('Fiskal chek: CHEK-SALE-1')).toBeInTheDocument();
    });
    expect(within(receipt()).getByText('https://ofd.uz/r/sale')).toBeInTheDocument();
    expect(within(receipt()).queryByText(/CHEK-REF-2/)).not.toBeInTheDocument();
    expect(within(receipt()).queryByText('https://ofd.uz/r/ref')).not.toBeInTheDocument();
  });

  it("fiskal bo'limida \"Sotuv cheki\" va \"Qaytarish cheki\" yorliqlari, MENEJER xato matnini ko'radi", async () => {
    setRole('MENEJER');
    renderPage(7);

    await screen.findByRole('heading', { name: 'SOT-2026-000007' });
    expect(await screen.findByText('Qaytarish cheki')).toBeInTheDocument();
    expect(screen.getAllByText('Sotuv cheki')).toHaveLength(2);
    expect(screen.getByText('CHEK-REF-2')).toBeInTheDocument();
    expect(screen.getByText("MXIK kodi yo'q: Sement M400")).toBeInTheDocument();
  });
});

/** ADR-14 — a cancelled fiscalized sale needs a REFUND receipt. */
describe('OrderDetailPage — bekor qilingan fiskal sotuv', () => {
  const receipt = () => document.querySelector<HTMLElement>('.receipt-print')!;

  it.each([8, 10])("qaytarish cheki tasdiqlanmagan (/orders/%i): \"Qaytarish chekini qayta yuborish\" ko'rinadi", async (id) => {
    setRole('ADMIN');
    renderPage(id);

    await screen.findByRole('heading', { name: `SOT-2026-00000${id}` });
    expect(await screen.findByRole('button', { name: 'Qaytarish chekini qayta yuborish' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Qayta urinish' })).not.toBeInTheDocument();
  });

  it("qaytarish cheki tasdiqlangan bo'lsa qayta yuborish tugmasi yo'q", async () => {
    setRole('ADMIN');
    renderPage(9);

    await screen.findByRole('heading', { name: 'SOT-2026-000009' });
    await screen.findByText('Qaytarish cheki');
    expect(screen.queryByRole('button', { name: 'Qaytarish chekini qayta yuborish' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Qayta urinish' })).not.toBeInTheDocument();
  });

  it('OMBORCHI uchun qayta yuborish tugmasi yo\'q', async () => {
    setRole('OMBORCHI');
    renderPage(8);

    await screen.findByRole('heading', { name: 'SOT-2026-000008' });
    expect(screen.queryByRole('button', { name: 'Qaytarish chekini qayta yuborish' })).not.toBeInTheDocument();
  });

  it("chop etiladigan chek \"BEKOR QILINGAN\" belgisi va qaytarish cheki raqamini chiqaradi, QR'siz", async () => {
    setRole('ADMIN');
    renderPage(9);

    await screen.findByRole('heading', { name: 'SOT-2026-000009' });
    await vi.waitFor(() => {
      expect(within(receipt()).getByText('Qaytarish cheki: №CHEK-REF-9')).toBeInTheDocument();
    });
    expect(within(receipt()).getAllByText(/BEKOR QILINGAN/).length).toBeGreaterThan(0);
    expect(within(receipt()).queryByText('https://ofd.uz/r/sale-9')).not.toBeInTheDocument();
    expect(within(receipt()).queryByText('FISKAL CHEK EMAS — norasmiy nusxa')).not.toBeInTheDocument();
  });

  it("qaytarish cheki tasdiqlanmagan bekor sotuv chekida qaytarish raqami yo'q, lekin BEKOR QILINGAN bor", async () => {
    setRole('ADMIN');
    renderPage(8);

    await screen.findByRole('heading', { name: 'SOT-2026-000008' });
    await vi.waitFor(() => {
      expect(within(receipt()).getAllByText(/BEKOR QILINGAN/).length).toBeGreaterThan(0);
    });
    expect(within(receipt()).queryByText(/Qaytarish cheki: №/)).not.toBeInTheDocument();
    expect(within(receipt()).queryByText('https://ofd.uz/r/sale-8')).not.toBeInTheDocument();
  });
});
