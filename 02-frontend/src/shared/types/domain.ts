/**
 * BINOKOR — domen tiplari.
 *
 * Bu fayl `docs/LOYIHA-BRIEF.md` ning 4-bo'limidagi ma'lumotlar modelini
 * bir-bir takrorlaydi. 3-bosqichda NestJS entity'lari ham aynan shu
 * maydonlar bilan yoziladi — nomlar mos kelishi SHART.
 */

/* ===== ENUM tiplari (brief 4-bo'lim oxiri) ===== */

/**
 * A.4 (ACCEPTANCE-2.md) — `USER_ROLES` ATAYLAB 4 rol bilan QOLADI: bu
 * massiv `UsersPage.tsx`dagi rol tayinlash dropdown'ini quradi (do'kon
 * ADMINi xodimga rol beradi), `SUPERADMIN` esa u yerda TANLANADIGAN qiymat
 * EMAS (platforma darajasi, do'kon ADMINi tayinlay olmaydi — PRM-06 bilan
 * bir xil qoida, backend `UpdateUserDto`/`CreateUserDto`da `SUPERADMIN`
 * ham xuddi shu sababdan `@IsIn` orqali rad etiladi). `UserRole` TIPI esa
 * `SUPERADMIN`ni OLADI — backend javoblarida (masalan audit) bu qiymat
 * kelishi mumkin, frontend buni TURINI xato demasligi uchun.
 */
export const USER_ROLES = ['ADMIN', 'MENEJER', 'OMBORCHI', 'SOTUVCHI'] as const;
export type UserRole = (typeof USER_ROLES)[number] | 'SUPERADMIN';

export const MOVEMENT_TYPES = ['KIRIM', 'CHIQIM', 'KORREKSIYA'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/** RET-05 — ta'minotchi fakturasi holati. */
export const SUPPLY_STATUSES = ['OCHIQ', 'YOPILGAN'] as const;
export type SupplyStatus = (typeof SUPPLY_STATUSES)[number];

/**
 * RET-06 — filiallararo ko'chirish holati. `YUBORILDI` — yuborilgandan
 * qabul/bekor qilingunga qadar bo'lgan yagona "yo'lda" bosqich (backend
 * `WarehouseTransfersService` izohiga qarang — `YOLDA` qiymati sxemada bor,
 * lekin kod darajasida alohida o'tish yo'q).
 */
export const TRANSFER_STATUSES = ['YUBORILDI', 'YOLDA', 'QABUL_QILINDI', 'BEKOR_QILINGAN'] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const CUSTOMER_TYPES = ['JISMONIY', 'YURIDIK'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const ORDER_STATUSES = ['YANGI', 'TASDIQLANGAN', 'YETKAZILGAN', 'BEKOR_QILINGAN'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ['TOLANMAGAN', 'QISMAN', 'TOLANGAN'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ['NAQD', 'PLASTIK', 'OTKAZMA'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** RET-02 — mijoz narx toifasi (ACCEPTANCE.md, D-bo'lim). */
export const PRICE_TYPES = ['CHAKANA', 'USTA', 'ULGURJI'] as const;
export type PriceType = (typeof PRICE_TYPES)[number];

/** RET-08 — to'lov yozuvi turi (`TOLOV` — standart, `QAYTARISH` — bekor qilingan sotuvdan qaytarilgan pul). */
export const PAYMENT_TYPES = ['TOLOV', 'QAYTARISH'] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

/**
 * D3 (ACCEPTANCE.md, D-bo'lim izohi) — yetkazishga tayinlash holati.
 * `OrderStatus` (YANGI/TASDIQLANGAN/...) bilan ARALASHTIRILMAYDI — mustaqil
 * maydon, faqat yetkazuvchi xodimning ish jarayoni uchun.
 */
export const DELIVERY_STATUSES = ['TAYINLANMAGAN', 'TAYINLANDI', 'YETKAZILDI'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — sotuvning fiskal (onlayn-NKM) holati.
 * `SOZLANMAGAN` — fiskal operator ulanmagan (standart, `NullFiscalAdapter`
 * — hech qachon soxta `MUVAFFAQIYATLI` bo'lmaydi). `KUTILMOQDA` — javob
 * kutilmoqda/qayta urinish mumkin. `XATOLIK` — operator rad etdi.
 */
export const FISCAL_STATUSES = ['SOZLANMAGAN', 'KUTILMOQDA', 'MUVAFFAQIYATLI', 'XATOLIK', 'URINISH_TUGADI'] as const;
export type FiscalStatus = (typeof FISCAL_STATUSES)[number];

/** POS-03 (ACCEPTANCE.md, E-bo'lim) — kassa smenasi holati. */
export const CASH_SHIFT_STATUSES = ['OCHIQ', 'YOPIQ'] as const;
export type CashShiftStatus = (typeof CASH_SHIFT_STATUSES)[number];

/** Ombor qoldig'ining holati — hisoblanadigan qiymat, bazada ustun emas. */
export type StockLevel = 'KRITIK' | 'KAM' | 'YETARLI';

/* ===== O'zbekcha yorliqlar — UI da hamma joyda shulardan foydalaniladi ===== */

export const USER_ROLE_LABEL: Record<UserRole, string> = {
  ADMIN: 'Administrator',
  MENEJER: 'Menejer',
  OMBORCHI: 'Omborchi',
  SOTUVCHI: 'Sotuvchi',
  SUPERADMIN: 'Super administrator',
};

export const MOVEMENT_TYPE_LABEL: Record<MovementType, string> = {
  KIRIM: 'Kirim',
  CHIQIM: 'Chiqim',
  KORREKSIYA: 'Korreksiya',
};

export const SUPPLY_STATUS_LABEL: Record<SupplyStatus, string> = {
  OCHIQ: 'Ochiq',
  YOPILGAN: 'Yopilgan',
};

export const TRANSFER_STATUS_LABEL: Record<TransferStatus, string> = {
  YUBORILDI: 'Yuborildi',
  YOLDA: "Yo'lda",
  QABUL_QILINDI: 'Qabul qilindi',
  BEKOR_QILINGAN: 'Bekor qilingan',
};

export const CUSTOMER_TYPE_LABEL: Record<CustomerType, string> = {
  JISMONIY: 'Jismoniy shaxs',
  YURIDIK: 'Yuridik shaxs',
};

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  YANGI: 'Yangi',
  TASDIQLANGAN: 'Tasdiqlangan',
  YETKAZILGAN: 'Yetkazilgan',
  BEKOR_QILINGAN: 'Bekor qilingan',
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  TOLANMAGAN: "To'lanmagan",
  QISMAN: 'Qisman',
  TOLANGAN: "To'langan",
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  NAQD: 'Naqd',
  PLASTIK: 'Plastik',
  OTKAZMA: "O'tkazma",
};

export const PRICE_TYPE_LABEL: Record<PriceType, string> = {
  CHAKANA: 'Chakana',
  USTA: 'Usta',
  ULGURJI: 'Ulgurji',
};

export const PAYMENT_TYPE_LABEL: Record<PaymentType, string> = {
  TOLOV: "To'lov",
  QAYTARISH: 'Qaytarish',
};

export const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  TAYINLANMAGAN: 'Tayinlanmagan',
  TAYINLANDI: 'Tayinlandi',
  YETKAZILDI: 'Yetkazildi',
};

export const FISCAL_STATUS_LABEL: Record<FiscalStatus, string> = {
  SOZLANMAGAN: 'Fiskal: sozlanmagan',
  KUTILMOQDA: 'Fiskal: kutilmoqda',
  MUVAFFAQIYATLI: 'Fiskal: tasdiqlangan',
  XATOLIK: 'Fiskal: xatolik',
  // E1 (ACCEPTANCE.md POS-05, 48 soatlik offlayn-urinish oynasi) — fon-job
  // (`fiscal:retry`) qayta urinish chegarasidan oshgan, qo'lda tekshirish kerak.
  URINISH_TUGADI: "Fiskal: urinish to'xtatildi",
};

export const FISCAL_STATUS_BADGE: Record<FiscalStatus, string> = {
  SOZLANMAGAN: 'badge--qisman',
  KUTILMOQDA: 'badge--yangi',
  MUVAFFAQIYATLI: 'badge--tolangan',
  XATOLIK: 'badge--bekor',
  URINISH_TUGADI: 'badge--bekor',
};

export const STOCK_LEVEL_LABEL: Record<StockLevel, string> = {
  KRITIK: 'Kritik',
  KAM: 'Kam',
  YETARLI: 'Yetarli',
};

/**
 * Badge modifikatori — `shell.css` dagi `.badge--*` klasslariga mos keladi.
 * Dizayn tizimidagi rang xaritasi (brief 8-bo'lim) shu yerda kodga aylanadi.
 */
export const ORDER_STATUS_BADGE: Record<OrderStatus, string> = {
  YANGI: 'badge--yangi',
  TASDIQLANGAN: 'badge--tasdiqlangan',
  YETKAZILGAN: 'badge--yetkazilgan',
  BEKOR_QILINGAN: 'badge--bekor',
};

export const PAYMENT_STATUS_BADGE: Record<PaymentStatus, string> = {
  TOLANMAGAN: 'badge--tolanmagan',
  QISMAN: 'badge--qisman',
  TOLANGAN: 'badge--tolangan',
};

export const MOVEMENT_TYPE_BADGE: Record<MovementType, string> = {
  KIRIM: 'badge--kirim',
  CHIQIM: 'badge--chiqim',
  KORREKSIYA: 'badge--korreksiya',
};

export const SUPPLY_STATUS_BADGE: Record<SupplyStatus, string> = {
  OCHIQ: 'badge--qisman',
  YOPILGAN: 'badge--tolangan',
};

export const TRANSFER_STATUS_BADGE: Record<TransferStatus, string> = {
  YUBORILDI: 'badge--yangi',
  YOLDA: 'badge--qisman',
  QABUL_QILINDI: 'badge--tolangan',
  BEKOR_QILINGAN: 'badge--bekor',
};

export const STOCK_LEVEL_BADGE: Record<StockLevel, string> = {
  KRITIK: 'badge--bekor',
  KAM: 'badge--qisman',
  YETARLI: 'badge--yetkazilgan',
};

export const CASH_SHIFT_STATUS_LABEL: Record<CashShiftStatus, string> = {
  OCHIQ: 'Ochiq',
  YOPIQ: 'Yopiq',
};

export const CASH_SHIFT_STATUS_BADGE: Record<CashShiftStatus, string> = {
  OCHIQ: 'badge--yangi',
  YOPIQ: 'badge--tolangan',
};

/* ADR-13 — how a cash register reaches its receipt printer. */
export const PRINTER_CONNECTIONS = ['BROWSER', 'NETWORK', 'USB'] as const;
export type PrinterConnection = (typeof PRINTER_CONNECTIONS)[number];

export const PRINTER_CONNECTION_LABEL: Record<PrinterConnection, string> = {
  BROWSER: 'Brauzer orqali',
  NETWORK: 'Tarmoq (IP va port)',
  USB: 'USB (lokal)',
};

/** Short prefix for the table cell ("Tarmoq · 192.168.1.200:9100"). */
export const PRINTER_CONNECTION_SHORT: Record<PrinterConnection, string> = {
  BROWSER: 'Brauzer',
  NETWORK: 'Tarmoq',
  USB: 'USB',
};

export const PAPER_WIDTHS = [58, 80] as const;
export type PaperWidth = (typeof PAPER_WIDTHS)[number];

/* ===== Jadval yozuvlari (brief 4.1 – 4.12) ===== */

export interface User {
  id: number;
  full_name: string;
  email: string;
  role: UserRole;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  /** Effective permission codes. Only `GET /auth/me` returns them. */
  permissions?: string[];
  /** `GET /auth/me` only: the store's access is restricted (subscription ended or manual). */
  store_restricted?: boolean;
  /** `GET /users` only: `false` when the caller may not edit or delete this account. */
  manageable?: boolean;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  description: string | null;
  created_at: string;
  /** Qulaylik uchun — serverdan `relations` bilan keladi */
  parent?: Pick<Category, 'id' | 'name'> | null;
  product_count?: number;
}

export interface Unit {
  id: number;
  name: string;
  short_name: string;
}

export interface Supplier {
  id: number;
  name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  inn: string | null;
  is_active: boolean;
  created_at: string;
  product_count?: number;
  /** RET-05 — `Σsupplies.total_amount − Σsupplier_payments.amount`, `GET /suppliers`/`:id` da keladi. */
  debt?: number;
}

export interface Warehouse {
  id: number;
  name: string;
  address: string | null;
  manager_id: number | null;
  is_active: boolean;
  created_at: string;
  manager?: Pick<User, 'id' | 'full_name'> | null;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  category_id: number;
  unit_id: number;
  supplier_id: number | null;
  purchase_price: number;
  /** Omitted for OMBORCHI (ADR-12). */
  sale_price?: number;
  min_stock: number;
  description: string | null;
  image_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  category?: Pick<Category, 'id' | 'name'>;
  unit?: Unit;
  supplier?: Pick<Supplier, 'id' | 'name'> | null;
  /** Barcha omborlar bo'yicha yig'indi qoldiq — server hisoblab beradi */
  total_stock?: number;
  stock_level?: StockLevel;
  /**
   * DAT-04 — `GET /products?warehouseId=<id>` so'ralganda bor: SHU OMBORDAGI
   * qoldiq (`NewOrderPage.tsx` shundan foydalanadi, alohida `/stock?limit=200`
   * so'rovi o'rniga). `warehouseId` berilmagan so'rovda `undefined`.
   */
  warehouse_stock?: number;
  /**
   * RET-01 — qoldiq saqlanadigan bazaviy birlik. Eski/mock javoblarda
   * bo'lmasligi mumkin — shuning uchun ixtiyoriy; frontend bo'lmasa
   * `unit_id`ga tushadi (regress yo'q, `NewOrderPage.tsx`ga qarang).
   */
  base_unit_id?: number;
  /**
   * RET-01 — sotuvda tanlash mumkin bo'lgan birliklar (bazaviy + qo'shimcha
   * konvertatsiyalar). Bo'lmasa (eski/mock javob) — mahsulot bitta birlik
   * bilan ishlaydi (regress yo'q).
   */
  units?: { id: number; name: string; short_name: string; factor_to_base: number }[];
  /**
   * RET-02 — narx toifasi bo'yicha narx. Yozuvi yo'q toifa xaritada YO'Q —
   * frontend `sale_price`ga fallback qiladi (`resolveUnitPrice`).
   */
  prices?: Partial<Record<PriceType, number>>;
  /**
   * POS-04 (ACCEPTANCE.md, E-bo'lim) — 17 raqamli MXIK/IKPU kodi. `null` —
   * "to'ldirilmagan" (UI shunday belgi ko'rsatadi). Eski/mock javoblarda
   * bo'lmasligi mumkin — ixtiyoriy, regress yo'q.
   */
  mxik_code?: string | null;
  package_code?: string | null;
  /** POS-04 — QQS stavkasi (%). `0` — QQSsiz ("ozod") tovar. */
  vat_percent?: number;
  /** POS-04 — `true` (standart): narx QQS bilan ko'rsatilgan (ichidan). */
  price_includes_vat?: boolean;
  /**
   * POS-01 (ACCEPTANCE.md, E-bo'lim) — skanerdan o'qiladigan tashqi
   * shtrix-kod (EAN-8/13, UPC). `null`/`undefined` — hali kiritilmagan.
   * `sku` (ichki BINOKOR kodi) bilan ARALASHTIRILMAYDI.
   */
  barcode?: string | null;
}

export interface Stock {
  id: number;
  product_id: number;
  warehouse_id: number;
  quantity: number;
  updated_at: string;
  product?: Product;
  warehouse?: Pick<Warehouse, 'id' | 'name'>;
}

export interface StockMovement {
  id: number;
  product_id: number;
  warehouse_id: number;
  type: MovementType;
  quantity: number;
  /** Omitted for OMBORCHI (ADR-12). */
  unit_price?: number;
  reference_type: 'ORDER' | 'SUPPLY' | 'MANUAL' | 'TRANSFER' | null;
  reference_id: number | null;
  note: string | null;
  user_id: number;
  created_at: string;
  /** RET-07 — faqat `type==='KORREKSIYA'` da ma'noga ega: `true`=qoldiqqa qo'shildi. */
  is_increase?: boolean | null;
  product?: Pick<Product, 'id' | 'name' | 'sku'> & { unit?: Unit };
  warehouse?: Pick<Warehouse, 'id' | 'name'>;
  user?: Pick<User, 'id' | 'full_name'>;
}

/* ===== RET-05: ta'minotchi fakturalari va to'lovlari ===== */

export interface SupplyItem {
  id: number;
  supply_id: number;
  product_id: number;
  quantity: number;
  purchase_price: number;
  total_price: number;
  product?: Pick<Product, 'id' | 'name' | 'sku'> & { unit?: Unit };
}

export interface Supply {
  id: number;
  supplier_id: number;
  warehouse_id: number;
  invoice_number: string;
  total_amount: number;
  paid_amount: number;
  status: SupplyStatus;
  note: string | null;
  created_by: number;
  created_at: string;
  supplier?: Pick<Supplier, 'id' | 'name'>;
  warehouse?: Pick<Warehouse, 'id' | 'name'>;
  created_by_user?: Pick<User, 'id' | 'full_name'>;
  items?: SupplyItem[];
  item_count?: number;
}

export interface SupplierPayment {
  id: number;
  supplier_id: number;
  amount: number;
  user_id: number;
  paid_at: string;
  note: string | null;
}

export interface SupplierStatementLine {
  date: string;
  type: 'FAKTURA' | 'TOLOV';
  reference: string;
  amount: number;
  balance: number;
}

export interface SupplierStatement {
  supplier: Pick<Supplier, 'id' | 'name'>;
  from: string | null;
  to: string | null;
  opening_balance: number;
  lines: SupplierStatementLine[];
  closing_balance: number;
}

/* ===== RET-06: filiallararo tovar ko'chirish ===== */

export interface WarehouseTransferItem {
  id: number;
  transfer_id: number;
  product_id: number;
  quantity: number;
  received_quantity: number | null;
  product?: Pick<Product, 'id' | 'name' | 'sku'> & { unit?: Unit };
}

export interface WarehouseTransfer {
  id: number;
  from_warehouse_id: number;
  to_warehouse_id: number;
  status: TransferStatus;
  sent_by: number;
  received_by: number | null;
  sent_at: string;
  received_at: string | null;
  note: string | null;
  from_warehouse?: Pick<Warehouse, 'id' | 'name'>;
  to_warehouse?: Pick<Warehouse, 'id' | 'name'>;
  sender?: Pick<User, 'id' | 'full_name'>;
  receiver?: Pick<User, 'id' | 'full_name'> | null;
  items?: WarehouseTransferItem[];
  item_count?: number;
}

export interface Customer {
  id: number;
  full_name: string;
  type: CustomerType;
  phone: string | null;
  email: string | null;
  address: string | null;
  inn: string | null;
  debt: number;
  /** RET-02 — mijoz narx toifasi. Mock/eski javoblarda yo'q bo'lsa CHAKANA deb qabul qilinadi. */
  price_type?: PriceType;
  /** RET-03 — kredit limiti (`0`/berilmagan = limitsiz) va nasiya to'lov muddati (kun). */
  debt_limit?: number;
  default_payment_days?: number;
  created_at: string;
  updated_at: string;
  order_count?: number;
  total_purchase?: number;
  last_order_at?: string | null;
}

export interface OrderItem {
  id: number;
  order_id: number;
  product_id: number;
  quantity: number;
  /** RET-01 — sotuv paytida tanlangan birlik. Eski yozuvlar/mockda bo'lmasligi mumkin. */
  unit_id?: number;
  unit?: Unit;
  /** Money fields of an item are omitted for OMBORCHI (ADR-12). */
  unit_price?: number;
  /**
   * DE-FIX band 3 (D/E-bo'lim soha mutaxassisi qabul auditi) — mijoz narx
   * toifasi bo'yicha avtomatik hisoblangan "standart" narx. `unit_price !==
   * list_price` — kassir qo'lda o'zgartirgan (faqat ADMIN/MENEJER uchun
   * `OrderDetailPage.tsx`da chizilgan narx bilan ko'rsatiladi). Eski
   * yozuvlar/mockda yo'q bo'lsa `undefined` — farq ko'rsatilmaydi (regress yo'q).
   */
  list_price?: number;
  total_price?: number;
  /** POS-04 — sotuv paytidagi QQS stavkasi (snapshot). Eski yozuvlar/mockda yo'q bo'lsa 0. */
  vat_percent?: number;
  /** POS-04 — `total_price` ichidagi/ustidagi QQS summasi (snapshot). */
  vat_amount?: number;
  /**
   * DE-FIX band 1 (POS-02) — chek qatorida kichik shriftda ko'rsatish uchun
   * `mxik_code`/`barcode` ham qo'shildi (`Product`dagi bilan BIR XIL ma'no).
   */
  product?: Pick<Product, 'id' | 'name' | 'sku' | 'mxik_code' | 'barcode'> & { unit?: Unit };
}

export interface Payment {
  id: number;
  order_id: number;
  amount: number;
  method: PaymentMethod;
  /** RET-08 — `TOLOV` (standart) yoki `QAYTARISH`. Eski yozuvlar/mockda yo'q bo'lsa TOLOV deb qabul qilinadi. */
  type?: PaymentType;
  user_id: number;
  paid_at: string;
  note: string | null;
  user?: Pick<User, 'id' | 'full_name'>;
}

export interface Order {
  id: number;
  order_number: string;
  customer_id: number;
  warehouse_id: number;
  user_id: number;
  status: OrderStatus;
  /** payment_status..paid_amount are omitted for OMBORCHI (ADR-12). */
  payment_status?: PaymentStatus;
  subtotal?: number;
  discount?: number;
  total_amount?: number;
  paid_amount?: number;
  note: string | null;
  /** RET-03 — nasiya to'lov muddati; to'liq to'langan sotuvda `null`. Eski yozuvlarda yo'q bo'lishi mumkin. */
  due_date?: string | null;
  /**
   * D3 — yetkazishga tayinlash. Eski yozuvlarda (mock/eski javob) yo'q
   * bo'lishi mumkin, shuning uchun hammasi ixtiyoriy — `delivery_status`
   * yo'q bo'lsa `'TAYINLANMAGAN'` deb qabul qilinadi (`OrderDetailPage.tsx`).
   */
  delivery_user_id?: number | null;
  delivery_status?: DeliveryStatus;
  delivery_assigned_at?: string | null;
  delivery_completed_at?: string | null;
  /** POS-04 — SUM(order_items.vat_amount) snapshot. Eski yozuvlar/mockda yo'q bo'lsa 0. */
  vat_total?: number;
  /** POS-05 — fiskal (onlayn-NKM) holati. Eski yozuvlar/mockda yo'q bo'lsa "SOZLANMAGAN" deb talqin qilinadi. */
  fiscal_status?: FiscalStatus;
  /**
   * ADR-13 — the register of the creator's own open shift, set by the server
   * when the order is created; `null` for a sale without a register shift.
   * Optional: older responses lack it.
   */
  cash_register_id?: number | null;
  cash_register?: Pick<CashRegister, 'id' | 'name'> | null;
  created_at: string;
  updated_at: string;
  /**
   * `address` FAQAT bitta buyurtma tafsilotida (`GET /orders/:id`), va
   * FAQAT tayinlangan OMBORCHI uchun ochiladi (kontekstli PII istisnosi) —
   * ro'yxatda (`GET /orders`) hech qachon kelmaydi.
   * Without `customers.read` the backend omits every contact field (`phone`,
   * `address`, ...); only `id`, `full_name` and `type` remain.
   */
  customer?: Pick<Customer, 'id' | 'full_name' | 'type'> & { phone?: string | null; address?: string | null };
  warehouse?: Pick<Warehouse, 'id' | 'name'>;
  user?: Pick<User, 'id' | 'full_name'>;
  delivery_user?: Pick<User, 'id' | 'full_name'>;
  items?: OrderItem[];
  payments?: Payment[];
  item_count?: number;
}

/* ===== POS-03: kassa smenasi (X/Z hisobot) ===== */

export interface CashShift {
  id: number;
  warehouse_id: number;
  opened_by: number;
  opened_at: string;
  starting_cash: number;
  closed_by: number | null;
  closed_at: string | null;
  /** Ochiq smenada JONLI hisoblanadi (X-hisobot) — yopilganda muhrlanadi (Z-hisobot). */
  expected_cash: number | null;
  /** `is_forced=true` bo'lsa `null` ("tasdiqlanmagan"). */
  actual_cash: number | null;
  difference: number | null;
  status: CashShiftStatus;
  /** ADMIN majburan yopgan — `actual_cash`/`difference` yo'q. */
  is_forced: boolean;
  warehouse?: Pick<Warehouse, 'id' | 'name'>;
  opened_by_user?: Pick<User, 'id' | 'full_name'>;
  closed_by_user?: Pick<User, 'id' | 'full_name'> | null;
  /** ADR-13 — `null` for a shift opened in a warehouse without registers. */
  cash_register_id: number | null;
  cash_register: Pick<CashRegister, 'id' | 'name' | 'paper_width' | 'printer_connection'> | null;
}

/* ===== ADR-13: kassa apparatlari va do'kon rekvizitlari ===== */

export interface CashRegister {
  id: number;
  warehouse_id: number;
  warehouse: Pick<Warehouse, 'id' | 'name'> | null;
  /** Unique inside its warehouse. */
  name: string;
  printer_connection: PrinterConnection;
  /** IPv4 or hostname; set for `NETWORK` only. */
  printer_host: string | null;
  /** 9100–9109 (RAW/JetDirect); set for `NETWORK` only. */
  printer_port: number | null;
  /** OS printer name for `USB` (used by the desktop app). */
  printer_name: string | null;
  paper_width: PaperWidth;
  /** Kassa zavod raqami. */
  serial_number: string | null;
  fiscal_module_number: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** `GET/PATCH /store/requisites` — the current store's legal details for receipts. */
export interface StoreRequisites {
  legal_name: string | null;
  inn: string | null;
  address: string | null;
  phone: string | null;
}

/* ===== Hisobot javoblari (brief 6-bo'lim) ===== */

/**
 * `monthly_sales`/`monthly_sales_delta`/`unpaid_amount`/`unpaid_delta` —
 * moliyaviy KPI. Backend (`ReportsService.dashboard`, `canSeeFinancialKpi`)
 * OMBORCHI uchun bu maydonlarni javobdan BUTUNLAY olib tashlaydi (SEC-02/
 * SEC-05 bilan bir xil niqoblash uslubi — UI'da yashirish yetarli emas),
 * shuning uchun ixtiyoriy (`?`). `DashboardPage.tsx` ularni rol bo'yicha
 * (`canSeeRevenueKpi`/`canSeeDebtKpi`) shartli render qiladi, shunday qilib
 * maydon yo'qligida ham yiqilmaydi.
 */
export interface DashboardReport {
  monthly_sales?: number;
  monthly_sales_delta?: number;
  /** Omitted without `customers.read` (OMBORCHI, ADR-12). */
  active_customers?: number;
  active_customers_delta?: number;
  low_stock_count: number;
  low_stock_delta: number;
  unpaid_amount?: number;
  unpaid_delta?: number;
  /**
   * Omitted for OMBORCHI; for SOTUVCHI it covers own sales only. The chart
   * reads `GET /reports/sales-chart`; the field only signals visibility.
   */
  sales_chart?: { month: string; amount: number }[];
  category_share?: { name: string; amount: number; percent: number }[];
  /** Absent without `orders.read`; the customer `phone` is absent without `customers.read`. */
  recent_orders?: Order[];
  low_stock_items: {
    product_id: number;
    product_name: string;
    warehouse_name: string;
    quantity: number;
    min_stock: number;
    unit: string;
  }[];
}

export const SALES_CHART_RANGES = ['month', 'quarter', 'year'] as const;
export type SalesChartRange = (typeof SALES_CHART_RANGES)[number];

/**
 * `GET /reports/sales-chart?range=` — `month`: 30 daily points (`YYYY-MM-DD`),
 * `quarter`: 13 weekly points (Monday, `YYYY-MM-DD`), `year`: 12 monthly
 * points (`YYYY-MM`). Oldest first. For SOTUVCHI it covers own sales only.
 */
export interface SalesChartReport {
  range: SalesChartRange;
  points: { period: string; amount: number }[];
}

export interface SalesReport {
  total_revenue: number;
  order_count: number;
  average_check: number;
  net_profit: number;
  net_profit_delta: number;
  /** RET-08 — naqd oqimi (`payments`dan TOLOV/QAYTARISH ayirmasi), `total_revenue`dan farqli. */
  net_cash_flow?: number;
  /** POS-04 — tanlangan davrdagi QQS yig'indisi (`order_items.vat_amount`, MUHRLANGAN qiymat). */
  vat_total?: number;
  monthly: { month: string; revenue: number; profit: number }[];
  top_products: {
    product_id: number;
    name: string;
    quantity: number;
    unit: string;
    revenue: number;
  }[];
  /** Absent without `customers.read`. */
  top_customers?: {
    customer_id: number;
    full_name: string;
    order_count: number;
    total: number;
  }[];
}

/* ===== SYS-02: Audit jurnali ===== */

/** `GET /audit-logs` (faqat ADMIN) qaytaradigan bitta yozuv. */
export interface AuditLog {
  id: number;
  user_id: number | null;
  user_role: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  method: string;
  path: string;
  status_code: number;
  ip_address: string | null;
  user_agent: string | null;
  summary: string | null;
  /** O'zgarishdan OLDINGI holat — faqat o'zgargan maydonlar. `CREATE` uchun `null`. */
  old_value: Record<string, unknown> | null;
  /** O'zgarishdan KEYINGI holat — faqat o'zgargan maydonlar. `DELETE` uchun `null`. */
  new_value: Record<string, unknown> | null;
  created_at: string;
  user?: Pick<User, 'id' | 'full_name' | 'email'> | null;
  /**
   * AUD-02 (ACCEPTANCE-2.md, A.7) — do'kon darajasidagi amal uchun
   * to'ldiriladi, platforma darajasidagi amal uchun `null` (masalan
   * do'kon yaratish, SUPERADMIN tomonidan). ADMIN uchun bu ustun hech
   * qachon o'qilgan JAVOBDA farq qilmaydi (har doim o'z do'koni), lekin
   * backend HAR doim qaytaradi — ixtiyoriy, eski/mock javoblarda bo'lmasa
   * ham regressiya yo'q.
   */
  store_id?: number | null;
  /** AUD-02 — `store_id IS NULL` bo'lsa `null` ("Platforma" matni UI tomonida qo'shiladi). */
  store?: Pick<SuperadminStore, 'id' | 'name'> | null;
}

/* ===== SA-01..SA-10: Superadmin paneli (ACCEPTANCE-2.md, SA-PANEL-SPEC.md) ===== */

/**
 * SA-01/SA-02 — `GET /superadmin/stores` ro'yxat qatori. Agregatlar
 * (`employee_count`/`active_warehouse_count`/`last_sale_at`) backend
 * tomonidan N+1 SIZ, batch so'rovlar bilan hisoblanadi (`SuperadminStoresService`).
 */
export interface SuperadminStore {
  id: number;
  name: string;
  legal_name: string | null;
  inn: string | null;
  address: string | null;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  employee_count: number;
  active_warehouse_count: number;
  last_sale_at: string | null;
  /** ADR-16 — obuna tugagani yoki qo'lda cheklangani; ro'yxatda belgi chiqadi. */
  access_restricted?: boolean;
  restricted_reason?: 'SUBSCRIPTION_EXPIRED' | 'MANUAL' | null;
}

/** SA-02 — `GET /superadmin/stores/:id` dagi `staff[]` elementi. */
export interface SuperadminStoreStaff {
  id: number;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  assigned_at: string;
}

export interface SuperadminStoreDetail extends SuperadminStore {
  staff: SuperadminStoreStaff[];
}

/** SA-04 — `GET/POST /superadmin/users/:id/stores` javobidagi biriktirish yozuvi. */
export interface SuperadminStoreAssignment {
  id: number;
  name: string;
  is_active: boolean;
  assigned_at: string;
}

/**
 * SA-03/SA-05 — platforma darajasidagi foydalanuvchi.
 *
 * OCHIQ BAND (SA-frontend hisobotiga qarang): backend'da HOZIRCHA
 * `GET /superadmin/users` (ro'yxat) va `GET /superadmin/users/:id` (bitta
 * foydalanuvchi) endpointlari YO'Q — faqat `POST /superadmin/users`
 * (yaratish) va `.../:id/stores` (biriktirish) mavjud
 * (`superadmin-users.controller.ts` tasdiqlangan). Bu tur va unga
 * tayanadigan `superadmin.api.ts` ichidagi so'rovlar backend shu
 * endpointlarni qo'shgandan keyin ishlaydi — frontend TAYYOR, lekin
 * haqiqiy integratsiya shu ikki endpointga bog'liq.
 */
export interface PlatformUser {
  id: number;
  full_name: string;
  email: string;
  role: UserRole;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  /** Ro'yxat sahifasida chip sifatida ko'rsatish uchun — 0 ta bo'lsa "Biriktirilmagan" (SA-05). */
  stores?: SuperadminStoreAssignment[];
}

/** PRM-01 — `GET /superadmin/permissions` ruxsat kataloogi yozuvi. */
export interface PermissionCatalogItem {
  code: string;
  description: string;
  created_at: string;
}

/** PRM-02 — foydalanuvchi darajasida qo'lda berilgan/taqiqlangan ruxsat. */
export interface UserPermissionOverride {
  store_id: number;
  permission_code: string;
  granted: boolean;
  granted_by: number | null;
  granted_at: string;
}

/** PRM-02 — `GET /superadmin/users/:id/permissions`: rol standarti VA override'lar ALOHIDA. */
export interface UserPermissionsView {
  user_id: number;
  role: UserRole;
  role_permissions: string[];
  overrides: UserPermissionOverride[];
}

/* ===== Autentifikatsiya ===== */

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
}

export interface AuthResponse extends AuthTokens {
  user: User;
}

/**
 * SA-05 — `POST /auth/login` javobi, foydalanuvchi FAOL lekin hech qanday
 * do'konga biriktirilmagan bo'lsa (token YO'Q).
 */
export interface BlockedLoginResponse {
  blocked: true;
  message: string;
}

/**
 * SA-06 — `POST /auth/login` javobi, 2+ do'konga biriktirilgan foydalanuvchi
 * uchun (token YO'Q, `preauth_token` FAQAT `POST /auth/select-store` uchun
 * yaroqli, 2 daqiqa). `stores[]` elementida `is_active` YO'Q (backend
 * `login()` faqat `{id, name}` qaytaradi) — shuning uchun `is_active`
 * ixtiyoriy: hozircha har doim `undefined`, backend buni qo'shsa UI
 * avtomatik "nofaol" belgisini ko'rsata boshlaydi (pastga, LoginPage).
 */
export interface PendingStoreSelectionResponse {
  pending_store_selection: true;
  stores: Array<{ id: number; name: string; is_active?: boolean }>;
  preauth_token: string;
}
