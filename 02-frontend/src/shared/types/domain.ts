/**
 * BINOKOR — domen tiplari.
 *
 * Bu fayl `docs/LOYIHA-BRIEF.md` ning 4-bo'limidagi ma'lumotlar modelini
 * bir-bir takrorlaydi. 3-bosqichda NestJS entity'lari ham aynan shu
 * maydonlar bilan yoziladi — nomlar mos kelishi SHART.
 */

/* ===== ENUM tiplari (brief 4-bo'lim oxiri) ===== */

export const USER_ROLES = ['ADMIN', 'MENEJER', 'OMBORCHI', 'SOTUVCHI'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const MOVEMENT_TYPES = ['KIRIM', 'CHIQIM', 'KORREKSIYA'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const CUSTOMER_TYPES = ['JISMONIY', 'YURIDIK'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const ORDER_STATUSES = ['YANGI', 'TASDIQLANGAN', 'YETKAZILGAN', 'BEKOR_QILINGAN'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ['TOLANMAGAN', 'QISMAN', 'TOLANGAN'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ['NAQD', 'PLASTIK', 'OTKAZMA'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Ombor qoldig'ining holati — hisoblanadigan qiymat, bazada ustun emas. */
export type StockLevel = 'KRITIK' | 'KAM' | 'YETARLI';

/* ===== O'zbekcha yorliqlar — UI da hamma joyda shulardan foydalaniladi ===== */

export const USER_ROLE_LABEL: Record<UserRole, string> = {
  ADMIN: 'Administrator',
  MENEJER: 'Menejer',
  OMBORCHI: 'Omborchi',
  SOTUVCHI: 'Sotuvchi',
};

export const MOVEMENT_TYPE_LABEL: Record<MovementType, string> = {
  KIRIM: 'Kirim',
  CHIQIM: 'Chiqim',
  KORREKSIYA: 'Korreksiya',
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

export const STOCK_LEVEL_BADGE: Record<StockLevel, string> = {
  KRITIK: 'badge--bekor',
  KAM: 'badge--qisman',
  YETARLI: 'badge--yetkazilgan',
};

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
  sale_price: number;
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
  unit_price: number;
  reference_type: 'ORDER' | 'SUPPLY' | 'MANUAL' | null;
  reference_id: number | null;
  note: string | null;
  user_id: number;
  created_at: string;
  product?: Pick<Product, 'id' | 'name' | 'sku'> & { unit?: Unit };
  warehouse?: Pick<Warehouse, 'id' | 'name'>;
  user?: Pick<User, 'id' | 'full_name'>;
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
  unit_price: number;
  total_price: number;
  product?: Pick<Product, 'id' | 'name' | 'sku'> & { unit?: Unit };
}

export interface Payment {
  id: number;
  order_id: number;
  amount: number;
  method: PaymentMethod;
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
  payment_status: PaymentStatus;
  subtotal: number;
  discount: number;
  total_amount: number;
  paid_amount: number;
  note: string | null;
  created_at: string;
  updated_at: string;
  customer?: Pick<Customer, 'id' | 'full_name' | 'type' | 'phone'>;
  warehouse?: Pick<Warehouse, 'id' | 'name'>;
  user?: Pick<User, 'id' | 'full_name'>;
  items?: OrderItem[];
  payments?: Payment[];
  item_count?: number;
}

/* ===== Hisobot javoblari (brief 6-bo'lim) ===== */

export interface DashboardReport {
  monthly_sales: number;
  monthly_sales_delta: number;
  active_customers: number;
  active_customers_delta: number;
  low_stock_count: number;
  low_stock_delta: number;
  unpaid_amount: number;
  unpaid_delta: number;
  sales_chart: { month: string; amount: number }[];
  category_share: { name: string; amount: number; percent: number }[];
  recent_orders: Order[];
  low_stock_items: {
    product_id: number;
    product_name: string;
    warehouse_name: string;
    quantity: number;
    min_stock: number;
    unit: string;
  }[];
}

export interface SalesReport {
  total_revenue: number;
  order_count: number;
  average_check: number;
  net_profit: number;
  net_profit_delta: number;
  monthly: { month: string; revenue: number; profit: number }[];
  top_products: {
    product_id: number;
    name: string;
    quantity: number;
    unit: string;
    revenue: number;
  }[];
  top_customers: {
    customer_id: number;
    full_name: string;
    order_count: number;
    total: number;
  }[];
}

/* ===== Autentifikatsiya ===== */

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
}

export interface AuthResponse extends AuthTokens {
  user: User;
}
