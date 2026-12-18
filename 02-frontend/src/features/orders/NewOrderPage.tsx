/**
 * Yangi sotuv — POS uslubidagi ekran. Brief 7-bo'lim (09) va
 * `01-figma-dizayn/frames/09-yangi-sotuv.html`.
 *
 * Savat holati `useCart` ichida yashaydi (shu fayl ichidagi yordamchi hook).
 * Ombor o'zgarganda savat tozalanadi — boshqa ombordagi qoldiq boshqacha
 * bo'lishi mumkin. Yakunlashda `POST /orders` chaqiriladi; qoldiq yetmasa
 * server 409 qaytaradi — bu holda savat SAQLANIB qoladi, foydalanuvchi
 * xabarni ko'rib qayta urinishi mumkin.
 */
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Minus, Package, Plus, Search, Trash2 } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { apiErrorMessage, getItem, getList, postItem, type ApiErrorBody } from '@/shared/lib/api';
import { formatMoney, formatQuantity } from '@/shared/lib/format';
import { qk } from '@/shared/lib/queryKeys';
import {
  CUSTOMER_TYPES, CUSTOMER_TYPE_LABEL, PAYMENT_METHODS, PAYMENT_METHOD_LABEL,
} from '@/shared/types/domain';
import type {
  Category, Customer, CustomerType, Order, PaymentMethod, Product, Warehouse,
} from '@/shared/types/domain';
import {
  Badge, Breadcrumb, Button, Card, CardBody, CardHeader, Chip, ConfirmModal, EmptyState, Field,
  Input, LoadingBlock, Modal, Num, PageHeader, Select, toast,
} from '@/shared/ui';
import { can, isManager, useAuth } from '@/features/auth/auth.store';
import { useCart } from './useCart';
import { getProductUnits, resolveUnitPrice } from './pricing.util';
import { initialPayment } from './order-payment';
import { useDebouncedValue } from '@/shared/hooks';
import {
  extractBarcode, isScannerSequence, type ScanKeystroke,
} from './barcode-scanner.util';

/**
 * UX-2-FIX (🟡 3-band) — qurilish mollari do'konida xaridorlarning katta
 * qismi bir martalik ("ko'cha xaridori") bo'ladi, har safar ro'yxatdan
 * o'tkazish amaliy emas. `seed.ts`da shu nom bilan standart mijoz bor
 * (faqat YANGI o'rnatishlar uchun — `docs/ISHGA-TUSHIRISH.md` 8b-band);
 * mavjud nomi topilsa POS'da bir bosishda tanlash tugmasi ko'rinadi,
 * topilmasa (eski o'rnatish) tugma oddiygina ko'rinmaydi.
 */
const UNKNOWN_CUSTOMER_NAME = "Noma'lum xaridor";

interface NewOrderBody {
  customer_id: number;
  warehouse_id: number;
  discount: number;
  /** RET-01 — `unit_id` tanlangan sotuv birligini bildiradi (serverda bazaviyga konvertatsiya qilinadi). */
  items: { product_id: number; quantity: number; unit_id: number; unit_price: number }[];
  payment?: { amount: number; method: PaymentMethod };
  /**
   * DE-FIX band 4 (D/E-bo'lim soha mutaxassisi qabul auditi, RET-03) — bir
   * martalik qarz limiti override'i (faqat ADMIN/MENEJER, server tekshiradi).
   * Birinchi urinishda hech qachon yuborilmaydi — faqat 409 (limit) kelib,
   * boshqaruvchi tasdiqlagandan KEYIN (`handleConfirmLimitOverride`).
   */
  allow_over_limit?: boolean;
}

/** Backend RET-03 limit xatosi uchun aniq matn bildiradi (`orders.service.ts`). */
function isDebtLimitError(message: string): boolean {
  return message.includes('qarz limiti');
}

interface NewCustomerBody {
  full_name: string;
  type: CustomerType;
  phone?: string;
  inn?: string;
}

export default function NewOrderPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const cart = useCart();

  // SEC-05 — rol har doim `useAuth()` dan RENDER VAQTIDA o'qiladi.
  const user = useAuth((s) => s.user);
  // DE-FIX band 4 — qarz limiti override'i FAQAT ADMIN/MENEJER uchun
  // taklif qilinadi (`isManager`, boshqa B-bo'lim sahifalari bilan BIR XIL
  // qoida). SOTUVCHI uchun 409 oddiy xabar bilan qoladi — modal ko'rsatilmaydi.
  // Role based because the backend decides the override by role.
  const canOverrideDebtLimit = isManager(user);
  const canReadProducts = can(user, 'products.read');
  const canCreateCustomer = can(user, 'customers.create');

  const [productSearchInput, setProductSearchInput] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [customerId, setCustomerId] = useState<number | ''>('');
  const [warehouseId, setWarehouseId] = useState<number | ''>('');
  const [discount, setDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('NAQD');
  /** `null` — foydalanuvchi hali qo'l tegmagan, demak jamiga ergashadi */
  const [paidOverride, setPaidOverride] = useState<number | null>(null);
  // DE-FIX band 4 — server 409 (qarz limiti) qaytarganda, ADMIN/MENEJER
  // uchun shu tasdiqlash modali ochiladi ("faqat bu sotuvga ruxsat
  // berasizmi?"). `debt_limit` o'zgarmaydi — faqat shu BITTA sotuv o'tadi.
  const [limitOverrideOpen, setLimitOverrideOpen] = useState(false);

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerType, setNewCustomerType] = useState<CustomerType>('JISMONIY');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newCustomerInn, setNewCustomerInn] = useState('');

  // POS-01 — tezkor klaviatura: F2 qidiruvga fokus, F4 to'lov summasiga
  // fokus, Enter (matn maydonidan TASHQARIDA) sotuvni yakunlaydi, Esc
  // ochiq modalni yopadi/qidiruvni tozalaydi. `searchInputRef`/`paidInputRef`
  // shu tugmalar fokuslaydigan elementlar.
  const searchInputRef = useRef<HTMLInputElement>(null);
  const paidInputRef = useRef<HTMLInputElement>(null);
  // POS-01 — skaner-detektsiya buferi: qidiruv maydoniga ketma-ket tushgan
  // RAQAM tugmalari vaqt belgisi bilan saqlanadi (`barcode-scanner.util.ts`
  // sof funksiyalari shu buferni tekshiradi). Raqam BO'LMAGAN tugma yoki
  // `Enter` bufer aylanishini tugatadi.
  const scanBufferRef = useRef<ScanKeystroke[]>([]);
  const [scanning, setScanning] = useState(false);

  const productSearch = useDebouncedValue(productSearchInput, 300);

  const categoriesQuery = useQuery({
    queryKey: qk.categories.list({ onlyRoot: true }),
    queryFn: () => getList<Category>('/categories', { onlyRoot: true, limit: 200 }),
    enabled: can(user, 'categories.read'),
  });
  const categories = categoriesQuery.data?.data ?? [];

  const customersQuery = useQuery({
    queryKey: qk.customers.list({ limit: 200 }),
    queryFn: () => getList<Customer>('/customers', { limit: 200 }),
    enabled: can(user, 'customers.read'),
  });
  const customers = customersQuery.data?.data ?? [];

  const warehousesQuery = useQuery({
    queryKey: qk.warehouses.list({ limit: 200 }),
    queryFn: () => getList<Warehouse>('/warehouses', { limit: 200 }),
    enabled: can(user, 'warehouses.read'),
  });
  const warehouses = warehousesQuery.data?.data ?? [];

  // Ombor tanlanmagan bo'lsa (birinchi render) ro'yxatdagi birinchisi standart hisoblanadi —
  // bu holat `useState`da emas, render paytida hisoblanadi, shu bilan alohida effekt kerak emas.
  const effectiveWarehouseId = warehouseId !== '' ? warehouseId : warehouses[0]?.id ?? '';

  /**
   * DAT-04 — ilgari bu yerda alohida, 200 ta bilan cheklangan `GET
   * /stock?limit=200` so'rovi bo'lib, 201-mahsulotdan boshlab qoldiq "0"
   * ko'rinib qolardi (do'konda 2000+ SKU bo'lsa). Endi tanlangan ombordagi
   * qoldiq (`warehouse_stock`) bevosita `GET /products?warehouseId=<id>`
   * javobida keladi — server-tomoni qidiruv/sahifalash bilan ham har doim
   * TO'G'RI. `queryKey`ga `warehouseId` kiradi, shuning uchun ombor
   * almashtirilganda ro'yxat avtomatik qayta so'raladi.
   */
  const productParams = {
    limit: 12,
    search: productSearch || undefined,
    categoryId: categoryId ?? undefined,
    warehouseId: effectiveWarehouseId || undefined,
  };
  const productsQuery = useQuery({
    queryKey: qk.products.list(productParams),
    queryFn: () => getList<Product>('/products', productParams),
    enabled: canReadProducts,
  });
  const products = productsQuery.data?.data ?? [];

  const selectedCustomer = customers.find((c) => c.id === customerId) ?? null;
  // UX-2-FIX (🟡 3-band) — mavjud bo'lsa, bir bosishda tanlanadigan standart
  // "ko'cha xaridori" mijozi (`seed.ts`, faqat yangi o'rnatishlarda bor).
  const unknownCustomer = customers.find((c) => c.full_name === UNKNOWN_CUSTOMER_NAME) ?? null;
  const selectedWarehouseName = warehouses.find((w) => w.id === effectiveWarehouseId)?.name ?? '—';

  // RET-01/RET-02 — har bir qatorning HAQIQIY narxi: kassir qo'lda
  // o'zgartirmagan bo'lsa, mijoz narx toifasi + tanlangan birlikning
  // koeffitsienti asosida avtomatik hisoblanadi (`pricing.util.ts`,
  // backenddagi `resolveTierPrice`/`convertToBase` bilan BIR XIL qoida).
  function lineUnitPrice(line: { product: Product; unitId: number; priceOverride: number | null }): number {
    return line.priceOverride ?? resolveUnitPrice(line.product, selectedCustomer?.price_type, line.unitId);
  }

  const subtotal = cart.lines.reduce((sum, l) => sum + l.quantity * lineUnitPrice(l), 0);
  const total = Math.max(0, subtotal - discount);
  // To'langan summa foydalanuvchi qo'l tegmaguncha jamiga ergashadi (render paytida hisoblanadi)
  const paidAmount = paidOverride ?? total;
  const changeAmount = Math.max(0, paidAmount - total);

  const createOrder = useMutation({
    mutationFn: (body: NewOrderBody) => postItem<Order>('/orders', body),
    onSuccess: (order) => {
      toast.success('Sotuv yaratildi', order.order_number);
      setLimitOverrideOpen(false);
      void qc.invalidateQueries({ queryKey: qk.orders.all() });
      void qc.invalidateQueries({ queryKey: qk.stock.all() });
      void qc.invalidateQueries({ queryKey: qk.products.all() });
      void qc.invalidateQueries({ queryKey: qk.customers.all() });
      navigate(`/orders/${order.id}`);
    },
    onError: (err: unknown) => {
      // DE-FIX band 4 — qarz limiti 409'i ADMIN/MENEJER uchun tasdiqlash
      // modaliga aylanadi ("faqat bu sotuvga ruxsat berasizmi?"); SOTUVCHI
      // (yoki boshqa 409/xato turlari) uchun oddiy xabar bilan qoladi.
      const status = axios.isAxiosError<ApiErrorBody>(err) ? err.response?.status : undefined;
      const message = apiErrorMessage(err);
      if (status === 409 && canOverrideDebtLimit && isDebtLimitError(message)) {
        setLimitOverrideOpen(true);
        return;
      }
      toast.error(message);
    },
  });

  const createCustomer = useMutation({
    mutationFn: (body: NewCustomerBody) => postItem<Customer>('/customers', body),
    onSuccess: (customer) => {
      void qc.invalidateQueries({ queryKey: qk.customers.all() });
      setCustomerId(customer.id);
      setCustomerModalOpen(false);
      setNewCustomerName('');
      setNewCustomerPhone('');
      setNewCustomerInn('');
      setNewCustomerType('JISMONIY');
      toast.success("Mijoz qo'shildi", customer.full_name);
    },
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });

  function handleWarehouseChange(e: ChangeEvent<HTMLSelectElement>) {
    const next = Number(e.target.value);
    setWarehouseId(next);
    if (cart.lines.length > 0) {
      cart.clear();
      toast.info("Ombor o'zgardi, savat tozalandi");
    }
    setPaidOverride(null);
  }

  /** DE-FIX band 4 — `handleSubmit` va "ruxsat berish" tasdiqlashi BIR XIL savat/mijoz/to'lov ma'lumotidan foydalanadi. */
  function buildOrderBody(allowOverLimit: boolean): NewOrderBody {
    return {
      customer_id: customerId as number,
      warehouse_id: effectiveWarehouseId as number,
      discount,
      items: cart.lines.map((l) => ({
        product_id: l.product.id,
        quantity: l.quantity,
        unit_id: l.unitId,
        unit_price: lineUnitPrice(l),
      })),
      // The backend rejects a zero payment; a fully-on-credit sale sends none at all.
      ...initialPayment(paidAmount, total, paymentMethod),
      ...(allowOverLimit ? { allow_over_limit: true } : {}),
    };
  }

  function handleSubmit() {
    if (!customerId || !effectiveWarehouseId || cart.lines.length === 0) return;
    createOrder.mutate(buildOrderBody(false));
  }

  /** DE-FIX band 4 — ADMIN/MENEJER "faqat bu sotuvga ruxsat berasizmi?" tasdiqlagandan keyin. */
  function handleConfirmLimitOverride() {
    createOrder.mutate(buildOrderBody(true));
  }

  /**
   * POS-01 — skaner orqali topilgan shtrix-kodni serverdan so'raydi va
   * topilsa savatga 1 dona qo'shadi (ACCEPTANCE.md: "mos SKU/barcode
   * mahsulotini avtomatik 1 dona savatga qo'shadi"). Topilmasa — aniq
   * xabar (backend "Bu shtrix-kodli mahsulot topilmadi" xabarini qaytaradi,
   * `apiErrorMessage` uni to'g'ridan-to'g'ri ko'rsatadi).
   */
  async function handleBarcodeScan(code: string) {
    if (!canReadProducts) return;
    setScanning(true);
    try {
      const params = effectiveWarehouseId ? { warehouseId: effectiveWarehouseId } : undefined;
      const product = await getItem<Product>(`/products/barcode/${encodeURIComponent(code)}`, params);
      cart.add(product);
      setProductSearchInput('');
      toast.success(`${product.name} savatga qo'shildi`);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setScanning(false);
    }
  }

  /**
   * Qidiruv maydonidagi `onKeyDown` — har bir RAQAM tugmasini vaqt belgisi
   * bilan buferga qo'shadi; `Enter`da bufer HAQIQIY skaner ketma-ketligiga
   * mos kelsa (`isScannerSequence`) shtrix-kod qidiruvi ishga tushadi va
   * standart (qidiruv) xatti-harakati BOSILADI — aks holda Enter oddiy
   * xatti-harakatini saqlaydi (qidiruv matni allaqachon `onChange` orqali
   * holatga yozilgan).
   */
  function handleSearchKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    const now = performance.now();
    if (e.key === 'Enter') {
      const buffer = scanBufferRef.current;
      if (isScannerSequence(buffer)) {
        e.preventDefault();
        const code = extractBarcode(buffer);
        scanBufferRef.current = [];
        void handleBarcodeScan(code);
      } else {
        scanBufferRef.current = [];
      }
      return;
    }
    if (/^[0-9]$/.test(e.key)) {
      scanBufferRef.current = [...scanBufferRef.current, { key: e.key, time: now }];
    } else if (e.key.length === 1) {
      // Boshqa (raqam bo'lmagan) belgi — qo'lda yozish, bufer tozalanadi.
      scanBufferRef.current = [];
    }
  }

  function handleCreateCustomer() {
    if (!newCustomerName.trim()) {
      toast.error('Mijoz nomini kiriting');
      return;
    }
    // The backend demands a 9-digit INN for a legal entity.
    if (newCustomerType === 'YURIDIK' && !/^\d{9}$/.test(newCustomerInn.trim())) {
      toast.error("INN 9 ta raqamdan iborat bo'lishi kerak");
      return;
    }
    createCustomer.mutate({
      full_name: newCustomerName.trim(),
      type: newCustomerType,
      phone: newCustomerPhone.trim() || undefined,
      ...(newCustomerType === 'YURIDIK' ? { inn: newCustomerInn.trim() } : {}),
    });
  }

  const submitDisabled = cart.lines.length === 0 || !customerId || createOrder.isPending;
  // UX-2-FIX (🟡 3-band) — tugma o'chiq bo'lsa SABABI aniq yozilsin (ilgari
  // hech qanday izoh yo'q edi: savat to'liq, pul kiritilgan, tugma kulrang —
  // kassir nega ishlamayotganini tushunmasdi). Bir nechta sabab bo'lsa, ENG
  // ASOSIYSI ko'rsatiladi (savat bo'sh — mijozni tanlashdan oldin hal qilinishi
  // kerak bo'lgan sabab).
  const submitDisabledReason = createOrder.isPending
    ? null
    : cart.lines.length === 0
      ? "Savat bo'sh — chapdan mahsulot tanlang"
      : !customerId
        ? 'Mijoz tanlanmagan — sotuvni yakunlab bo\'lmaydi'
        : null;

  /**
   * POS-01 — tezkor klaviatura (ACCEPTANCE.md): `F2` qidiruv fokusi, `F4`
   * to'lov summasiga fokus, `Enter` (matn maydonidan TASHQARIDA) tasdiqlash
   * (sotuvni yakunlash), `Esc` ochiq modalni yopadi yoki qidiruvni tozalaydi.
   * Matn inputi ICHIDA standart xatti-harakat buzilmaydi — `Enter` faqat
   * fokus matn maydonida EMAS bo'lganda ushlanadi (qidiruv maydonidagi
   * `Enter` o'zining skaner-detektsiya ma'nosiga ega, `handleSearchKeyDown`ga
   * qarang).
   */
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        paidInputRef.current?.focus();
        return;
      }
      if (e.key === 'Escape') {
        if (customerModalOpen) {
          setCustomerModalOpen(false);
        } else {
          setProductSearchInput('');
          searchInputRef.current?.blur();
        }
        return;
      }
      if (e.key === 'Enter') {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        const isTextField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
        if (!isTextField && !submitDisabled) {
          e.preventDefault();
          handleSubmit();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerModalOpen, submitDisabled, effectiveWarehouseId, cart.lines, discount, paymentMethod, paidAmount, total]);

  return (
    <>
      <Breadcrumb
        items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Sotuvlar', to: '/orders' }, { label: 'Yangi sotuv' }]}
      />

      <PageHeader
        title="Yangi sotuv"
        subtitle={`Yangi sotuv · ${selectedWarehouseName}`}
        actions={
          <>
            <Link to="/orders">
              <Button variant="ghost">Bekor qilish</Button>
            </Link>
            <Button variant="secondary" onClick={() => toast.info('Qoralama saqlandi')}>
              Qoralama saqlash
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_372px] gap-5">
        {/* ===== CHAP: MAHSULOT TANLASH ===== */}
        <Card className="flex flex-col">
          <CardHeader title="Mahsulot tanlash" />
          <CardBody className="flex flex-col gap-4">
            <div className="relative">
              <Search
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--neutral-400)' }}
                aria-hidden
              />
              <Input
                ref={searchInputRef}
                placeholder="Mahsulot nomi, SKU yoki shtrix-kod"
                value={productSearchInput}
                onChange={(e) => setProductSearchInput(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                style={{ paddingLeft: 38 }}
                className="w-full"
                aria-busy={scanning}
              />
            </div>

            {/* POS-01 — ko'rinadigan tezkor tugmalar ro'yxati (ACCEPTANCE.md talabi). */}
            <div className="row gap-3 flex-wrap t-caption muted" aria-label="Tezkor tugmalar">
              <span><kbd className="kbd">F2</kbd> qidiruv</span>
              <span><kbd className="kbd">F4</kbd> to'lov</span>
              <span><kbd className="kbd">Enter</kbd> tasdiqlash</span>
              <span><kbd className="kbd">Esc</kbd> yopish</span>
            </div>

            <div className="row gap-2 flex-wrap">
              <Chip active={categoryId === null} onClick={() => setCategoryId(null)}>Barchasi</Chip>
              {categories.map((c) => (
                <Chip key={c.id} active={categoryId === c.id} onClick={() => setCategoryId(c.id)}>
                  {c.name}
                </Chip>
              ))}
            </div>

            {productsQuery.isLoading ? (
              <LoadingBlock />
            ) : products.length === 0 ? (
              <EmptyState title="Mahsulot topilmadi" description="Qidiruv shartini o'zgartirib ko'ring." />
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {products.map((p) => {
                  const stockQty = p.warehouse_stock ?? 0;
                  const disabled = stockQty <= 0;
                  const critical = stockQty <= p.min_stock;
                  return (
                    <div
                      key={p.id}
                      className={cn('card relative p-3 flex flex-col gap-1', disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer')}
                      role="button"
                      tabIndex={disabled ? -1 : 0}
                      aria-disabled={disabled}
                      onClick={() => { if (!disabled) cart.add(p); }}
                      onKeyDown={(e) => {
                        if (disabled) return;
                        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cart.add(p); }
                      }}
                    >
                      <button
                        type="button"
                        className="absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center"
                        style={{ background: 'var(--primary)', color: 'var(--neutral-0)' }}
                        aria-label="Savatga qo'shish"
                        disabled={disabled}
                        onClick={(e) => { e.stopPropagation(); if (!disabled) cart.add(p); }}
                      >
                        <Plus size={14} />
                      </button>
                      <div
                        className="h-[100px] rounded-[var(--r-sm)] flex items-center justify-center"
                        style={{ background: 'var(--neutral-100)', color: 'var(--neutral-400)' }}
                      >
                        <Package size={30} />
                      </div>
                      <div className="text-[13px] font-semibold line-clamp-2 min-h-[36px]" style={{ color: 'var(--text-primary)' }}>
                        {p.name}
                      </div>
                      <div className="t-caption muted">{p.sku}</div>
                      <div className="row items-center justify-between gap-2">
                        <span className="t-body-strong" style={{ color: 'var(--brand-600)' }}>
                          {/* RET-02 — mijoz tanlangan bo'lsa narx toifasiga mos ko'rsatiladi (bazaviy birlik, factor=1). */}
                          {formatMoney(resolveUnitPrice(p, selectedCustomer?.price_type, getProductUnits(p)[0]!.id))}
                        </span>
                        <span
                          className="t-caption"
                          style={{
                            whiteSpace: 'nowrap',
                            color: critical ? 'var(--danger-500)' : 'var(--text-secondary)',
                            fontWeight: critical ? 600 : undefined,
                          }}
                        >
                          {formatQuantity(stockQty, p.unit?.short_name)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>

        {/* ===== O'NG: SAVAT ===== */}
        <Card className="flex flex-col xl:sticky xl:top-0 xl:self-start max-h-[calc(100vh-110px)]">
          <CardHeader
            title="Savat"
            action={
              <div className="row items-center gap-2">
                <Badge>{cart.lines.length} ta mahsulot</Badge>
                <Button variant="ghost" size="sm" onClick={cart.clear}>Tozalash</Button>
              </div>
            }
          />
          <CardBody className="flex flex-col gap-4 flex-1 min-h-0">
            <div className="col gap-1">
              {/* UX-2-FIX (🟡 3-band) — maydon MAJBURIY ekani yulduzcha bilan ko'rinadi. */}
              <label className="label" htmlFor="new-order-customer">
                Mijoz <span style={{ color: 'var(--danger-500)' }}>*</span>
              </label>
              <div className="row items-center gap-2">
                <Select
                  id="new-order-customer"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value ? Number(e.target.value) : '')}
                  className="flex-1"
                  aria-label="Mijoz tanlang"
                >
                  <option value="">Mijoz tanlang</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.full_name}</option>
                  ))}
                </Select>
                {unknownCustomer ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setCustomerId(unknownCustomer.id)}
                  >
                    Noma'lum xaridor
                  </Button>
                ) : null}
                {canCreateCustomer ? (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Yangi mijoz qo'shish"
                    onClick={() => setCustomerModalOpen(true)}
                  >
                    <Plus size={18} />
                  </button>
                ) : null}
              </div>
              {selectedCustomer ? (
                <span className="t-small muted">
                  INN: {selectedCustomer.inn ?? '—'} · Joriy qarz:{' '}
                  <span style={selectedCustomer.debt > 0 ? { color: 'var(--danger-500)', fontWeight: 600 } : undefined}>
                    {formatMoney(selectedCustomer.debt)}
                  </span>
                </span>
              ) : null}
            </div>

            <Select value={effectiveWarehouseId} onChange={handleWarehouseChange}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </Select>

            <div className="flex-1 overflow-y-auto" style={{ minHeight: 0 }}>
              {cart.lines.length === 0 ? (
                <EmptyState title="Savat bo'sh" description="Chapdan mahsulot tanlang" />
              ) : (
                cart.lines.map((line, i) => {
                  const unitOptions = getProductUnits(line.product);
                  const selectedUnit = unitOptions.find((u) => u.id === line.unitId) ?? unitOptions[0]!;
                  const unitPrice = lineUnitPrice(line);
                  return (
                  <div
                    key={line.product.id}
                    className="col gap-1 py-2"
                    style={i < cart.lines.length - 1 ? { borderBottom: '1px solid var(--border)' } : undefined}
                  >
                    <div className="row items-baseline justify-between gap-2">
                      <span className="t-body-strong">{line.product.name}</span>
                      <span className="t-body-strong" style={{ whiteSpace: 'nowrap' }}>
                        {formatMoney(line.quantity * unitPrice)}
                      </span>
                    </div>
                    {/* RET-01 — faqat bazaviydan farqli qo'shimcha birligi bor mahsulotda ko'rinadi */}
                    {unitOptions.length > 1 ? (
                      <Select
                        value={line.unitId}
                        onChange={(e) => cart.setUnit(line.product.id, Number(e.target.value))}
                        aria-label={`${line.product.name} — birlik`}
                        className="w-full"
                      >
                        {unitOptions.map((u) => (
                          <option key={u.id} value={u.id}>{u.name || u.short_name}</option>
                        ))}
                      </Select>
                    ) : null}
                    <div className="row items-center justify-between gap-2">
                      <div className="row items-center gap-1">
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          aria-label="Kamaytirish"
                          onClick={() => cart.decrement(line.product.id)}
                        >
                          <Minus size={14} />
                        </button>
                        <Input
                          type="number"
                          min={0.001}
                          step={selectedUnit.factor_to_base < 1 ? 0.001 : 1}
                          value={line.quantity}
                          onChange={(e) => cart.setQuantity(line.product.id, Number(e.target.value))}
                          className="w-16 text-center"
                          aria-label={`${line.product.name} — miqdor`}
                        />
                        <span className="t-small muted">{selectedUnit.short_name}</span>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          aria-label="Oshirish"
                          onClick={() => cart.increment(line.product.id)}
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                      {/* RET-02 — kassir avtomatik hisoblangan narxni qo'lda o'zgartirishi mumkin */}
                      <Input
                        type="number"
                        min={0}
                        value={unitPrice}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          cart.setPriceOverride(line.product.id, Number.isFinite(next) && next >= 0 ? next : 0);
                        }}
                        className="w-24 text-right"
                        aria-label={`${line.product.name} — narx`}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        aria-label="O'chirish"
                        onClick={() => cart.remove(line.product.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  );
                })
              )}
            </div>

            <div className="col gap-2 p-4" style={{ background: 'var(--neutral-50)', borderRadius: 'var(--r-md)' }}>
              <div className="row items-center justify-between">
                <span className="t-body muted">Oraliq summa</span>
                <Num>{formatMoney(subtotal)}</Num>
              </div>
              <div className="row items-center justify-between">
                <span className="t-body muted">Chegirma</span>
                <Input
                  type="number"
                  min={0}
                  value={discount}
                  onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                  suffix="so'm"
                  className="w-32 text-right"
                  style={{ color: 'var(--danger-500)', fontWeight: 600 }}
                />
              </div>
              <div style={{ height: 1, background: 'var(--border)' }} />
              <div className="row items-center justify-between">
                <span className="t-h3">Jami</span>
                <span style={{ fontSize: 24, fontWeight: 700 }}>{formatMoney(total)}</span>
              </div>
            </div>

            <div className="col gap-2">
              <div className="row gap-2">
                {PAYMENT_METHODS.map((m) => (
                  <Button
                    key={m}
                    type="button"
                    variant={paymentMethod === m ? 'primary' : 'secondary'}
                    className="flex-1"
                    onClick={() => setPaymentMethod(m)}
                  >
                    {PAYMENT_METHOD_LABEL[m]}
                  </Button>
                ))}
              </div>
              <Field label="To'langan summa">
                <Input
                  ref={paidInputRef}
                  type="number"
                  min={0}
                  value={paidAmount}
                  onChange={(e) => setPaidOverride(Math.max(0, Number(e.target.value) || 0))}
                />
              </Field>
              <span className="t-small muted">Qaytim: <strong>{formatMoney(changeAmount)}</strong></span>
            </div>

            <Button
              variant="primary"
              size="lg"
              block
              disabled={submitDisabled}
              loading={createOrder.isPending}
              onClick={handleSubmit}
              title={submitDisabledReason ?? undefined}
            >
              {`Sotuvni yakunlash · ${formatMoney(total)}`}
            </Button>
            {/* UX-2-FIX (🟡 3-band) — tugma nega o'chiq ekani ANIQ yoziladi
                (ilgari hech qanday izoh yo'q edi). */}
            {submitDisabledReason ? (
              <span className="t-small" style={{ color: 'var(--danger-500)' }}>{submitDisabledReason}</span>
            ) : null}
          </CardBody>
        </Card>
      </div>

      <Modal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        title="Yangi mijoz"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCustomerModalOpen(false)}>Bekor qilish</Button>
            <Button variant="primary" loading={createCustomer.isPending} onClick={handleCreateCustomer}>
              Qo'shish
            </Button>
          </>
        }
      >
        <div className="col gap-4">
          <Field label="F.I.Sh. / nomi">
            <Input
              value={newCustomerName}
              onChange={(e) => setNewCustomerName(e.target.value)}
              placeholder="Mijoz nomi"
            />
          </Field>
          <Field label="Turi">
            <Select value={newCustomerType} onChange={(e) => setNewCustomerType(e.target.value as CustomerType)}>
              {CUSTOMER_TYPES.map((t) => (
                <option key={t} value={t}>{CUSTOMER_TYPE_LABEL[t]}</option>
              ))}
            </Select>
          </Field>
          {newCustomerType === 'YURIDIK' ? (
            <Field label="INN">
              <Input
                value={newCustomerInn}
                onChange={(e) => setNewCustomerInn(e.target.value)}
                placeholder="9 ta raqam"
                inputMode="numeric"
                maxLength={9}
              />
            </Field>
          ) : null}
          <Field label="Telefon" optional>
            <Input
              value={newCustomerPhone}
              onChange={(e) => setNewCustomerPhone(e.target.value)}
              placeholder="+998901234567"
            />
          </Field>
        </div>
      </Modal>

      {/*
        DE-FIX band 4 (D/E-bo'lim soha mutaxassisi qabul auditi, RET-03) —
        qarz limiti 409'i ADMIN/MENEJER uchun shu tasdiqlashga aylanadi.
        Mijozning `debt_limit`i O'ZGARMAYDI — faqat shu BITTA sotuvga
        ruxsat beriladi (`allow_over_limit`, server audit yozadi:
        `DEBT_LIMIT_OVERRIDE`). SOTUVCHI uchun bu modal umuman ochilmaydi
        (`canOverrideDebtLimit`) — u faqat oddiy 409 xabarini ko'radi.
      */}
      <ConfirmModal
        open={limitOverrideOpen}
        onClose={() => setLimitOverrideOpen(false)}
        onConfirm={handleConfirmLimitOverride}
        title="Qarz limitidan oshadi"
        description="Bu mijozning qarz limiti oshadi — faqat bu sotuvga ruxsat berasizmi? Mijozning doimiy qarz limiti o'zgarmaydi."
        confirmLabel="Ruxsat berish"
        loading={createOrder.isPending}
      />
    </>
  );
}
