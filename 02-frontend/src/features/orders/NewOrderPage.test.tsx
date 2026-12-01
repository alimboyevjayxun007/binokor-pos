/**
 * DAT-04 (ACCEPTANCE.md, C-bo'lim) — ilgari `NewOrderPage.tsx`da alohida
 * `GET /stock?limit=200` so'rovi bo'lgani uchun 2000+ SKUli do'konda
 * 201-mahsulotdan boshlab qoldiq "0" ko'rinib qolardi (mavjud tovar
 * sotilmay qolardi). Endi qoldiq (`warehouse_stock`) bevosita
 * `GET /products?warehouseId=<id>` javobida keladi — bu test 250+
 * mahsulotli mock bilan 201-mahsulotning (indeks bo'yicha 200-dan keyingi)
 * qoldig'i TO'G'RI ko'rsatilishini va ombor almashtirilganda qoldiq QAYTA
 * so'ralishini tekshiradi.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@/shared/types/domain';

const TOTAL_PRODUCTS = 250;
/** 201-mahsulot (id=201) — 200 ta limit bilan HECH QACHON yetib bo'lmaydigan joy. */
const TARGET_ID = 201;
/** RET-01/RET-02 — ko'p o'lchov birligi (tonna/qop) + narx toifalari sinovi uchun alohida mahsulot. */
const RET0102_PRODUCT_ID = 9001;
const RET0102_BASE_UNIT_ID = 6; // tonna
const RET0102_BAG_UNIT_ID = 5; // qop, 1 qop = 0.05 tonna

const RET0102_PRODUCT = {
  id: RET0102_PRODUCT_ID,
  sku: 'SKU-CEMENT-RET0102',
  name: 'RET0102 Sement',
  category_id: 1,
  unit_id: RET0102_BASE_UNIT_ID,
  base_unit_id: RET0102_BASE_UNIT_ID,
  supplier_id: null,
  purchase_price: 400_000,
  sale_price: 500_000,
  min_stock: 0,
  description: null,
  image_url: null,
  is_active: true,
  created_at: '',
  updated_at: '',
  unit: { id: RET0102_BASE_UNIT_ID, name: 'tonna', short_name: 't' },
  units: [
    { id: RET0102_BASE_UNIT_ID, name: 'tonna', short_name: 't', factor_to_base: 1 },
    { id: RET0102_BAG_UNIT_ID, name: 'qop', short_name: 'qop', factor_to_base: 0.05 },
  ],
  prices: { CHAKANA: 500_000, ULGURJI: 440_000 },
};

/** Ombor bo'yicha qoldiqlar — faqat TARGET_ID uchun berilgan, qolganlari 0. */
const STOCK_BY_WAREHOUSE: Record<number, Record<number, number>> = {
  1: { [TARGET_ID]: 37, [RET0102_PRODUCT_ID]: 100 },
  2: { [TARGET_ID]: 0 },
};

function buildProduct(id: number) {
  return {
    id,
    sku: `SKU-${id}`,
    name: `Mahsulot ${id}`,
    category_id: 1,
    unit_id: 1,
    supplier_id: null,
    purchase_price: 1000,
    sale_price: 2000,
    min_stock: 5,
    description: null,
    image_url: null,
    is_active: true,
    created_at: '',
    updated_at: '',
    unit: { id: 1, name: 'Dona', short_name: 'dona' },
  };
}

const ALL_PRODUCTS = [...Array.from({ length: TOTAL_PRODUCTS }, (_, i) => buildProduct(i + 1)), RET0102_PRODUCT];

/** POS-01 — shtrix-kod bo'yicha skaner-detektsiya sinovi uchun mahsulot. */
const BARCODE_PRODUCT_ID = 9002;
const BARCODE_VALUE = '47801234567890';
const BARCODE_PRODUCT = {
  ...buildProduct(BARCODE_PRODUCT_ID),
  name: 'Shtrix-kodli mahsulot',
  sku: 'SKU-BARCODE',
  barcode: BARCODE_VALUE,
};

// `useAuth`/`NewOrderPage` `@/shared/lib/api`ni import qiladi — shu sababli
// mock `vi.hoisted` orqali (fayl boshiga ko'tariladigan `vi.mock`dan oldin
// kerak bo'lgani uchun).
const { getListMock, postItemMock, getItemMock } = vi.hoisted(() => ({
  getListMock: vi.fn(async (url: string, params?: Record<string, unknown>) => {
    if (url === '/categories') {
      return { data: [], meta: { page: 1, limit: 200, total: 0, totalPages: 1 } };
    }
    if (url === '/customers') {
      return {
        data: [
          {
            id: 1, full_name: 'E2E mijoz (chakana)', type: 'YURIDIK', phone: '+998901234567', email: null,
            address: null, inn: null, debt: 0, price_type: 'CHAKANA', created_at: '', updated_at: '',
          },
          {
            id: 2, full_name: 'E2E mijoz (ulgurji)', type: 'YURIDIK', phone: '+998901234568', email: null,
            address: null, inn: null, debt: 0, price_type: 'ULGURJI', created_at: '', updated_at: '',
          },
          // UX-2-FIX (🟡 3-band) — `seed.ts`dagi standart "ko'cha xaridori"
          // mijozi bilan BIR XIL nom, POS'dagi bir bosishli tugmani sinash uchun.
          {
            id: 3, full_name: "Noma'lum xaridor", type: 'JISMONIY', phone: null, email: null,
            address: null, inn: null, debt: 0, price_type: 'CHAKANA', created_at: '', updated_at: '',
          },
        ],
        meta: { page: 1, limit: 200, total: 3, totalPages: 1 },
      };
    }
    if (url === '/warehouses') {
      return {
        data: [
          { id: 1, name: 'Markaziy ombor', address: null, manager_id: null, is_active: true, created_at: '' },
          { id: 2, name: 'Filial', address: null, manager_id: null, is_active: true, created_at: '' },
        ],
        meta: { page: 1, limit: 200, total: 2, totalPages: 1 },
      };
    }
    if (url === '/products') {
      const search = typeof params?.search === 'string' ? params.search.toLowerCase() : undefined;
      const warehouseId = params?.warehouseId !== undefined ? Number(params.warehouseId) : undefined;
      const limit = typeof params?.limit === 'number' ? params.limit : 12;

      // Haqiqiy backend kabi: `search` berilsa SHU moslikni, bo'lmasa
      // ro'yxatning birinchi `limit` donasini qaytaradi (201-mahsulot
      // standart 12 talik sahifada HECH QACHON ko'rinmaydi — faqat qidiruv
      // orqali topiladi, xuddi haqiqiy 2000+ SKUli do'kondagidek).
      const filtered = search
        ? ALL_PRODUCTS.filter((p) => p.name.toLowerCase().includes(search) || p.sku.toLowerCase().includes(search))
        : ALL_PRODUCTS.slice(0, limit);

      const rows = filtered.map((p) => ({
        ...p,
        warehouse_stock: warehouseId !== undefined ? (STOCK_BY_WAREHOUSE[warehouseId]?.[p.id] ?? 0) : undefined,
      }));

      return { data: rows, meta: { page: 1, limit, total: filtered.length, totalPages: 1 } };
    }
    return { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } };
  }),
  postItemMock: vi.fn(),
  // POS-01 — `GET /products/barcode/:code`. Topilmasa backenddagi ANIQ
  // xabar bilan 404 ni taqlid qiladi (`apiErrorMessage` mocki shu xabarni
  // to'g'ridan-to'g'ri qaytaradi, haqiqiy axios xatosi shart emas).
  getItemMock: vi.fn(async (url: string) => {
    if (url === `/products/barcode/${BARCODE_VALUE}`) return BARCODE_PRODUCT;
    const err = new Error('Bu shtrix-kodli mahsulot topilmadi');
    throw err;
  }),
}));

vi.mock('@/shared/lib/api', () => ({
  getList: getListMock,
  getItem: getItemMock,
  postItem: postItemMock,
  patchItem: vi.fn(),
  deleteItem: vi.fn(),
  apiErrorMessage: (err: unknown) => (err instanceof Error ? err.message : 'xato'),
  API_BASE_URL: '/api/v1',
  IS_MOCK_MODE: false,
}));

import NewOrderPage from './NewOrderPage';
import { useAuth } from '@/features/auth/auth.store';
import { rolePermissions } from '@/mocks/permissions';
import { useToastStore } from '@/shared/ui/toast.store';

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
      <MemoryRouter initialEntries={['/orders/new']}>
        <NewOrderPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getListMock.mockClear();
  postItemMock.mockClear();
  setRole('SOTUVCHI');
});

afterEach(() => {
  useAuth.setState({ user: null, initialized: true });
});

describe('NewOrderPage — DAT-04 (200 limitsiz to\'g\'ri qoldiq)', () => {
  it('alohida /stock so\'rovi YO\'Q — faqat /products chaqiriladi', async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const stockCalls = getListMock.mock.calls.filter(([url]) => url === '/stock');
    expect(stockCalls).toHaveLength(0);
  });

  it('qidiruv orqali topilgan 201-mahsulotda TANLANGAN ombordagi to\'g\'ri qoldiq ko\'rinadi', async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const searchInput = screen.getByPlaceholderText("Mahsulot nomi, SKU yoki shtrix-kod");
    fireEvent.change(searchInput, { target: { value: `SKU-${TARGET_ID}` } });

    await waitFor(() => expect(screen.getByText(`Mahsulot ${TARGET_ID}`)).toBeInTheDocument(), { timeout: 2000 });

    // 1-ombor (standart tanlangan) uchun qoldiq 37 dona bo'lishi kerak.
    await waitFor(() => expect(screen.getByText(/^37\s*dona$/)).toBeInTheDocument(), { timeout: 3000 });

    // `/products` so'ralganda `warehouseId` parametri uzatilgan bo'lishi kerak.
    const productCalls = getListMock.mock.calls.filter(([url]) => url === '/products');
    const lastCall = productCalls[productCalls.length - 1];
    expect(lastCall?.[1]).toMatchObject({ warehouseId: 1 });
  });

  it('ombor almashtirilganda qoldiq QAYTA so\'raladi (queryKey warehouseId bilan)', async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const searchInput = screen.getByPlaceholderText("Mahsulot nomi, SKU yoki shtrix-kod");
    fireEvent.change(searchInput, { target: { value: `SKU-${TARGET_ID}` } });
    await waitFor(() => expect(screen.getByText(/^37\s*dona$/)).toBeInTheDocument(), { timeout: 3000 });

    const warehouseSelect = screen.getByDisplayValue('Markaziy ombor') as HTMLSelectElement;
    fireEvent.change(warehouseSelect, { target: { value: '2' } });

    // 2-ombor uchun qoldiq 0 — karta endi "disabled" (0 dona) ko'rsatadi.
    await waitFor(() => expect(screen.getByText(/^0\s*dona$/)).toBeInTheDocument(), { timeout: 3000 });
  });
});

/**
 * RET-01 (ko'p o'lchov birligi) / RET-02 (narx darajalari) — ACCEPTANCE.md
 * D-bo'lim: savatga kasrli miqdor kiritish, birlik tanlash (tonna/qop) va
 * mijoz narx toifasiga qarab avtomatik narx.
 */
describe('NewOrderPage — RET-01 (birlik) / RET-02 (narx toifasi)', () => {
  async function addRet0102ToCart() {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const searchInput = screen.getByPlaceholderText("Mahsulot nomi, SKU yoki shtrix-kod");
    fireEvent.change(searchInput, { target: { value: 'RET0102' } });
    await waitFor(() => expect(screen.getByText('RET0102 Sement')).toBeInTheDocument());

    fireEvent.click(screen.getByText('RET0102 Sement'));
    await waitFor(() => expect(screen.getByLabelText('RET0102 Sement — miqdor')).toBeInTheDocument());
  }

  it("miqdor inputida min={1} yo'q — kasrli miqdor (masalan 0.5) kiritish mumkin", async () => {
    await addRet0102ToCart();
    const quantityInput = screen.getByLabelText('RET0102 Sement — miqdor') as HTMLInputElement;
    expect(quantityInput).not.toHaveAttribute('min', '1');

    fireEvent.change(quantityInput, { target: { value: '0.5' } });
    await waitFor(() => expect(quantityInput.value).toBe('0.5'));
  });

  it("birlik tanlovi (tonna/qop) ko'rinadi va almashtirilganda narx factor_to_base bo'yicha qayta hisoblanadi", async () => {
    await addRet0102ToCart();

    const unitSelect = screen.getByLabelText('RET0102 Sement — birlik') as HTMLSelectElement;
    expect(unitSelect).toBeInTheDocument();

    // Boshida bazaviy birlik (tonna) tanlangan — narx 500_000 (CHAKANA, 1-mijoz standart).
    const priceInput = screen.getByLabelText('RET0102 Sement — narx') as HTMLInputElement;
    await waitFor(() => expect(Number(priceInput.value)).toBe(500_000));

    // "qop" ga almashtiramiz — narx 500_000 × 0.05 = 25_000 bo'lishi kerak.
    fireEvent.change(unitSelect, { target: { value: '5' } });
    await waitFor(() => {
      const refreshedPriceInput = screen.getByLabelText('RET0102 Sement — narx') as HTMLInputElement;
      expect(Number(refreshedPriceInput.value)).toBe(25_000);
    });
  });

  it("mijoz ULGURJI toifaga almashtirilganda narx avtomatik moslanadi (product_prices)", async () => {
    await addRet0102ToCart();

    const customerSelect = screen.getByLabelText('Mijoz tanlang') as HTMLSelectElement;
    fireEvent.change(customerSelect, { target: { value: '2' } }); // ULGURJI mijoz

    const priceInput = screen.getByLabelText('RET0102 Sement — narx') as HTMLInputElement;
    // ULGURJI narxi 440_000 (tonna, bazaviy birlik tanlangan holatda).
    await waitFor(() => expect(Number(priceInput.value)).toBe(440_000));
  });
});


/**
 * POS-01 (ACCEPTANCE.md, E-bo'lim) — shtrix-kod skaner-detektsiyasi va
 * tezkor klaviatura (hotkey'lar). `getListMock`/`postItemMock` yuqoridagi
 * bilan BIR XIL, qo'shimcha `getItemMock` shtrix-kod endpointini taqlid
 * qiladi.
 */
describe('NewOrderPage — POS-01 (shtrix-kod va tezkor klaviatura)', () => {
  /**
   * NACHALNIK KO'RIGI (2026-11-25) — flaky testni tuzatish. `typeSequence`
   * ILGARI komponentning `performance.now()`ga asoslangan 50ms chegarasini
   * (`MAX_KEY_INTERVAL_MS`, `barcode-scanner.util.ts:23`) FAQAT haqiqiy
   * `setTimeout(intervalMs)` kechikishi orqali nazorat qilardi — bu
   * mashina yuklanishi (CI, parallel jarayonlar, GC pauzasi) sababli
   * HAQIQIY kechikish nominal `intervalMs`dan (masalan 5ms) ancha oshib,
   * 50ms chegaradan tasodifan o'tib ketishi mumkin edi (`setTimeout`
   * KAMIDA shuncha kutishni kafolatlaydi, lekin YUQORI chegarasi yo'q).
   * Tasdiqlangan: 9 progondan 4 tasida AYNAN shu test ("tez (skaner)
   * kiritish...") "vi.fn() 0 marta chaqirildi" bilan yiqildi — bazaga
   * yoki boshqa parallel darvozaga aloqasi yo'q, chunki bu test to'liq
   * mock qilingan, DB umuman ishtirok etmaydi.
   *
   * Tuzatish: `performance.now()` endi SINTETIK, qattiq oshib boruvchi
   * soat bilan almashtiriladi (`intervalMs` qadam bilan) — komponent
   * ichidagi gap hisob-kitobi endi haqiqiy devor-vaqtidan MUSTAQIL,
   * natija har doim deterministik. Haqiqiy `setTimeout` baribir
   * qoldiriladi — faqat React holat yangilanishini ketma-ket
   * qo'llash/kutish uchun, endi ENDI TEST NATIJASIGA ta'sir qilmaydi.
   */
  async function typeSequence(input: HTMLElement, text: string, intervalMs: number) {
    let sintetikVaqt = performance.now();
    const nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => sintetikVaqt);
    try {
      for (const char of text) {
        fireEvent.keyDown(input, { key: char });
        sintetikVaqt += intervalMs;
        if (intervalMs > 0) {
          // eslint-disable-next-line no-await-in-loop
          await new Promise((resolve) => setTimeout(resolve, intervalMs));
        }
      }
    } finally {
      nowSpy.mockRestore();
    }
  }

  beforeEach(() => {
    getItemMock.mockClear();
    useToastStore.setState({ items: [] });
  });

  it("tez (skaner) kiritish + Enter — mos mahsulotni avtomatik 1 dona savatga qo'shadi", async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const searchInput = screen.getByPlaceholderText("Mahsulot nomi, SKU yoki shtrix-kod");
    await typeSequence(searchInput, BARCODE_VALUE, 5);
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      expect(getItemMock).toHaveBeenCalledWith(
        `/products/barcode/${BARCODE_VALUE}`,
        expect.anything(),
      );
    });
    expect(await screen.findByText('Shtrix-kodli mahsulot')).toBeInTheDocument();
  });

  it("qo'lda sekin kiritish (har belgi orasida >=50ms) — oddiy qidiruv matni, shtrix-kod so'ralmaydi", async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const searchInput = screen.getByPlaceholderText("Mahsulot nomi, SKU yoki shtrix-kod");
    await typeSequence(searchInput, '12345678', 60);
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await new Promise((resolve) => setTimeout(resolve, 50));
    const barcodeCalls = getItemMock.mock.calls.filter(([url]: [string]) => url.startsWith('/products/barcode/'));
    expect(barcodeCalls).toHaveLength(0);
  });

  it("8 dan kam raqamli tez ketma-ketlik — mahsulot nomidagi raqam bilan adashtirilmaydi (shtrix-kod so'ralmaydi)", async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const searchInput = screen.getByPlaceholderText("Mahsulot nomi, SKU yoki shtrix-kod");
    await typeSequence(searchInput, '1234567', 5); // 7 raqam — MIN_BARCODE_LENGTH (8) dan kam.
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await new Promise((resolve) => setTimeout(resolve, 50));
    const barcodeCalls = getItemMock.mock.calls.filter(([url]: [string]) => url.startsWith('/products/barcode/'));
    expect(barcodeCalls).toHaveLength(0);
  });

  it("topilmagan shtrix-kod — aniq xabar bilan toast.error chaqiriladi", async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const searchInput = screen.getByPlaceholderText("Mahsulot nomi, SKU yoki shtrix-kod");
    await typeSequence(searchInput, '99999999999', 5);
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      const items = useToastStore.getState().items;
      expect(items.some((i) => i.tone === 'danger' && i.title === 'Bu shtrix-kodli mahsulot topilmadi')).toBe(true);
    });
  });

  it('F2 — qidiruv maydoniga fokus tushadi', async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const searchInput = screen.getByPlaceholderText("Mahsulot nomi, SKU yoki shtrix-kod") as HTMLInputElement;
    searchInput.blur();
    expect(document.activeElement).not.toBe(searchInput);

    fireEvent.keyDown(window, { key: 'F2' });
    expect(document.activeElement).toBe(searchInput);
  });

  it("Esc — qidiruv matnini tozalaydi", async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const searchInput = screen.getByPlaceholderText("Mahsulot nomi, SKU yoki shtrix-kod") as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: 'test' } });
    expect(searchInput.value).toBe('test');

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(searchInput.value).toBe(''));
  });

  it("ko'rinadigan tezkor tugmalar ro'yxati sahifada ko'rsatiladi", async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    expect(screen.getByText('F2')).toBeInTheDocument();
    expect(screen.getByText('F4')).toBeInTheDocument();
    expect(screen.getByText('Esc')).toBeInTheDocument();
  });

  it("Enter (matn maydonidan TASHQARIDA) — savat bo'sh bo'lsa hech narsa qilmaydi (submit disabled)", async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    (document.body as HTMLElement).focus();
    fireEvent.keyDown(window, { key: 'Enter' });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(postItemMock).not.toHaveBeenCalled();
  });
});

/**
 * DE-FIX band 4 (D/E-bo'lim soha mutaxassisi qabul auditi, RET-03) — qarz
 * limiti override'i. Server `POST /orders`ga 409 (xabarida "qarz limiti"
 * so'zi bilan) qaytarganda ADMIN/MENEJER uchun tasdiqlash modali ochiladi;
 * tasdiqlagandan keyin so'rov `allow_over_limit: true` bilan QAYTA
 * yuboriladi. SOTUVCHI uchun modal UMUMAN ochilmaydi — oddiy xabar bilan
 * qoladi (`canOverrideDebtLimit`, `NewOrderPage.tsx`).
 */
describe("NewOrderPage — DE-FIX band 4 (qarz limiti override)", () => {
  const SUCCESS_ORDER = {
    id: 777,
    order_number: 'SOT-2026-000777',
    customer_id: 1,
    warehouse_id: 1,
    user_id: 1,
    status: 'YANGI',
    payment_status: 'TOLANGAN',
    subtotal: 500_000,
    discount: 0,
    total_amount: 500_000,
    paid_amount: 500_000,
    note: null,
    created_at: '',
    updated_at: '',
  };

  /** Backenddagi RET-03 limit xatosiga o'xshash — `isAxiosError`/`response.status` bilan. */
  function makeDebtLimitError() {
    const err = new Error("Mijozning qarz limiti (500 000 so'm) dan oshadi") as Error & {
      isAxiosError: boolean;
      response: { status: number; data: { message: string } };
    };
    err.isAxiosError = true;
    err.response = { status: 409, data: { message: err.message } };
    return err;
  }

  /** Savatga RET0102 (qoldig'i bor) mahsulotni qo'shadi va mijozni tanlaydi — `handleSubmit` yoqilishi uchun. */
  async function fillCartAndCustomer() {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const searchInput = screen.getByPlaceholderText("Mahsulot nomi, SKU yoki shtrix-kod");
    fireEvent.change(searchInput, { target: { value: 'RET0102' } });
    await waitFor(() => expect(screen.getByText('RET0102 Sement')).toBeInTheDocument());
    fireEvent.click(screen.getByText('RET0102 Sement'));
    await waitFor(() => expect(screen.getByLabelText('RET0102 Sement — miqdor')).toBeInTheDocument());

    const customerSelect = screen.getByLabelText('Mijoz tanlang') as HTMLSelectElement;
    fireEvent.change(customerSelect, { target: { value: '1' } });
  }

  it("ADMIN uchun 409 (qarz limiti) kelganda tasdiqlash modali chiqadi, tasdiqlagandan keyin so'rov allow_over_limit: true bilan qayta yuboriladi", async () => {
    setRole('ADMIN');
    postItemMock.mockRejectedValueOnce(makeDebtLimitError());
    postItemMock.mockResolvedValueOnce(SUCCESS_ORDER);

    await fillCartAndCustomer();

    fireEvent.click(screen.getByText(/Sotuvni yakunlash/));

    // 1-urinish (allow_over_limit YO'Q) 409 qaytaradi — modal ochiladi.
    await waitFor(() => expect(screen.getByText('Qarz limitidan oshadi')).toBeInTheDocument());
    expect(postItemMock).toHaveBeenCalledTimes(1);
    expect(postItemMock.mock.calls[0]?.[1]).not.toHaveProperty('allow_over_limit');

    fireEvent.click(screen.getByText('Ruxsat berish'));

    // 2-urinish — AYNI savat/mijoz, lekin `allow_over_limit: true` bilan.
    await waitFor(() => expect(postItemMock).toHaveBeenCalledTimes(2));
    expect(postItemMock.mock.calls[1]?.[1]).toMatchObject({ allow_over_limit: true });

    await waitFor(() => expect(screen.queryByText('Qarz limitidan oshadi')).not.toBeInTheDocument());
  });

  it('SOTUVCHI uchun 409 (qarz limiti) kelganda tasdiqlash modali UMUMAN chiqmaydi', async () => {
    setRole('SOTUVCHI');
    postItemMock.mockRejectedValueOnce(makeDebtLimitError());
    useToastStore.setState({ items: [] });

    await fillCartAndCustomer();

    fireEvent.click(screen.getByText(/Sotuvni yakunlash/));

    await waitFor(() => expect(postItemMock).toHaveBeenCalledTimes(1));
    // SOTUVCHI — modal yo'q, faqat oddiy toast.error xabari.
    expect(screen.queryByText('Qarz limitidan oshadi')).not.toBeInTheDocument();
    await waitFor(() => {
      const items = useToastStore.getState().items;
      expect(items.some((i) => i.tone === 'danger')).toBe(true);
    });

    // Qayta urinish YO'Q — SOTUVCHI ikkinchi so'rov yubormaydi.
    expect(postItemMock).toHaveBeenCalledTimes(1);
  });
});

/**
 * UX-2-FIX (🟡 3-band, 2-tur audit) — "Sotuvni yakunlash" tugmasi izohsiz
 * o'chiq turmasligi kerak: mijoz tanlanmagan/savat bo'sh bo'lsa SABAB aniq
 * yozilishi va "Noma'lum xaridor" (seed'dagi standart ko'cha xaridori
 * mijozi) bir bosishda tanlanishi kerak.
 */
describe("NewOrderPage — UX-2-FIX band 3 (submit sababi va 'Noma'lum xaridor')", () => {
  // `Mahsulot 1` (va boshqa `buildProduct(id)` mahsulotlari) `STOCK_BY_WAREHOUSE`da
  // qoldig'i YO'Q (standart 0) -- karta "disabled" bo'lib, bosilganda savatga
  // qo'shilmaydi. Shu sabab savatni to'ldirish uchun qoldig'i bor RET0102
  // mahsuloti ishlatiladi (boshqa testlardagi addRet0102ToCart bilan BIR XIL naqsh).
  async function addProductToCart() {
    renderPage();
    await screen.findByText('Mahsulot 1');

    const searchInput = screen.getByPlaceholderText("Mahsulot nomi, SKU yoki shtrix-kod");
    fireEvent.change(searchInput, { target: { value: 'RET0102' } });
    await waitFor(() => expect(screen.getByText('RET0102 Sement')).toBeInTheDocument());
    fireEvent.click(screen.getByText('RET0102 Sement'));
    await waitFor(() => expect(screen.getByLabelText('RET0102 Sement — miqdor')).toBeInTheDocument());
  }

  it("savat bo'sh bo'lsa, tugma ostida 'Savat bo'sh' sababi ko'rinadi", async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');

    // `getByText(/Savat bo'sh/)` ikkita moslik topardi (bo'sh savat
    // `EmptyState` SARLAVHASI HAM, tugma ostidagi SABAB matni HAM) --
    // sabab matnining o'ziga xos qolgan qismi bilan nishonlanadi.
    expect(await screen.findByText(/chapdan mahsulot tanlang/)).toBeInTheDocument();
    const submitButton = screen.getByText(/Sotuvni yakunlash/).closest('button');
    expect(submitButton).toBeDisabled();
  });

  it("savat to'liq, lekin mijoz tanlanmagan bo'lsa, tugma ostida aniq sabab ko'rinadi", async () => {
    await addProductToCart();

    expect(await screen.findByText(/Mijoz tanlanmagan — sotuvni yakunlab bo'lmaydi/)).toBeInTheDocument();
    const submitButton = screen.getByText(/Sotuvni yakunlash/).closest('button');
    expect(submitButton).toBeDisabled();
    expect(submitButton).toHaveAttribute('title', expect.stringContaining('Mijoz tanlanmagan'));
  });

  it("'Mijoz' maydoni yulduzcha bilan majburiy ekani ko'rsatiladi", async () => {
    renderPage();
    await screen.findByText('Mahsulot 1');
    // Matn ikki qismga bo'lingan ("Mijoz " matn tuguni + `*` ichki `<span>`da)
    // -- `getByText` standart holatda buni topolmaydi ("broken up by
    // multiple elements"), shuning uchun to'g'ridan-to'g'ri `<label>`ning
    // to'liq matniga qaraladi.
    const label = document.querySelector('label[for="new-order-customer"]');
    expect(label).toBeInTheDocument();
    expect(label?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Mijoz *');
  });

  it("'Noma'lum xaridor' tugmasi bosilganda mijoz avtomatik tanlanadi va tugma faollashadi", async () => {
    await addProductToCart();

    const submitButton = screen.getByText(/Sotuvni yakunlash/).closest('button');
    expect(submitButton).toBeDisabled();

    // `getByText` ikkita moslik topardi (dropdown `<option>` HAM, tugma
    // ichidagi `<span>` HAM bir xil matnga ega) — `getByRole('button', ...)`
    // faqat haqiqiy tugmani nishonga oladi.
    fireEvent.click(screen.getByRole('button', { name: "Noma'lum xaridor" }));

    const customerSelect = screen.getByLabelText('Mijoz tanlang') as HTMLSelectElement;
    await waitFor(() => expect(customerSelect.value).toBe('3'));
    await waitFor(() => expect(submitButton).not.toBeDisabled());
    expect(screen.queryByText(/Mijoz tanlanmagan/)).not.toBeInTheDocument();
  });
});
