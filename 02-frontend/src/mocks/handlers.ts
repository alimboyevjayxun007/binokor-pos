/**
 * Mock API — brief 6-bo'limidagi shartnomani bir-bir bajaradi.
 *
 * Muhim: javob formati, status kodlari va xato matnlari 3-bosqichda yoziladigan
 * NestJS backend bilan AYNAN bir xil bo'lishi kerak. Shunda 4-bosqichda mockni
 * o'chirish kifoya — frontend kodiga tegilmaydi.
 */
import { HttpResponse, http, delay } from 'msw';
import {
  DEMO_PASSWORD, auditLogs, cashRegisters, cashShifts, storeRequisites, customers, categories, movements, orderItems, orders,
  payments, products, stock, suppliers, supplierPayments, supplies, supplyItems, units, users,
  warehouses, warehouseTransfers, warehouseTransferItems, nextId,
} from './db';
import {
  canPayCustomerDebt, hidesMoney, maskDashboard, maskMovementMoney, maskOrderCustomer, maskOrderMoney, maskProductMoney,
  maskSalesReport, maskStockRow, maskStockSummary,
} from './masking';
import type { CashRegisterRow } from './db';
import { rolePermissions } from './permissions';
import { classifyAbc } from './abc';
import { createSubscriptionHandlers, isStoreRestricted } from './subscription';
import { PRINTER_PORT_MESSAGE, isValidPrinterHost, isValidPrinterPort } from '@/features/cash-registers/printer';
import type {
  AuditLog, CashRegister, CashShift, Category, Customer, DashboardReport, Order, OrderItem, Product, SalesChartRange,
  SalesChartReport, SalesReport, StockLevel, StockMovement, StoreRequisites, Supplier, Supply, SupplyItem, User, Warehouse, WarehouseTransfer,
} from '@/shared/types/domain';
import type { PermissionCode } from '@/shared/types/permissions';

const BASE = '/api/v1';

/* ===== Javob yordamchilari ===== */

const ok = <T>(data: T, status = 200) => HttpResponse.json({ data }, { status });

function list<T>(rows: T[], url: URL) {
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1));
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') ?? 20)));
  const total = rows.length;
  const start = (page - 1) * limit;
  return HttpResponse.json({
    data: rows.slice(start, start + limit),
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
}

function fail(status: number, message: string, error: string, path: string, code?: string) {
  return HttpResponse.json(
    { statusCode: status, message, error, path, timestamp: new Date().toISOString(), ...(code ? { code } : {}) },
    { status },
  );
}

const notFound = (path: string, what = "So'ralgan ma'lumot topilmadi") =>
  fail(404, what, 'Not Found', path);

const conflict = (path: string, message: string) => fail(409, message, 'Conflict', path);

/** `?search=` bo'yicha bir nechta maydonda qidirish. */
function search<T>(rows: T[], url: URL, fields: (keyof T)[]): T[] {
  const q = url.searchParams.get('search')?.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((row) =>
    fields.some((f) => String(row[f] ?? '').toLowerCase().includes(q)),
  );
}

/** `?sortBy=&sortOrder=` bo'yicha tartiblash. */
function sort<T extends object>(rows: T[], url: URL, fallback: keyof T): T[] {
  const by = url.searchParams.get('sortBy') ?? String(fallback);
  const dir = url.searchParams.get('sortOrder') === 'ASC' ? 1 : -1;
  const valueOf = (row: T) => (row as Record<string, unknown>)[by];
  return [...rows].sort((a, b) => {
    const left = valueOf(a);
    const right = valueOf(b);
    if (typeof left === 'number' && typeof right === 'number') return (left - right) * dir;
    return String(left ?? '').localeCompare(String(right ?? ''), 'uz') * dir;
  });
}

/* ===== Bog'lanishlarni to'ldirish (serverdagi `relations` o'rnini bosadi) ===== */

const unitOf = (id: number) => units.find((u) => u.id === id);
const categoryOf = (id: number) => categories.find((c) => c.id === id);
const supplierOf = (id: number | null) => (id ? suppliers.find((s) => s.id === id) ?? null : null);
const warehouseOf = (id: number) => warehouses.find((w) => w.id === id);
const userOf = (id: number) => users.find((u) => u.id === id);
const customerOf = (id: number) => customers.find((c) => c.id === id);

/** RET-05 — `Σsupplies.total_amount − Σsupplier_payments.amount`. */
const supplierDebt = (supplierId: number): number => {
  const owed = supplies.filter((s) => s.supplier_id === supplierId).reduce((sum, s) => sum + s.total_amount, 0);
  const paid = supplierPayments.filter((p) => p.supplier_id === supplierId).reduce((sum, p) => sum + p.amount, 0);
  return owed - paid;
};

function hydrateSupply(supply: Supply, withItems = false): Supply {
  const supplier = suppliers.find((s) => s.id === supply.supplier_id);
  const warehouse = warehouseOf(supply.warehouse_id);
  const result: Supply = {
    ...supply,
    supplier: supplier ? { id: supplier.id, name: supplier.name } : undefined,
    warehouse: warehouse ? { id: warehouse.id, name: warehouse.name } : undefined,
    created_by_user: userOf(supply.created_by)
      ? { id: supply.created_by, full_name: userOf(supply.created_by)!.full_name }
      : undefined,
    item_count: supplyItems.filter((i) => i.supply_id === supply.id).length,
  };
  if (withItems) {
    result.items = supplyItems.filter((i) => i.supply_id === supply.id).map((item) => {
      const product = products.find((p) => p.id === item.product_id);
      return {
        ...item,
        product: product ? { id: product.id, name: product.name, sku: product.sku, unit: unitOf(product.unit_id) } : undefined,
      };
    });
  }
  return result;
}

function hydrateTransfer(transfer: WarehouseTransfer, withItems = false): WarehouseTransfer {
  const from = warehouseOf(transfer.from_warehouse_id);
  const to = warehouseOf(transfer.to_warehouse_id);
  const result: WarehouseTransfer = {
    ...transfer,
    from_warehouse: from ? { id: from.id, name: from.name } : undefined,
    to_warehouse: to ? { id: to.id, name: to.name } : undefined,
    sender: userOf(transfer.sent_by) ? { id: transfer.sent_by, full_name: userOf(transfer.sent_by)!.full_name } : undefined,
    receiver: transfer.received_by && userOf(transfer.received_by)
      ? { id: transfer.received_by, full_name: userOf(transfer.received_by)!.full_name }
      : null,
    item_count: warehouseTransferItems.filter((i) => i.transfer_id === transfer.id).length,
  };
  if (withItems) {
    result.items = warehouseTransferItems.filter((i) => i.transfer_id === transfer.id).map((item) => {
      const product = products.find((p) => p.id === item.product_id);
      return {
        ...item,
        product: product ? { id: product.id, name: product.name, sku: product.sku, unit: unitOf(product.unit_id) } : undefined,
      };
    });
  }
  return result;
}

function totalStock(productId: number): number {
  return stock.filter((s) => s.product_id === productId).reduce((sum, s) => sum + s.quantity, 0);
}

export function stockLevel(quantity: number, minStock: number): StockLevel {
  if (minStock <= 0) return 'YETARLI';
  if (quantity <= minStock) return 'KRITIK';
  if (quantity <= minStock * 1.25) return 'KAM';
  return 'YETARLI';
}

/**
 * `min_stock` — bitta OMBOR uchun kritik chegara (qayta buyurtma nuqtasi),
 * jami qoldiq uchun emas. Shuning uchun mahsulotning umumiy holati eng yomon
 * ombordagi holat bo'yicha aniqlanadi: bitta filialda tugab qolgan bo'lsa,
 * boshqasida ko'p bo'lsa ham bu muammo — mijozga o'sha filialda sotib
 * bo'lmaydi.
 */
const LEVEL_RANK: Record<StockLevel, number> = { KRITIK: 0, KAM: 1, YETARLI: 2 };

function worstStockLevel(productId: number, minStock: number): StockLevel {
  const rows = stock.filter((s) => s.product_id === productId);
  if (rows.length === 0) return 'KRITIK';
  return rows
    .map((row) => stockLevel(row.quantity, minStock))
    .reduce((worst, level) => (LEVEL_RANK[level] < LEVEL_RANK[worst] ? level : worst), 'YETARLI' as StockLevel);
}

/**
 * DAT-04 — `warehouseId` berilsa, javobga SHU OMBORDAGI qoldiq
 * (`warehouse_stock`) ham qo'shiladi (`NewOrderPage.tsx` shundan
 * foydalanadi, alohida `/stock?limit=200` o'rniga).
 */
function hydrateProduct(product: Product, warehouseId?: number): Product {
  const category = categoryOf(product.category_id);
  const supplier = supplierOf(product.supplier_id);
  const total = totalStock(product.id);
  return {
    ...product,
    category: category ? { id: category.id, name: category.name } : undefined,
    unit: unitOf(product.unit_id),
    supplier: supplier ? { id: supplier.id, name: supplier.name } : null,
    total_stock: total,
    stock_level: worstStockLevel(product.id, product.min_stock),
    warehouse_stock: warehouseId !== undefined
      ? (stock.find((s) => s.product_id === product.id && s.warehouse_id === warehouseId)?.quantity ?? 0)
      : undefined,
  };
}

/** Mutation responses carry the order too, so they follow the same customer masking as reads. */
function maskForSession(request: Request, order: Order): Order {
  const permissions = sessionPermissions(request);
  const masked = permissions ? maskOrderCustomer(order, permissions) : order;
  return maskOrderMoney(masked, sessionUser(request)?.role);
}

function hydrateOrder(order: Order, withItems = false): Order {
  const customer = customerOf(order.customer_id);
  const warehouse = warehouseOf(order.warehouse_id);
  const user = userOf(order.user_id);
  const register = order.cash_register_id ? cashRegisters.find((r) => r.id === order.cash_register_id) : undefined;
  const result: Order = {
    ...order,
    cash_register_id: order.cash_register_id ?? null,
    cash_register: register ? { id: register.id, name: register.name } : null,
    customer: customer ? { id: customer.id, full_name: customer.full_name, type: customer.type, phone: customer.phone } : undefined,
    warehouse: warehouse ? { id: warehouse.id, name: warehouse.name } : undefined,
    user: user ? { id: user.id, full_name: user.full_name } : undefined,
  };
  if (withItems) {
    result.items = orderItems
      .filter((i) => i.order_id === order.id)
      .map((item) => {
        const product = products.find((p) => p.id === item.product_id);
        return {
          ...item,
          product: product
            ? { id: product.id, name: product.name, sku: product.sku, unit: unitOf(product.unit_id) }
            : undefined,
        };
      });
    result.payments = payments
      .filter((p) => p.order_id === order.id)
      .map((p) => ({ ...p, user: userOf(p.user_id) && { id: p.user_id, full_name: userOf(p.user_id)!.full_name } }));
  }
  return result;
}

function hydrateMovement(movement: StockMovement): StockMovement {
  const product = products.find((p) => p.id === movement.product_id);
  const warehouse = warehouseOf(movement.warehouse_id);
  const user = userOf(movement.user_id);
  return {
    ...movement,
    product: product ? { id: product.id, name: product.name, sku: product.sku, unit: unitOf(product.unit_id) } : undefined,
    warehouse: warehouse ? { id: warehouse.id, name: warehouse.name } : undefined,
    user: user ? { id: user.id, full_name: user.full_name } : undefined,
  };
}

/* ===== Autentifikatsiya ===== */

const TOKEN_PREFIX = 'mock-access-';
const sessionUser = (request: Request): User | null => {
  const header = request.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) return null;
  const id = Number(header.slice(`Bearer ${TOKEN_PREFIX}`.length));
  return users.find((u) => u.id === id && u.is_active) ?? null;
};

/**
 * Effective codes of the session user (role defaults, as in `GET /auth/me`).
 * `null` for an unknown user: handlers that never required a session keep
 * answering such requests unmasked, as before.
 */
const sessionPermissions = (request: Request): readonly PermissionCode[] | null => {
  const user = sessionUser(request);
  return user ? rolePermissions(user.role) : null;
};

function requireAuth(request: Request, path: string) {
  const user = sessionUser(request);
  if (!user) return { user: null, response: fail(401, 'Avtorizatsiya talab qilinadi', 'Unauthorized', path) };
  return { user, response: null };
}

const authHandlers = [
  http.post(`${BASE}/auth/login`, async ({ request }) => {
    await delay(300);
    const { email, password } = (await request.json()) as { email?: string; password?: string };
    const user = users.find((u) => u.email.toLowerCase() === email?.trim().toLowerCase());

    if (!user || password !== DEMO_PASSWORD) {
      return fail(401, "Email yoki parol noto'g'ri", 'Unauthorized', '/auth/login');
    }
    if (!user.is_active) {
      return fail(403, 'Hisobingiz bloklangan. Administratorga murojaat qiling.', 'Forbidden', '/auth/login');
    }
    return ok({
      access_token: `${TOKEN_PREFIX}${user.id}`,
      refresh_token: `mock-refresh-${user.id}`,
      user,
    });
  }),

  http.post(`${BASE}/auth/register`, async ({ request }) => {
    await delay(300);
    const body = (await request.json()) as Partial<User> & { password?: string };
    if (!body.email || !body.full_name || !body.password) {
      return fail(400, "Majburiy maydonlar to'ldirilmagan", 'Bad Request', '/auth/register');
    }
    if (users.some((u) => u.email.toLowerCase() === body.email!.toLowerCase())) {
      return conflict('/auth/register', "Bu email allaqachon ro'yxatdan o'tgan");
    }
    // SEC-01 — ochiq ro'yxatdan o'tish HECH QACHON mijoz yuborgan `role`ni
    // qabul qilmaydi (privilege escalation). Haqiqiy backend `RegisterDto`da
    // `role` maydoni umuman yo'q — mock ham aynan shunga mos: standart rol
    // doim SOTUVCHI.
    const user: User = {
      id: nextId(users),
      full_name: body.full_name,
      email: body.email,
      role: 'SOTUVCHI',
      phone: body.phone ?? null,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    users.push(user);
    return ok({ access_token: `${TOKEN_PREFIX}${user.id}`, refresh_token: `mock-refresh-${user.id}`, user }, 201);
  }),

  http.post(`${BASE}/auth/refresh`, async () => {
    await delay(150);
    return ok({ access_token: `${TOKEN_PREFIX}1`, refresh_token: 'mock-refresh-1' });
  }),

  http.post(`${BASE}/auth/logout`, async () => {
    await delay(100);
    return ok({ success: true });
  }),

  http.get(`${BASE}/auth/me`, async ({ request }) => {
    await delay(120);
    const { user, response } = requireAuth(request, '/auth/me');
    if (!user) return response!;
    return ok({ ...user, permissions: rolePermissions(user.role), store_restricted: user.role === 'SUPERADMIN' ? false : isStoreRestricted() });
  }),

  // O'RQ-547 — xodim o'z shaxsiy ma'lumotlarini eksport qiladi. `password_hash`
  // frontend `User` tipida umuman yo'q, shuning uchun bu yerda ham chiqmaydi.
  http.get(`${BASE}/auth/me/export`, async ({ request }) => {
    await delay(120);
    const { user, response } = requireAuth(request, '/auth/me/export');
    if (!user) return response!;
    return ok({
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      created_at: user.created_at,
    });
  }),
];

/* ===== Ma'lumotnomalar ===== */

const referenceHandlers = [
  http.get(`${BASE}/units`, async () => {
    await delay(60);
    return HttpResponse.json({ data: units, meta: { page: 1, limit: units.length, total: units.length, totalPages: 1 } });
  }),

  http.get(`${BASE}/categories`, async ({ request }) => {
    await delay(120);
    const url = new URL(request.url);
    let rows = search(categories, url, ['name', 'slug']);
    if (url.searchParams.get('onlyRoot') === 'true') rows = rows.filter((c) => c.parent_id === null);
    const hydrated: Category[] = rows.map((c) => ({
      ...c,
      parent: c.parent_id ? { id: c.parent_id, name: categoryOf(c.parent_id)?.name ?? '' } : null,
      product_count: products.filter((p) => p.category_id === c.id).length,
    }));
    return list(hydrated, url);
  }),

  http.post(`${BASE}/categories`, async ({ request }) => {
    await delay(200);
    const body = (await request.json()) as Partial<Category>;
    if (!body.name?.trim()) return fail(400, 'Kategoriya nomi kiritilmagan', 'Bad Request', '/categories');
    const category: Category = {
      id: nextId(categories),
      name: body.name.trim(),
      slug: body.name.trim().toLowerCase().replace(/[^a-z0-9]+/gi, '-'),
      parent_id: body.parent_id ?? null,
      description: body.description ?? null,
      created_at: new Date().toISOString(),
    };
    categories.push(category);
    return ok(category, 201);
  }),

  http.patch(`${BASE}/categories/:id`, async ({ request, params }) => {
    await delay(200);
    const category = categories.find((c) => c.id === Number(params.id));
    if (!category) return notFound(`/categories/${params.id}`, 'Kategoriya topilmadi');
    Object.assign(category, (await request.json()) as Partial<Category>);
    return ok(category);
  }),

  http.delete(`${BASE}/categories/:id`, async ({ params }) => {
    await delay(200);
    const id = Number(params.id);
    const index = categories.findIndex((c) => c.id === id);
    if (index < 0) return notFound(`/categories/${id}`, 'Kategoriya topilmadi');
    if (products.some((p) => p.category_id === id)) {
      return conflict(`/categories/${id}`, "Bu kategoriyada mahsulotlar bor — avval ularni ko'chiring yoki o'chiring");
    }
    categories.splice(index, 1);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(`${BASE}/suppliers`, async ({ request }) => {
    await delay(120);
    const url = new URL(request.url);
    const rows = search(suppliers, url, ['name', 'phone', 'inn', 'contact_person']);
    const hydrated = rows.map((s) => ({
      ...s, product_count: products.filter((p) => p.supplier_id === s.id).length, debt: supplierDebt(s.id),
    }));
    return list(sort(hydrated, url, 'name'), url);
  }),

  http.post(`${BASE}/suppliers`, async ({ request }) => {
    await delay(200);
    const body = (await request.json()) as Partial<Supplier>;
    if (!body.name?.trim()) return fail(400, 'Yetkazib beruvchi nomi kiritilmagan', 'Bad Request', '/suppliers');
    const supplier: Supplier = {
      id: nextId(suppliers), name: body.name.trim(), contact_person: body.contact_person ?? null,
      phone: body.phone ?? null, email: body.email ?? null, address: body.address ?? null,
      inn: body.inn ?? null, is_active: body.is_active ?? true, created_at: new Date().toISOString(),
    };
    suppliers.push(supplier);
    return ok(supplier, 201);
  }),

  http.patch(`${BASE}/suppliers/:id`, async ({ request, params }) => {
    await delay(200);
    const supplier = suppliers.find((s) => s.id === Number(params.id));
    if (!supplier) return notFound(`/suppliers/${params.id}`, 'Yetkazib beruvchi topilmadi');
    Object.assign(supplier, (await request.json()) as Partial<Supplier>);
    return ok(supplier);
  }),

  http.delete(`${BASE}/suppliers/:id`, async ({ params }) => {
    await delay(200);
    const id = Number(params.id);
    const index = suppliers.findIndex((s) => s.id === id);
    if (index < 0) return notFound(`/suppliers/${id}`, 'Yetkazib beruvchi topilmadi');
    if (products.some((p) => p.supplier_id === id)) {
      return conflict(`/suppliers/${id}`, "Bu yetkazib beruvchining mahsulotlari bor — avval ularni o'zgartiring");
    }
    suppliers.splice(index, 1);
    return new HttpResponse(null, { status: 204 });
  }),

  // RET-05 — `debt = Σsupplies.total_amount − Σsupplier_payments.amount`.
  http.get(`${BASE}/suppliers/:id`, async ({ params }) => {
    await delay(150);
    const id = Number(params.id);
    const supplier = suppliers.find((s) => s.id === id);
    if (!supplier) return notFound(`/suppliers/${id}`, 'Yetkazib beruvchi topilmadi');
    return ok({
      ...supplier,
      product_count: products.filter((p) => p.supplier_id === id).length,
      debt: supplierDebt(id),
    });
  }),

  http.post(`${BASE}/suppliers/:id/payments`, async ({ request, params }) => {
    await delay(250);
    const id = Number(params.id);
    const supplier = suppliers.find((s) => s.id === id);
    if (!supplier) return notFound(`/suppliers/${id}/payments`, 'Yetkazib beruvchi topilmadi');
    const body = (await request.json()) as { amount?: number; note?: string };
    if (!body.amount || body.amount <= 0) {
      return fail(400, "Summa noldan katta bo'lishi kerak", 'Bad Request', `/suppliers/${id}/payments`);
    }

    supplierPayments.push({
      id: nextId(supplierPayments), supplier_id: id, amount: body.amount,
      user_id: 1, paid_at: new Date().toISOString(), note: body.note ?? null,
    });

    // FIFO — eng eski OCHIQ fakturalarni yopib boradi (backend bilan bir xil g'oya).
    let remaining = body.amount;
    const openSupplies = supplies
      .filter((s) => s.supplier_id === id && s.status === 'OCHIQ')
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    for (const supply of openSupplies) {
      if (remaining <= 0) break;
      const owed = supply.total_amount - supply.paid_amount;
      if (owed <= 0) continue;
      const allocated = Math.min(owed, remaining);
      supply.paid_amount += allocated;
      if (supply.paid_amount >= supply.total_amount) supply.status = 'YOPILGAN';
      remaining -= allocated;
    }

    return ok({
      ...supplier,
      product_count: products.filter((p) => p.supplier_id === id).length,
      debt: supplierDebt(id),
    }, 201);
  }),

  http.get(`${BASE}/suppliers/:id/statement`, async ({ request, params }) => {
    await delay(200);
    const id = Number(params.id);
    const supplier = suppliers.find((s) => s.id === id);
    if (!supplier) return notFound(`/suppliers/${id}/statement`, 'Yetkazib beruvchi topilmadi');

    const url = new URL(request.url);
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');

    const mySupplies = supplies.filter((s) => s.supplier_id === id);
    const myPayments = supplierPayments.filter((p) => p.supplier_id === id);

    const openingSupplies = from ? mySupplies.filter((s) => s.created_at < from) : [];
    const openingPayments = from ? myPayments.filter((p) => p.paid_at < from) : [];
    const openingBalance = openingSupplies.reduce((sum, s) => sum + s.total_amount, 0)
      - openingPayments.reduce((sum, p) => sum + p.amount, 0);

    const inRange = (date: string) => (!from || date >= from) && (!to || date <= `${to}T23:59:59.999Z`);

    const rawLines = [
      ...mySupplies.filter((s) => inRange(s.created_at)).map((s) => ({
        date: s.created_at, type: 'FAKTURA' as const, reference: s.invoice_number, amount: s.total_amount,
      })),
      ...myPayments.filter((p) => inRange(p.paid_at)).map((p) => ({
        date: p.paid_at, type: 'TOLOV' as const, reference: p.note ?? `To'lov #${p.id}`, amount: -p.amount,
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    let balance = openingBalance;
    const lines = rawLines.map((line) => {
      balance += line.amount;
      return { ...line, balance };
    });

    return ok({
      supplier: { id: supplier.id, name: supplier.name },
      from: from ?? null,
      to: to ?? null,
      opening_balance: openingBalance,
      lines,
      closing_balance: balance,
    });
  }),

  http.get(`${BASE}/warehouses`, async ({ request }) => {
    await delay(100);
    const url = new URL(request.url);
    const rows = search(warehouses, url, ['name', 'address']).map((w) => ({
      ...w,
      manager: w.manager_id ? { id: w.manager_id, full_name: userOf(w.manager_id)?.full_name ?? '' } : null,
    }));
    return list(rows, url);
  }),

  http.post(`${BASE}/warehouses`, async ({ request }) => {
    await delay(200);
    const body = (await request.json()) as Partial<Warehouse>;
    if (!body.name?.trim()) return fail(400, 'Ombor nomi kiritilmagan', 'Bad Request', '/warehouses');
    const warehouse: Warehouse = {
      id: nextId(warehouses), name: body.name.trim(), address: body.address ?? null,
      manager_id: body.manager_id ?? null, is_active: true, created_at: new Date().toISOString(),
    };
    warehouses.push(warehouse);
    // Yangi omborda barcha mahsulotlar uchun nol qoldiq ochiladi
    for (const product of products) {
      stock.push({ id: nextId(stock), product_id: product.id, warehouse_id: warehouse.id, quantity: 0, updated_at: new Date().toISOString() });
    }
    return ok(warehouse, 201);
  }),
];

/* ===== Foydalanuvchilar ===== */

const userHandlers = [
  http.get(`${BASE}/users`, async ({ request }) => {
    await delay(150);
    const url = new URL(request.url);
    let rows = search(users, url, ['full_name', 'email', 'phone']);
    const role = url.searchParams.get('role');
    if (role) rows = rows.filter((u) => u.role === role);
    // SEC-01 amaliy qism: ADMIN tasdiqlashini kutayotgan (is_active=false)
    // hisoblarni topish uchun — backend `QueryUserDto.isActive` bilan bir xil.
    const isActive = url.searchParams.get('isActive');
    if (isActive === 'true') rows = rows.filter((u) => u.is_active);
    if (isActive === 'false') rows = rows.filter((u) => !u.is_active);
    return list(sort(rows, url, 'created_at'), url);
  }),

  http.post(`${BASE}/users`, async ({ request }) => {
    await delay(250);
    const body = (await request.json()) as Partial<User>;
    if (!body.email || !body.full_name) return fail(400, "F.I.Sh. va email to'ldirilishi shart", 'Bad Request', '/users');
    if (users.some((u) => u.email.toLowerCase() === body.email!.toLowerCase())) {
      return conflict('/users', 'Bu email allaqachon band');
    }
    const user: User = {
      id: nextId(users), full_name: body.full_name, email: body.email, role: body.role ?? 'SOTUVCHI',
      phone: body.phone ?? null, is_active: body.is_active ?? true,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    users.push(user);
    return ok(user, 201);
  }),

  http.patch(`${BASE}/users/:id`, async ({ request, params }) => {
    await delay(200);
    const user = users.find((u) => u.id === Number(params.id));
    if (!user) return notFound(`/users/${params.id}`, 'Foydalanuvchi topilmadi');
    Object.assign(user, (await request.json()) as Partial<User>, { updated_at: new Date().toISOString() });
    return ok(user);
  }),

  http.delete(`${BASE}/users/:id`, async ({ params }) => {
    await delay(200);
    const id = Number(params.id);
    const index = users.findIndex((u) => u.id === id);
    if (index < 0) return notFound(`/users/${id}`, 'Foydalanuvchi topilmadi');
    if (orders.some((o) => o.user_id === id)) {
      return conflict(`/users/${id}`, "Bu foydalanuvchining sotuvlari bor — o'chirish o'rniga bloklang");
    }
    users.splice(index, 1);
    return new HttpResponse(null, { status: 204 });
  }),
];

/* ===== SYS-02: Audit jurnali (faqat ADMIN — backend `@Roles(ADMIN)`) ===== */

const auditLogHandlers = [
  http.get(`${BASE}/audit-logs`, async ({ request }) => {
    await delay(150);
    const url = new URL(request.url);
    let rows: AuditLog[] = auditLogs;

    const entity = url.searchParams.get('entity');
    if (entity) rows = rows.filter((r) => r.entity === entity);
    const entityId = url.searchParams.get('entity_id');
    if (entityId) rows = rows.filter((r) => r.entity_id === entityId);
    const action = url.searchParams.get('action');
    if (action) rows = rows.filter((r) => r.action === action);
    const userId = url.searchParams.get('user_id');
    if (userId) rows = rows.filter((r) => r.user_id === Number(userId));
    const from = url.searchParams.get('from');
    if (from) rows = rows.filter((r) => r.created_at >= from);
    const to = url.searchParams.get('to');
    if (to) rows = rows.filter((r) => r.created_at <= to);

    return list(sort(rows, url, 'created_at'), url);
  }),
];

/* ===== Mahsulotlar ===== */

const productHandlers = [
  http.get(`${BASE}/products/low-stock`, async ({ request }) => {
    await delay(150);
    const rows = products
      .map((p) => maskProductMoney(hydrateProduct(p), sessionUser(request)?.role))
      .filter((p) => p.stock_level === 'KRITIK')
      .sort((a, b) => (a.total_stock ?? 0) / (a.min_stock || 1) - (b.total_stock ?? 0) / (b.min_stock || 1));
    return HttpResponse.json({ data: rows, meta: { page: 1, limit: rows.length, total: rows.length, totalPages: 1 } });
  }),

  // POS-01 (ACCEPTANCE.md, E-bo'lim) — `'barcode/:code'` ikki segmentli yo'l,
  // `':id'` (bitta segment) bilan HECH QACHON to'qnashmaydi, lekin baribir
  // statik yo'llar bilan BIR XIL joyda, `:id`dan OLDIN turadi.
  http.get(`${BASE}/products/barcode/:code`, async ({ params, request }) => {
    await delay(100);
    const product = products.find((p) => p.barcode === params.code);
    if (!product) return notFound('/products/barcode', 'Bu shtrix-kodli mahsulot topilmadi');
    const warehouseIdParam = new URL(request.url).searchParams.get('warehouseId');
    const warehouseId = warehouseIdParam ? Number(warehouseIdParam) : undefined;
    return ok(maskProductMoney(hydrateProduct(product, warehouseId), sessionUser(request)?.role));
  }),

  http.get(`${BASE}/products/:id`, async ({ params, request }) => {
    await delay(150);
    const product = products.find((p) => p.id === Number(params.id));
    if (!product) return notFound(`/products/${params.id}`, 'Mahsulot topilmadi');
    return ok(maskProductMoney(hydrateProduct(product), sessionUser(request)?.role));
  }),

  http.get(`${BASE}/products`, async ({ request }) => {
    await delay(200);
    const url = new URL(request.url);
    let rows = search(products, url, ['name', 'sku']);

    const categoryId = url.searchParams.get('categoryId');
    if (categoryId) {
      const id = Number(categoryId);
      const childIds = categories.filter((c) => c.parent_id === id).map((c) => c.id);
      rows = rows.filter((p) => p.category_id === id || childIds.includes(p.category_id));
    }
    const supplierId = url.searchParams.get('supplierId');
    if (supplierId) rows = rows.filter((p) => p.supplier_id === Number(supplierId));

    const isActive = url.searchParams.get('isActive');
    if (isActive) rows = rows.filter((p) => p.is_active === (isActive === 'true'));

    const warehouseIdParam = url.searchParams.get('warehouseId');
    const warehouseIdFilter = warehouseIdParam ? Number(warehouseIdParam) : undefined;
    const role = sessionUser(request)?.role;
    let hydrated = rows.map((p) => maskProductMoney(hydrateProduct(p, warehouseIdFilter), role));
    if (url.searchParams.get('stockLevel')) {
      hydrated = hydrated.filter((p) => p.stock_level === url.searchParams.get('stockLevel'));
    }
    return list(sort(hydrated, url, 'created_at'), url);
  }),

  http.post(`${BASE}/products`, async ({ request }) => {
    await delay(300);
    const body = (await request.json()) as Partial<Product>;
    if (!body.name?.trim() || !body.sku?.trim()) {
      return fail(400, "Mahsulot nomi va SKU to'ldirilishi shart", 'Bad Request', '/products');
    }
    if (products.some((p) => p.sku.toLowerCase() === body.sku!.toLowerCase())) {
      return conflict('/products', `Bu SKU allaqachon mavjud: ${body.sku}`);
    }
    const product: Product = {
      id: nextId(products), sku: body.sku.trim(), name: body.name.trim(),
      category_id: body.category_id ?? categories[0]!.id,
      unit_id: body.unit_id ?? 1,
      supplier_id: body.supplier_id ?? null,
      purchase_price: body.purchase_price ?? 0,
      sale_price: body.sale_price ?? 0,
      min_stock: body.min_stock ?? 0,
      description: body.description ?? null,
      image_url: null,
      is_active: body.is_active ?? true,
      // POS-04 (ACCEPTANCE.md, E-bo'lim) — backend bilan bir xil standart.
      mxik_code: body.mxik_code ?? null,
      package_code: body.package_code ?? null,
      vat_percent: body.vat_percent ?? 12,
      price_includes_vat: body.price_includes_vat ?? true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    products.push(product);
    for (const warehouse of warehouses) {
      stock.push({ id: nextId(stock), product_id: product.id, warehouse_id: warehouse.id, quantity: 0, updated_at: new Date().toISOString() });
    }
    return ok(hydrateProduct(product), 201);
  }),

  http.patch(`${BASE}/products/:id`, async ({ request, params }) => {
    await delay(250);
    const product = products.find((p) => p.id === Number(params.id));
    if (!product) return notFound(`/products/${params.id}`, 'Mahsulot topilmadi');
    const body = (await request.json()) as Partial<Product>;
    if (body.sku && products.some((p) => p.id !== product.id && p.sku.toLowerCase() === body.sku!.toLowerCase())) {
      return conflict(`/products/${product.id}`, `Bu SKU allaqachon mavjud: ${body.sku}`);
    }
    Object.assign(product, body, { updated_at: new Date().toISOString() });
    return ok(hydrateProduct(product));
  }),

  http.delete(`${BASE}/products/:id`, async ({ params }) => {
    await delay(250);
    const id = Number(params.id);
    const index = products.findIndex((p) => p.id === id);
    if (index < 0) return notFound(`/products/${id}`, 'Mahsulot topilmadi');
    if (orderItems.some((i) => i.product_id === id)) {
      return conflict(`/products/${id}`, "Bu mahsulot sotuvlarda ishtirok etgan — o'chirish o'rniga nofaol qiling");
    }
    products.splice(index, 1);
    for (let i = stock.length - 1; i >= 0; i--) if (stock[i]!.product_id === id) stock.splice(i, 1);
    return new HttpResponse(null, { status: 204 });
  }),
];

/* ===== Ombor: qoldiqlar va harakatlar ===== */

const stockHandlers = [
  http.get(`${BASE}/stock`, async ({ request }) => {
    await delay(200);
    const url = new URL(request.url);
    const warehouseId = url.searchParams.get('warehouseId');
    const q = url.searchParams.get('search')?.trim().toLowerCase();
    const level = url.searchParams.get('stockLevel');

    // Mahsulot kesimida: har bir ombordagi qoldiq + jami
    let rows = products.map((product) => {
      const perWarehouse = warehouses.map((w) => ({
        warehouse_id: w.id,
        warehouse_name: w.name,
        quantity: stock.find((s) => s.product_id === product.id && s.warehouse_id === w.id)?.quantity ?? 0,
      }));
      const total = warehouseId
        ? perWarehouse.find((p) => p.warehouse_id === Number(warehouseId))?.quantity ?? 0
        : perWarehouse.reduce((sum, p) => sum + p.quantity, 0);
      return {
        product_id: product.id,
        sku: product.sku,
        name: product.name,
        unit: unitOf(product.unit_id)?.short_name ?? '',
        min_stock: product.min_stock,
        per_warehouse: perWarehouse,
        total,
        level: warehouseId
          ? stockLevel(total, product.min_stock)
          : worstStockLevel(product.id, product.min_stock),
        value: total * product.purchase_price,
      };
    });

    if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q));
    if (level) rows = rows.filter((r) => r.level === level);

    const role = sessionUser(request)?.role;
    return list(rows.map((row) => maskStockRow(row, role)), url);
  }),

  http.get(`${BASE}/stock/summary`, async ({ request }) => {
    await delay(150);
    const url = new URL(request.url);
    const warehouseId = url.searchParams.get('warehouseId');

    const perWarehouse = warehouses.map((w) => {
      const rows = stock.filter((s) => s.warehouse_id === w.id);
      const value = rows.reduce((sum, s) => {
        const product = products.find((p) => p.id === s.product_id);
        return sum + s.quantity * (product?.purchase_price ?? 0);
      }, 0);
      return {
        warehouse_id: w.id, name: w.name, address: w.address,
        product_count: rows.filter((s) => s.quantity > 0).length, value,
      };
    });

    const levels = products.reduce(
      (acc, product) => {
        const level = warehouseId
          ? stockLevel(
              stock.find((s) => s.product_id === product.id && s.warehouse_id === Number(warehouseId))?.quantity ?? 0,
              product.min_stock,
            )
          : worstStockLevel(product.id, product.min_stock);
        acc[level] += 1;
        return acc;
      },
      { KRITIK: 0, KAM: 0, YETARLI: 0 } as Record<StockLevel, number>,
    );

    return ok(maskStockSummary({
      warehouses: perWarehouse,
      total_value: perWarehouse.reduce((sum, w) => sum + w.value, 0),
      product_count: products.length,
      levels,
    }, sessionUser(request)?.role));
  }),

  http.get(`${BASE}/stock-movements`, async ({ request }) => {
    await delay(200);
    const url = new URL(request.url);
    let rows = movements;

    const type = url.searchParams.get('type');
    if (type) rows = rows.filter((m) => m.type === type);

    const warehouseId = url.searchParams.get('warehouseId');
    if (warehouseId) rows = rows.filter((m) => m.warehouse_id === Number(warehouseId));

    const productId = url.searchParams.get('productId');
    if (productId) rows = rows.filter((m) => m.product_id === Number(productId));

    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (from) rows = rows.filter((m) => m.created_at >= from);
    if (to) rows = rows.filter((m) => m.created_at <= `${to}T23:59:59.999Z`);

    const q = url.searchParams.get('search')?.trim().toLowerCase();
    if (q) {
      rows = rows.filter((m) => {
        const product = products.find((p) => p.id === m.product_id);
        return product?.name.toLowerCase().includes(q) || product?.sku.toLowerCase().includes(q);
      });
    }

    const role = sessionUser(request)?.role;
    return list(rows.map((m) => maskMovementMoney(hydrateMovement(m), role)), url);
  }),

  http.post(`${BASE}/stock-movements`, async ({ request }) => {
    await delay(350);
    const body = (await request.json()) as Partial<StockMovement>;
    const product = products.find((p) => p.id === body.product_id);
    const warehouse = warehouseOf(body.warehouse_id ?? 0);

    if (!product || !warehouse) return fail(400, 'Mahsulot yoki ombor tanlanmagan', 'Bad Request', '/stock-movements');
    if (!body.quantity || body.quantity <= 0) return fail(400, "Miqdor noldan katta bo'lishi kerak", 'Bad Request', '/stock-movements');

    let row = stock.find((s) => s.product_id === product.id && s.warehouse_id === warehouse.id);
    if (!row) {
      row = { id: nextId(stock), product_id: product.id, warehouse_id: warehouse.id, quantity: 0, updated_at: new Date().toISOString() };
      stock.push(row);
    }

    // RET-07 — `KORREKSIYA` uchun `is_increase=true` bo'lsa qoldiqqa
    // QO'SHILADI, aks holda (yo'q/`false`) hozirgidek AYIRILADI. `KIRIM`/
    // `CHIQIM` uchun bu maydon e'tiborga olinmaydi (backend bilan bir xil).
    const isIncreasingCorrection = body.type === 'KORREKSIYA' && body.is_increase === true;
    const sign = body.type === 'KIRIM' || isIncreasingCorrection ? 1 : -1;
    const next = row.quantity + sign * body.quantity;
    if (next < 0) {
      return conflict('/stock-movements', `Omborda yetarli qoldiq yo'q: ${product.name}`);
    }

    row.quantity = next;
    row.updated_at = new Date().toISOString();

    const movement: StockMovement = {
      id: nextId(movements),
      product_id: product.id,
      warehouse_id: warehouse.id,
      type: body.type ?? 'KIRIM',
      quantity: body.quantity,
      unit_price: body.unit_price ?? 0,
      reference_type: body.reference_type ?? 'MANUAL',
      reference_id: body.reference_id ?? null,
      note: body.note ?? null,
      user_id: 1,
      created_at: new Date().toISOString(),
      is_increase: body.type === 'KORREKSIYA' ? (body.is_increase ?? false) : null,
    };
    movements.unshift(movement);
    return ok(hydrateMovement(movement), 201);
  }),
];

/* ===== RET-05: ta'minotchi fakturalari ===== */

const supplyHandlers = [
  http.get(`${BASE}/supplies`, async ({ request }) => {
    await delay(150);
    const url = new URL(request.url);
    let rows = supplies;
    const supplierId = url.searchParams.get('supplierId');
    if (supplierId) rows = rows.filter((s) => s.supplier_id === Number(supplierId));
    const warehouseId = url.searchParams.get('warehouseId');
    if (warehouseId) rows = rows.filter((s) => s.warehouse_id === Number(warehouseId));
    const status = url.searchParams.get('status');
    if (status) rows = rows.filter((s) => s.status === status);
    const q = url.searchParams.get('search')?.trim().toLowerCase();
    if (q) rows = rows.filter((s) => s.invoice_number.toLowerCase().includes(q));

    const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return list(sorted.map((s) => hydrateSupply(s)), url);
  }),

  http.get(`${BASE}/supplies/:id`, async ({ params }) => {
    await delay(120);
    const supply = supplies.find((s) => s.id === Number(params.id));
    if (!supply) return notFound(`/supplies/${params.id}`, 'Faktura topilmadi');
    return ok(hydrateSupply(supply, true));
  }),

  http.post(`${BASE}/supplies`, async ({ request }) => {
    await delay(300);
    const body = (await request.json()) as {
      supplier_id?: number; warehouse_id?: number; invoice_number?: string; note?: string;
      items?: { product_id: number; quantity: number; purchase_price: number }[];
    };
    const supplier = suppliers.find((s) => s.id === body.supplier_id);
    const warehouse = warehouseOf(body.warehouse_id ?? 0);
    if (!supplier || !warehouse) return fail(400, "Ta'minotchi yoki ombor tanlanmagan", 'Bad Request', '/supplies');
    if (!body.invoice_number?.trim()) return fail(400, "Faktura raqami kiritilmagan", 'Bad Request', '/supplies');
    if (!body.items || body.items.length === 0) {
      return fail(400, "Kamida bitta mahsulot qatori bo'lishi kerak", 'Bad Request', '/supplies');
    }
    if (supplies.some((s) => s.supplier_id === supplier.id && s.invoice_number === body.invoice_number)) {
      return fail(400, "Bu ta'minotchi uchun shu faktura raqami allaqachon kiritilgan", 'Bad Request', '/supplies');
    }

    const supplyId = nextId(supplies);
    const items: SupplyItem[] = body.items.map((item) => ({
      id: nextId(supplyItems) + supplyItems.length,
      supply_id: supplyId,
      product_id: item.product_id,
      quantity: item.quantity,
      purchase_price: item.purchase_price,
      total_price: item.quantity * item.purchase_price,
    }));
    const totalAmount = items.reduce((sum, i) => sum + i.total_price, 0);

    const supply: Supply = {
      id: supplyId,
      supplier_id: supplier.id,
      warehouse_id: warehouse.id,
      invoice_number: body.invoice_number,
      total_amount: totalAmount,
      paid_amount: 0,
      status: 'OCHIQ',
      note: body.note ?? null,
      created_by: 1,
      created_at: new Date().toISOString(),
    };
    supplies.push(supply);
    supplyItems.push(...items);

    // Har bir qator uchun darhol KIRIM (brief: tasdiqlash alohida bosqich emas).
    for (const item of items) {
      let row = stock.find((s) => s.product_id === item.product_id && s.warehouse_id === warehouse.id);
      if (!row) {
        row = { id: nextId(stock), product_id: item.product_id, warehouse_id: warehouse.id, quantity: 0, updated_at: new Date().toISOString() };
        stock.push(row);
      }
      row.quantity += item.quantity;
      row.updated_at = new Date().toISOString();

      movements.unshift({
        id: nextId(movements),
        product_id: item.product_id,
        warehouse_id: warehouse.id,
        type: 'KIRIM',
        quantity: item.quantity,
        unit_price: item.purchase_price,
        reference_type: 'SUPPLY',
        reference_id: supply.id,
        note: `Faktura ${supply.invoice_number}`,
        user_id: 1,
        created_at: new Date().toISOString(),
      });
    }

    return ok(hydrateSupply(supply, true), 201);
  }),
];

/* ===== RET-06: filiallararo tovar ko'chirish ===== */

const transferHandlers = [
  http.get(`${BASE}/warehouse-transfers`, async ({ request }) => {
    await delay(150);
    const url = new URL(request.url);
    let rows = warehouseTransfers;
    const fromId = url.searchParams.get('fromWarehouseId');
    if (fromId) rows = rows.filter((t) => t.from_warehouse_id === Number(fromId));
    const toId = url.searchParams.get('toWarehouseId');
    if (toId) rows = rows.filter((t) => t.to_warehouse_id === Number(toId));
    const status = url.searchParams.get('status');
    if (status) rows = rows.filter((t) => t.status === status);

    const sorted = [...rows].sort((a, b) => b.sent_at.localeCompare(a.sent_at));
    return list(sorted.map((t) => hydrateTransfer(t)), url);
  }),

  http.get(`${BASE}/warehouse-transfers/:id`, async ({ params }) => {
    await delay(120);
    const transfer = warehouseTransfers.find((t) => t.id === Number(params.id));
    if (!transfer) return notFound(`/warehouse-transfers/${params.id}`, "Ko'chirish hujjati topilmadi");
    return ok(hydrateTransfer(transfer, true));
  }),

  http.post(`${BASE}/warehouse-transfers`, async ({ request }) => {
    await delay(300);
    const body = (await request.json()) as {
      from_warehouse_id?: number; to_warehouse_id?: number; note?: string;
      items?: { product_id: number; quantity: number }[];
    };
    if (body.from_warehouse_id === body.to_warehouse_id) {
      return fail(400, "Bir xil ombordan o'ziga ko'chirish mumkin emas", 'Bad Request', '/warehouse-transfers');
    }
    const from = warehouseOf(body.from_warehouse_id ?? 0);
    const to = warehouseOf(body.to_warehouse_id ?? 0);
    if (!from || !to) return notFound('/warehouse-transfers', 'Ombor topilmadi');
    if (!body.items || body.items.length === 0) {
      return fail(400, "Kamida bitta mahsulot qatori bo'lishi kerak", 'Bad Request', '/warehouse-transfers');
    }

    for (const item of body.items) {
      const row = stock.find((s) => s.product_id === item.product_id && s.warehouse_id === from.id);
      if ((row?.quantity ?? 0) < item.quantity) {
        const product = products.find((p) => p.id === item.product_id);
        return conflict('/warehouse-transfers', `Omborda yetarli qoldiq yo'q: ${product?.name ?? item.product_id}`);
      }
    }

    const transferId = nextId(warehouseTransfers);
    const transfer: WarehouseTransfer = {
      id: transferId,
      from_warehouse_id: from.id,
      to_warehouse_id: to.id,
      status: 'YUBORILDI',
      sent_by: 1,
      received_by: null,
      sent_at: new Date().toISOString(),
      received_at: null,
      note: body.note ?? null,
    };
    warehouseTransfers.push(transfer);

    for (const item of body.items) {
      warehouseTransferItems.push({
        id: nextId(warehouseTransferItems) + warehouseTransferItems.length,
        transfer_id: transferId,
        product_id: item.product_id,
        quantity: item.quantity,
        received_quantity: null,
      });

      const row = stock.find((s) => s.product_id === item.product_id && s.warehouse_id === from.id)!;
      row.quantity -= item.quantity;
      row.updated_at = new Date().toISOString();

      movements.unshift({
        id: nextId(movements),
        product_id: item.product_id,
        warehouse_id: from.id,
        type: 'CHIQIM',
        quantity: item.quantity,
        unit_price: 0,
        reference_type: 'TRANSFER',
        reference_id: transferId,
        note: `Ko'chirish #${transferId} -> ${to.name}`,
        user_id: 1,
        created_at: new Date().toISOString(),
      });
    }

    return ok(hydrateTransfer(transfer, true), 201);
  }),

  http.patch(`${BASE}/warehouse-transfers/:id/receive`, async ({ request, params }) => {
    await delay(250);
    const transfer = warehouseTransfers.find((t) => t.id === Number(params.id));
    if (!transfer) return notFound(`/warehouse-transfers/${params.id}/receive`, "Ko'chirish hujjati topilmadi");
    if (transfer.status !== 'YUBORILDI') {
      return conflict(`/warehouse-transfers/${params.id}/receive`, 'Bu hujjat allaqachon qabul qilingan yoki bekor qilingan');
    }
    const body = (await request.json()) as { items?: { product_id: number; received_quantity: number }[] };
    const overrides = new Map((body.items ?? []).map((i) => [i.product_id, i.received_quantity]));

    const items = warehouseTransferItems.filter((i) => i.transfer_id === transfer.id);
    for (const item of items) {
      const requested = overrides.has(item.product_id) ? overrides.get(item.product_id)! : item.quantity;
      if (requested > item.quantity) {
        return fail(
          400,
          `Qabul qilingan miqdor yuborilganidan ko'p bo'lishi mumkin emas (mahsulot ID ${item.product_id})`,
          'Bad Request',
          `/warehouse-transfers/${params.id}/receive`,
        );
      }
      item.received_quantity = requested;

      if (requested > 0) {
        let row = stock.find((s) => s.product_id === item.product_id && s.warehouse_id === transfer.to_warehouse_id);
        if (!row) {
          row = { id: nextId(stock), product_id: item.product_id, warehouse_id: transfer.to_warehouse_id, quantity: 0, updated_at: new Date().toISOString() };
          stock.push(row);
        }
        row.quantity += requested;
        row.updated_at = new Date().toISOString();

        movements.unshift({
          id: nextId(movements),
          product_id: item.product_id,
          warehouse_id: transfer.to_warehouse_id,
          type: 'KIRIM',
          quantity: requested,
          unit_price: 0,
          reference_type: 'TRANSFER',
          reference_id: transfer.id,
          note: `Ko'chirish #${transfer.id} qabul qilindi`,
          user_id: 1,
          created_at: new Date().toISOString(),
        });
      }
    }

    transfer.status = 'QABUL_QILINDI';
    transfer.received_by = 1;
    transfer.received_at = new Date().toISOString();
    return ok(hydrateTransfer(transfer, true));
  }),

  http.patch(`${BASE}/warehouse-transfers/:id/cancel`, async ({ params }) => {
    await delay(200);
    const transfer = warehouseTransfers.find((t) => t.id === Number(params.id));
    if (!transfer) return notFound(`/warehouse-transfers/${params.id}/cancel`, "Ko'chirish hujjati topilmadi");
    if (transfer.status !== 'YUBORILDI') {
      return conflict(`/warehouse-transfers/${params.id}/cancel`, "Faqat yo'ldagi hujjatni bekor qilish mumkin");
    }

    const items = warehouseTransferItems.filter((i) => i.transfer_id === transfer.id);
    for (const item of items) {
      let row = stock.find((s) => s.product_id === item.product_id && s.warehouse_id === transfer.from_warehouse_id);
      if (!row) {
        row = { id: nextId(stock), product_id: item.product_id, warehouse_id: transfer.from_warehouse_id, quantity: 0, updated_at: new Date().toISOString() };
        stock.push(row);
      }
      row.quantity += item.quantity;
      row.updated_at = new Date().toISOString();

      movements.unshift({
        id: nextId(movements),
        product_id: item.product_id,
        warehouse_id: transfer.from_warehouse_id,
        type: 'KIRIM',
        quantity: item.quantity,
        unit_price: 0,
        reference_type: 'TRANSFER',
        reference_id: transfer.id,
        note: `Ko'chirish #${transfer.id} bekor qilindi`,
        user_id: 1,
        created_at: new Date().toISOString(),
      });
    }

    transfer.status = 'BEKOR_QILINGAN';
    return ok(hydrateTransfer(transfer, true));
  }),
];

/* ===== Mijozlar ===== */

/** ADR-12: `GET /customers*` needs `customers.read`, which OMBORCHI no longer has. */
function customersReadDenied(request: Request, path: string) {
  const permissions = sessionPermissions(request);
  if (permissions && !permissions.includes('customers.read')) {
    return fail(403, 'Bu amalni bajarish uchun huquqingiz yetarli emas', 'Forbidden', path);
  }
  return null;
}

const customerHandlers = [
  http.get(`${BASE}/customers/:id`, async ({ params, request }) => {
    await delay(150);
    const denied = customersReadDenied(request, `/customers/${params.id}`);
    if (denied) return denied;
    const customer = customers.find((c) => c.id === Number(params.id));
    if (!customer) return notFound(`/customers/${params.id}`, 'Mijoz topilmadi');
    return ok(customer);
  }),

  http.get(`${BASE}/customers`, async ({ request }) => {
    await delay(180);
    const denied = customersReadDenied(request, '/customers');
    if (denied) return denied;
    const url = new URL(request.url);
    let rows = search(customers, url, ['full_name', 'phone', 'inn', 'email']);

    const type = url.searchParams.get('type');
    if (type) rows = rows.filter((c) => c.type === type);
    if (url.searchParams.get('onlyDebtors') === 'true') rows = rows.filter((c) => c.debt > 0);

    return list(sort(rows, url, 'created_at'), url);
  }),

  http.post(`${BASE}/customers`, async ({ request }) => {
    await delay(250);
    const body = (await request.json()) as Partial<Customer>;
    if (!body.full_name?.trim()) return fail(400, 'Mijoz nomi kiritilmagan', 'Bad Request', '/customers');
    const customer: Customer = {
      id: nextId(customers), full_name: body.full_name.trim(), type: body.type ?? 'JISMONIY',
      phone: body.phone ?? null, email: body.email ?? null, address: body.address ?? null,
      inn: body.inn ?? null, debt: 0,
      // RET-02/RET-03 — mijoz narx toifasi va qarz limiti/muddati.
      price_type: body.price_type ?? 'CHAKANA',
      debt_limit: body.debt_limit ?? 0,
      default_payment_days: body.default_payment_days ?? 15,
      order_count: 0, total_purchase: 0, last_order_at: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    customers.push(customer);
    return ok(customer, 201);
  }),

  http.patch(`${BASE}/customers/:id`, async ({ request, params }) => {
    await delay(220);
    const customer = customers.find((c) => c.id === Number(params.id));
    if (!customer) return notFound(`/customers/${params.id}`, 'Mijoz topilmadi');
    Object.assign(customer, (await request.json()) as Partial<Customer>, { updated_at: new Date().toISOString() });
    return ok(customer);
  }),

  http.delete(`${BASE}/customers/:id`, async ({ params }) => {
    await delay(220);
    const id = Number(params.id);
    const index = customers.findIndex((c) => c.id === id);
    if (index < 0) return notFound(`/customers/${id}`, 'Mijoz topilmadi');
    if (orders.some((o) => o.customer_id === id)) {
      return conflict(`/customers/${id}`, "Bu mijozning sotuvlari bor — o'chirib bo'lmaydi");
    }
    customers.splice(index, 1);
    return new HttpResponse(null, { status: 204 });
  }),

  // RET-04 — umumiy to'lov, eng eski to'lanmagan buyurtmalarni FIFO tartibida yopadi.
  http.post(`${BASE}/customers/:id/payments`, async ({ request, params }) => {
    await delay(250);
    const id = Number(params.id);
    const permissions = sessionPermissions(request);
    if (permissions && !canPayCustomerDebt(permissions)) {
      return fail(403, 'Bu amalni bajarish uchun huquqingiz yetarli emas', 'Forbidden', `/customers/${id}/payments`);
    }
    const customer = customers.find((c) => c.id === id);
    if (!customer) return notFound(`/customers/${id}`, 'Mijoz topilmadi');

    const body = (await request.json()) as { amount: number; method: 'NAQD' | 'PLASTIK' | 'OTKAZMA'; note?: string };
    if (!body.amount || body.amount <= 0) {
      return fail(400, "To'lov summasi noldan katta bo'lishi kerak", 'Bad Request', `/customers/${id}/payments`);
    }

    const openOrders = orders
      .filter((o) => o.customer_id === id && o.status !== 'BEKOR_QILINGAN' && (o.total_amount ?? 0) > (o.paid_amount ?? 0))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    if (openOrders.length === 0) {
      return conflict(`/customers/${id}/payments`, "Bu mijozning to'lanmagan buyurtmalari yo'q");
    }

    const totalDebt = openOrders.reduce((sum, o) => sum + ((o.total_amount ?? 0) - (o.paid_amount ?? 0)), 0);
    if (body.amount > totalDebt) {
      return conflict(`/customers/${id}/payments`, `To'lov umumiy qarzdan ko'p: umumiy qarz ${totalDebt}`);
    }

    let remaining = body.amount;
    for (const order of openOrders) {
      if (remaining <= 0) break;
      const orderRemaining = (order.total_amount ?? 0) - (order.paid_amount ?? 0);
      const applied = Math.min(remaining, orderRemaining);
      if (applied <= 0) continue;

      payments.push({
        id: nextId(payments), order_id: order.id, amount: applied, method: body.method,
        type: 'TOLOV', user_id: 1, paid_at: new Date().toISOString(), note: body.note ?? null,
      });
      order.paid_amount = (order.paid_amount ?? 0) + applied;
      order.payment_status = paymentStatusOf(order.total_amount ?? 0, (order.paid_amount ?? 0));
      order.updated_at = new Date().toISOString();
      remaining -= applied;
    }

    recalcCustomer(id);
    return ok(customer, 201);
  }),
];

/* ===== Sotuvlar ===== */

function recalcCustomer(customerId: number) {
  const customer = customers.find((c) => c.id === customerId);
  if (!customer) return;
  const own = orders.filter((o) => o.customer_id === customerId && o.status !== 'BEKOR_QILINGAN');
  customer.debt = own.reduce((sum, o) => sum + ((o.total_amount ?? 0) - (o.paid_amount ?? 0)), 0);
  customer.order_count = own.length;
  customer.total_purchase = own.reduce((sum, o) => sum + (o.total_amount ?? 0), 0);
  customer.last_order_at = own.at(-1)?.created_at ?? null;
}

function paymentStatusOf(total: number, paid: number) {
  if (paid <= 0) return 'TOLANMAGAN' as const;
  if (paid >= total) return 'TOLANGAN' as const;
  return 'QISMAN' as const;
}

const orderHandlers = [
  // D3 (ACCEPTANCE.md, D-bo'lim izohi) -- STATIK yo'l `GET /orders/:id`dan
  // OLDIN turishi SHART (MSW ham, Nest ham yo'llarni ro'yxatga olingan
  // tartibda sinaydi) -- aks holda "delivery-candidates" :id parametriga
  // tushib qolardi.
  http.get(`${BASE}/orders/delivery-candidates`, async () => {
    await delay(150);
    const candidates = users
      .filter((u) => u.is_active && (u.role === 'OMBORCHI' || u.role === 'ADMIN' || u.role === 'MENEJER'))
      .map((u) => ({ id: u.id, full_name: u.full_name, role: u.role }));
    return ok(candidates);
  }),

  http.get(`${BASE}/orders/:id`, async ({ request, params }) => {
    await delay(180);
    const order = orders.find((o) => o.id === Number(params.id));
    if (!order) return notFound(`/orders/${params.id}`, 'Sotuv topilmadi');
    const hydrated = hydrateOrder(order, true);
    return ok(maskForSession(request, hydrated));
  }),

  http.get(`${BASE}/orders`, async ({ request }) => {
    await delay(220);
    const url = new URL(request.url);
    let rows = [...orders];

    const status = url.searchParams.get('status');
    if (status) rows = rows.filter((o) => o.status === status);

    const paymentStatus = url.searchParams.get('paymentStatus');
    if (paymentStatus) rows = rows.filter((o) => o.payment_status === paymentStatus);

    const warehouseId = url.searchParams.get('warehouseId');
    if (warehouseId) rows = rows.filter((o) => o.warehouse_id === Number(warehouseId));

    const userId = url.searchParams.get('userId');
    if (userId) rows = rows.filter((o) => o.user_id === Number(userId));

    const customerId = url.searchParams.get('customerId');
    if (customerId) rows = rows.filter((o) => o.customer_id === Number(customerId));

    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (from) rows = rows.filter((o) => o.created_at >= from);
    if (to) rows = rows.filter((o) => o.created_at <= `${to}T23:59:59.999Z`);

    const q = url.searchParams.get('search')?.trim().toLowerCase();
    if (q) {
      rows = rows.filter((o) =>
        o.order_number.toLowerCase().includes(q) ||
        (customerOf(o.customer_id)?.full_name.toLowerCase().includes(q) ?? false),
      );
    }

    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const hydrated = rows.map((o) => hydrateOrder(o));
    return list(hydrated.map((o) => maskForSession(request, o)), url);
  }),

  http.post(`${BASE}/orders`, async ({ request }) => {
    await delay(450);
    const body = (await request.json()) as {
      customer_id?: number; warehouse_id?: number; discount?: number; note?: string;
      items?: { product_id: number; quantity: number; unit_price?: number }[];
      payment?: { amount: number; method: 'NAQD' | 'PLASTIK' | 'OTKAZMA' };
    };

    const customer = customerOf(body.customer_id ?? 0);
    const warehouse = warehouseOf(body.warehouse_id ?? 0);
    if (!customer) return fail(400, 'Mijoz tanlanmagan', 'Bad Request', '/orders');
    if (!warehouse) return fail(400, 'Ombor tanlanmagan', 'Bad Request', '/orders');
    if (!body.items?.length) return fail(400, "Savat bo'sh — kamida bitta mahsulot qo'shing", 'Bad Request', '/orders');

    // 1) Qoldiqni tekshirish (brief 5-bo'lim, 2-qoida) — yozishdan OLDIN
    for (const item of body.items) {
      const product = products.find((p) => p.id === item.product_id);
      if (!product) return fail(400, 'Mahsulot topilmadi', 'Bad Request', '/orders');
      const row = stock.find((s) => s.product_id === product.id && s.warehouse_id === warehouse.id);
      if ((row?.quantity ?? 0) < item.quantity) {
        return conflict('/orders', `Omborda yetarli qoldiq yo'q: ${product.name}`);
      }
    }

    // 2) Sotuvni yaratish
    const orderId = nextId(orders);
    const rows: OrderItem[] = [];
    let subtotal = 0;

    for (const item of body.items) {
      const product = products.find((p) => p.id === item.product_id)!;
      const price = item.unit_price ?? product.sale_price ?? 0;
      const total = price * item.quantity;
      subtotal += total;
      // POS-04 (ACCEPTANCE.md, E-bo'lim) — backend bilan bir xil snapshot
      // naqshi ("ichidan" standart rejim).
      const vatPercent = product.vat_percent ?? 12;
      const vatAmount = Math.round((total - total / (1 + vatPercent / 100)) * 100) / 100;
      rows.push({
        id: nextId(orderItems) + rows.length, order_id: orderId, product_id: product.id,
        quantity: item.quantity, unit_price: price, total_price: total,
        vat_percent: vatPercent, vat_amount: vatAmount,
      });
    }

    const discount = Math.max(0, Math.min(body.discount ?? 0, subtotal));
    const totalAmount = subtotal - discount;
    const paid = Math.max(0, Math.min(body.payment?.amount ?? 0, totalAmount));
    const createdAt = new Date().toISOString();
    const actorId = sessionUser(request)?.id ?? 1;
    // ADR-13 — the register comes from the creator's own open shift in this
    // warehouse (server side; the request body cannot choose it).
    const ownShift = cashShifts.find(
      (s) => s.status === 'OCHIQ' && s.opened_by === actorId && s.warehouse_id === warehouse.id,
    );

    const order: Order = {
      id: orderId,
      order_number: `SOT-2026-${String(orderId).padStart(6, '0')}`,
      customer_id: customer.id,
      warehouse_id: warehouse.id,
      user_id: actorId,
      cash_register_id: ownShift?.cash_register_id ?? null,
      status: 'YANGI',
      payment_status: paymentStatusOf(totalAmount, paid),
      subtotal,
      discount,
      total_amount: totalAmount,
      paid_amount: paid,
      note: body.note ?? null,
      created_at: createdAt,
      updated_at: createdAt,
      item_count: rows.length,
      // POS-04/POS-05 — mock hech qachon haqiqiy fiskal operatorga
      // ulanmaydi, shuning uchun doim SOZLANMAGAN (real backend NullAdapter
      // bilan bir xil holat).
      vat_total: Math.round(rows.reduce((sum, r) => sum + (r.vat_amount ?? 0), 0) * 100) / 100,
      fiscal_status: 'SOZLANMAGAN',
    };

    orders.push(order);
    orderItems.push(...rows);

    // 3) Qoldiqni kamaytirish va CHIQIM harakatlarini yozish
    for (const row of rows) {
      const stockRow = stock.find((s) => s.product_id === row.product_id && s.warehouse_id === warehouse.id)!;
      stockRow.quantity -= row.quantity;
      stockRow.updated_at = createdAt;
      movements.unshift({
        id: nextId(movements), product_id: row.product_id, warehouse_id: warehouse.id,
        type: 'CHIQIM', quantity: row.quantity, unit_price: row.unit_price,
        reference_type: 'ORDER', reference_id: orderId, note: order.order_number,
        user_id: actorId, created_at: createdAt,
      });
    }

    if (paid > 0 && body.payment) {
      payments.push({
        id: nextId(payments), order_id: orderId, amount: paid, method: body.payment.method,
        type: 'TOLOV', user_id: actorId, paid_at: createdAt, note: null,
      });
    }

    recalcCustomer(customer.id);
    return ok(maskForSession(request, hydrateOrder(order, true)), 201);
  }),

  http.patch(`${BASE}/orders/:id/status`, async ({ request, params }) => {
    await delay(300);
    const order = orders.find((o) => o.id === Number(params.id));
    if (!order) return notFound(`/orders/${params.id}`, 'Sotuv topilmadi');

    const { status } = (await request.json()) as { status: Order['status'] };
    if (order.status === 'BEKOR_QILINGAN') {
      return conflict(`/orders/${order.id}`, "Bekor qilingan sotuvning holatini o'zgartirib bo'lmaydi");
    }

    // Bekor qilinganda qoldiq ortga qaytariladi (brief 5-bo'lim, 3-qoida)
    if (status === 'BEKOR_QILINGAN') {
      const rows = orderItems.filter((i) => i.order_id === order.id);
      for (const row of rows) {
        const stockRow = stock.find((s) => s.product_id === row.product_id && s.warehouse_id === order.warehouse_id);
        if (stockRow) {
          stockRow.quantity += row.quantity;
          stockRow.updated_at = new Date().toISOString();
        }
        movements.unshift({
          id: nextId(movements), product_id: row.product_id, warehouse_id: order.warehouse_id,
          type: 'KORREKSIYA', quantity: row.quantity, unit_price: row.unit_price,
          reference_type: 'ORDER', reference_id: order.id,
          note: `${order.order_number} bekor qilindi`, user_id: 1, created_at: new Date().toISOString(),
        });
      }
    }

    // RET-08 — naqd to'langan sotuv bekor qilinganda kassadan pul
    // qaytarilishi kerak (`payments.type='QAYTARISH'`, MUSBAT summa).
    if (status === 'BEKOR_QILINGAN' && (order.paid_amount ?? 0) > 0) {
      const lastPayment = payments.filter((p) => p.order_id === order.id && (p.type ?? 'TOLOV') === 'TOLOV').at(-1);
      payments.push({
        id: nextId(payments), order_id: order.id, amount: (order.paid_amount ?? 0),
        method: lastPayment?.method ?? 'NAQD', type: 'QAYTARISH', user_id: 1,
        paid_at: new Date().toISOString(), note: `${order.order_number} bekor qilingani uchun qaytarish`,
      });
      order.paid_amount = 0;
      order.payment_status = paymentStatusOf(order.total_amount ?? 0, 0);
    }

    order.status = status;
    order.updated_at = new Date().toISOString();
    recalcCustomer(order.customer_id);
    return ok(maskForSession(request, hydrateOrder(order, true)));
  }),

  http.post(`${BASE}/orders/:id/payments`, async ({ request, params }) => {
    await delay(300);
    const order = orders.find((o) => o.id === Number(params.id));
    if (!order) return notFound(`/orders/${params.id}`, 'Sotuv topilmadi');

    const body = (await request.json()) as { amount: number; method: 'NAQD' | 'PLASTIK' | 'OTKAZMA'; note?: string };
    if (!body.amount || body.amount <= 0) return fail(400, "To'lov summasi noldan katta bo'lishi kerak", 'Bad Request', `/orders/${order.id}/payments`);

    const remaining = (order.total_amount ?? 0) - (order.paid_amount ?? 0);
    if (body.amount > remaining) {
      return conflict(`/orders/${order.id}/payments`, `To'lov qoldiqdan ko'p: qolgan summa ${remaining}`);
    }

    payments.push({
      id: nextId(payments), order_id: order.id, amount: body.amount, method: body.method,
      type: 'TOLOV', user_id: 1, paid_at: new Date().toISOString(), note: body.note ?? null,
    });
    order.paid_amount = (order.paid_amount ?? 0) + body.amount;
    order.payment_status = paymentStatusOf(order.total_amount ?? 0, (order.paid_amount ?? 0));
    order.updated_at = new Date().toISOString();
    recalcCustomer(order.customer_id);

    return ok(maskForSession(request, hydrateOrder(order, true)), 201);
  }),

  // D3 -- buyurtmani yetkazishga tayinlash (ADMIN/MENEJER).
  http.patch(`${BASE}/orders/:id/delivery`, async ({ request, params }) => {
    await delay(220);
    const order = orders.find((o) => o.id === Number(params.id));
    if (!order) return notFound(`/orders/${params.id}`, 'Sotuv topilmadi');
    if (order.status === 'BEKOR_QILINGAN') {
      return conflict(`/orders/${order.id}/delivery`, "Bekor qilingan sotuvga yetkazuvchi tayinlab bo'lmaydi");
    }

    const body = (await request.json()) as { delivery_user_id?: number };
    const deliveryUser = users.find((u) => u.id === body.delivery_user_id);
    if (!deliveryUser) return notFound(`/orders/${order.id}/delivery`, 'Yetkazuvchi xodim topilmadi');
    if (deliveryUser.role !== 'OMBORCHI' && deliveryUser.role !== 'ADMIN' && deliveryUser.role !== 'MENEJER') {
      return fail(400, "Yetkazuvchi faqat OMBORCHI, ADMIN yoki MENEJER rolidagi xodim bo'lishi mumkin", 'Bad Request', `/orders/${order.id}/delivery`);
    }

    order.delivery_user_id = deliveryUser.id;
    order.delivery_status = 'TAYINLANDI';
    order.delivery_assigned_at = new Date().toISOString();
    order.delivery_completed_at = null;
    order.updated_at = new Date().toISOString();

    return ok(maskForSession(request, hydrateOrder(order, true)));
  }),

  // D3 -- yetkazuvchining o'zi "Yetkazildi" deb belgilaydi. OMBORCHI FAQAT
  // o'ziga tayinlangan buyurtmani yakunlay oladi.
  http.patch(`${BASE}/orders/:id/delivery/complete`, async ({ request, params }) => {
    await delay(220);
    const order = orders.find((o) => o.id === Number(params.id));
    if (!order) return notFound(`/orders/${params.id}`, 'Sotuv topilmadi');
    if (order.delivery_user_id == null) {
      return conflict(`/orders/${order.id}/delivery/complete`, 'Bu sotuvga hali yetkazuvchi tayinlanmagan');
    }

    const actor = sessionUser(request);
    if (actor?.role === 'OMBORCHI' && order.delivery_user_id !== actor.id) {
      return fail(403, 'Bu sotuv sizga tayinlanmagan -- faqat tayinlangan yetkazuvchi yakunlay oladi', 'Forbidden', `/orders/${order.id}/delivery/complete`);
    }
    if (order.delivery_status === 'YETKAZILDI') {
      return conflict(`/orders/${order.id}/delivery/complete`, 'Bu sotuv allaqachon yetkazilgan deb belgilangan');
    }

    order.delivery_status = 'YETKAZILDI';
    order.delivery_completed_at = new Date().toISOString();
    order.updated_at = new Date().toISOString();

    return ok(maskForSession(request, hydrateOrder(order, true)));
  }),
];

/* ===== POS-03: kassa smenasi (X/Z hisobot) ===== */

function hydrateCashShift(shift: CashShift): CashShift {
  const warehouse = warehouses.find((w) => w.id === shift.warehouse_id);
  const openedBy = users.find((u) => u.id === shift.opened_by);
  const closedBy = shift.closed_by ? users.find((u) => u.id === shift.closed_by) : null;
  const register = shift.cash_register_id ? cashRegisters.find((r) => r.id === shift.cash_register_id) : undefined;
  return {
    ...shift,
    cash_register: register
      ? { id: register.id, name: register.name, paper_width: register.paper_width, printer_connection: register.printer_connection }
      : null,
    warehouse: warehouse ? { id: warehouse.id, name: warehouse.name } : undefined,
    opened_by_user: openedBy ? { id: openedBy.id, full_name: openedBy.full_name } : undefined,
    closed_by_user: closedBy ? { id: closedBy.id, full_name: closedBy.full_name } : null,
  };
}

/** ACCEPTANCE.md POS-03 — starting_cash + Sigma(naqd TOLOV) - Sigma(naqd QAYTARISH). */
function computeExpectedCash(shift: CashShift, until: string): number {
  const relevant = payments.filter((p) => {
    const order = orders.find((o) => o.id === p.order_id);
    return order?.warehouse_id === shift.warehouse_id && p.method === 'NAQD'
      && p.paid_at >= shift.opened_at && p.paid_at <= until;
  });
  const tolov = relevant.filter((p) => (p.type ?? 'TOLOV') === 'TOLOV').reduce((sum, p) => sum + p.amount, 0);
  const qaytarish = relevant.filter((p) => p.type === 'QAYTARISH').reduce((sum, p) => sum + p.amount, 0);
  return Math.round((shift.starting_cash + tolov - qaytarish) * 100) / 100;
}

const cashShiftHandlers = [
  http.get(`${BASE}/cash-shifts/current`, async ({ request }) => {
    await delay(150);
    const url = new URL(request.url);
    const warehouseId = Number(url.searchParams.get('warehouseId'));
    const registerId = Number(url.searchParams.get('cashRegisterId') ?? 0);
    const actor = sessionUser(request);
    // Same rule as the backend: only ADMIN/MENEJER see a shift opened by somebody else.
    const seesAny = actor?.role === 'ADMIN' || actor?.role === 'MENEJER';
    const candidates = cashShifts.filter(
      (s) => s.warehouse_id === warehouseId && s.status === 'OCHIQ' && (seesAny || s.opened_by === actor?.id)
        && (!registerId || s.cash_register_id === registerId),
    );
    // ADR-13: without `cashRegisterId` the caller's own open shift comes first.
    const shift = (registerId ? undefined : candidates.find((s) => s.opened_by === actor?.id)) ?? candidates[0];
    if (!shift) return notFound('/cash-shifts/current', 'Bu omborda sizning ochiq kassa smenangiz topilmadi');
    return ok({ ...hydrateCashShift(shift), expected_cash: computeExpectedCash(shift, new Date().toISOString()) });
  }),

  http.get(`${BASE}/cash-shifts`, async ({ request }) => {
    await delay(150);
    const rows = [...cashShifts].sort((a, b) => b.opened_at.localeCompare(a.opened_at)).map(hydrateCashShift);
    return list(rows, new URL(request.url));
  }),

  http.post(`${BASE}/cash-shifts`, async ({ request }) => {
    await delay(200);
    const body = (await request.json()) as { warehouse_id: number; starting_cash?: number; cash_register_id?: number };
    const actor = sessionUser(request);
    // ADR-13: a register is required when the warehouse has active ones and
    // must be omitted otherwise; one open shift per register and per user.
    const active = cashRegisters.filter((r) => r.warehouse_id === body.warehouse_id && r.is_active);
    if (active.length > 0) {
      if (!body.cash_register_id) return fail(400, 'Bu omborda kassa tanlanishi shart', 'Bad Request', '/cash-shifts');
      if (!active.some((r) => r.id === body.cash_register_id)) {
        return fail(400, 'Kassa bu omborga tegishli emas yoki nofaol', 'Bad Request', '/cash-shifts');
      }
    } else if (body.cash_register_id) {
      return fail(400, "Bu omborda faol kassa yo'q — kassa ko'rsatilmaydi", 'Bad Request', '/cash-shifts');
    }
    if (cashShifts.some((s) => s.status === 'OCHIQ' && s.opened_by === (actor?.id ?? 1))) {
      return conflict('/cash-shifts', 'Sizda allaqachon ochiq kassa smenasi bor');
    }
    if (body.cash_register_id) {
      if (cashShifts.some((s) => s.status === 'OCHIQ' && s.cash_register_id === body.cash_register_id)) {
        return conflict('/cash-shifts', 'Bu kassada allaqachon ochiq smena bor');
      }
    } else if (cashShifts.some((s) => s.warehouse_id === body.warehouse_id && s.status === 'OCHIQ' && !s.cash_register_id)) {
      return conflict('/cash-shifts', 'Bu ombor uchun allaqachon ochiq kassa smenasi mavjud');
    }
    const nowIso = new Date().toISOString();
    const shift: CashShift = {
      id: nextId(cashShifts),
      warehouse_id: body.warehouse_id,
      opened_by: actor?.id ?? 1,
      opened_at: nowIso,
      starting_cash: body.starting_cash ?? 0,
      closed_by: null,
      closed_at: null,
      expected_cash: null,
      actual_cash: null,
      difference: null,
      status: 'OCHIQ',
      is_forced: false,
      cash_register_id: body.cash_register_id ?? null,
      cash_register: null,
    };
    cashShifts.push(shift);
    return ok(hydrateCashShift(shift), 201);
  }),

  http.patch(`${BASE}/cash-shifts/:id/close`, async ({ request, params }) => {
    await delay(200);
    const shift = cashShifts.find((s) => s.id === Number(params.id));
    if (!shift) return notFound(`/cash-shifts/${params.id}/close`, 'Kassa smenasi topilmadi');
    if (shift.status === 'YOPIQ') return conflict(`/cash-shifts/${params.id}/close`, "Bu kassa smenasi allaqachon yopilgan — natija o'zgartirilmaydi");
    const { actual_cash } = (await request.json()) as { actual_cash: number };
    const actor = sessionUser(request);
    const nowIso = new Date().toISOString();
    shift.expected_cash = computeExpectedCash(shift, nowIso);
    shift.actual_cash = actual_cash;
    shift.difference = Math.round((actual_cash - shift.expected_cash) * 100) / 100;
    shift.status = 'YOPIQ';
    shift.closed_by = actor?.id ?? 1;
    shift.closed_at = nowIso;
    return ok(hydrateCashShift(shift));
  }),

  http.post(`${BASE}/cash-shifts/:id/force-close`, async ({ request, params }) => {
    await delay(200);
    const shift = cashShifts.find((s) => s.id === Number(params.id));
    if (!shift) return notFound(`/cash-shifts/${params.id}/force-close`, 'Kassa smenasi topilmadi');
    if (shift.status === 'YOPIQ') return conflict(`/cash-shifts/${params.id}/force-close`, "Bu kassa smenasi allaqachon yopilgan — natija o'zgartirilmaydi");
    const actor = sessionUser(request);
    const nowIso = new Date().toISOString();
    shift.expected_cash = computeExpectedCash(shift, nowIso);
    shift.actual_cash = null;
    shift.difference = null;
    shift.is_forced = true;
    shift.status = 'YOPIQ';
    shift.closed_by = actor?.id ?? 1;
    shift.closed_at = nowIso;
    return ok(hydrateCashShift(shift));
  }),
];

/* ===== POS-05 (E2) / E1: fiskal holat + 48 soatlik offlayn-urinish oynasi ===== */

const FISCAL_OFFLINE_WINDOW_HOURS = 48;

const fiscalHandlers = [
  http.get(`${BASE}/fiscal/offline-warnings`, async () => {
    await delay(150);
    const threshold = Date.now() - FISCAL_OFFLINE_WINDOW_HOURS * 60 * 60 * 1000;
    const rows = orders
      .filter((o) => o.fiscal_status !== 'MUVAFFAQIYATLI' && new Date(o.created_at).getTime() < threshold)
      .map((o) => ({
        id: o.id, order_number: o.order_number, fiscal_status: o.fiscal_status ?? 'SOZLANMAGAN',
        fiscal_retry_count: 0, total_amount: o.total_amount, created_at: o.created_at,
      }));
    return ok({ offline_window_hours: FISCAL_OFFLINE_WINDOW_HOURS, orders: rows });
  }),

  http.get(`${BASE}/fiscal/orders/:id`, async ({ params }) => {
    await delay(150);
    const order = orders.find((o) => o.id === Number(params.id));
    if (!order) return notFound(`/fiscal/orders/${params.id}`, 'Sotuv topilmadi');
    return ok({ order_id: order.id, fiscal_status: order.fiscal_status ?? 'SOZLANMAGAN', receipts: [] });
  }),

  // Mock hech qachon haqiqiy fiskal operatorga ulanmaydi (real backenddagi
  // NullFiscalAdapter bilan BIR XIL qoida) — qayta urinish ham doim
  // SOZLANMAGAN'da qoladi, soxta muvaffaqiyat hech qachon qaytarilmaydi.
  http.post(`${BASE}/fiscal/orders/:id/retry`, async ({ params }) => {
    await delay(200);
    const order = orders.find((o) => o.id === Number(params.id));
    if (!order) return notFound(`/fiscal/orders/${params.id}/retry`, 'Sotuv topilmadi');
    return ok({ fiscal_status: order.fiscal_status ?? 'SOZLANMAGAN' });
  }),
];

/* ===== Hisobotlar ===== */

const monthKey = (iso: string) => iso.slice(0, 7);

const pad2 = (n: number) => String(n).padStart(2, '0');
const localDayKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

/**
 * `GET /reports/sales-chart` buckets, oldest first: 30 days, 13 weeks
 * starting on Monday, or 12 months, each ending with the current one.
 */
function salesChartBuckets(range: SalesChartRange, now: Date): { period: string; start: Date; end: Date }[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === 'month') {
    return Array.from({ length: 30 }, (_, i) => {
      const start = addDays(today, i - 29);
      return { period: localDayKey(start), start, end: addDays(start, 1) };
    });
  }
  if (range === 'quarter') {
    const monday = addDays(today, -((today.getDay() + 6) % 7));
    return Array.from({ length: 13 }, (_, i) => {
      const start = addDays(monday, (i - 12) * 7);
      return { period: localDayKey(start), start, end: addDays(start, 7) };
    });
  }
  return Array.from({ length: 12 }, (_, i) => {
    const start = new Date(today.getFullYear(), today.getMonth() + i - 11, 1);
    return {
      period: `${start.getFullYear()}-${pad2(start.getMonth() + 1)}`,
      start,
      end: new Date(start.getFullYear(), start.getMonth() + 1, 1),
    };
  });
}

const isSalesChartRange = (value: string | null): value is SalesChartRange =>
  value === 'month' || value === 'quarter' || value === 'year';

const reportHandlers = [
  http.get(`${BASE}/reports/dashboard`, async ({ request }) => {
    await delay(350);
    const now = new Date();
    const thisMonth = monthKey(now.toISOString());
    const prev = new Date(now);
    prev.setMonth(prev.getMonth() - 1);
    const prevMonth = monthKey(prev.toISOString());

    const valid = orders.filter((o) => o.status !== 'BEKOR_QILINGAN');
    const sumOf = (month: string) =>
      valid.filter((o) => monthKey(o.created_at) === month).reduce((s, o) => s + (o.total_amount ?? 0), 0);

    const current = sumOf(thisMonth);
    const previous = sumOf(prevMonth);
    const delta = previous > 0 ? Number((((current - previous) / previous) * 100).toFixed(1)) : 0;

    // Oxirgi 6 oy
    const salesChart: { month: string; amount: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now);
      d.setMonth(d.getMonth() - i);
      const key = monthKey(d.toISOString());
      salesChart.push({ month: key, amount: sumOf(key) });
    }

    // Kategoriyalar ulushi (ildiz kategoriyalar kesimida)
    const byRoot = new Map<number, number>();
    for (const order of valid) {
      for (const item of orderItems.filter((i) => i.order_id === order.id)) {
        const product = products.find((p) => p.id === item.product_id);
        if (!product) continue;
        const category = categoryOf(product.category_id);
        const rootId = category?.parent_id ?? category?.id ?? 0;
        byRoot.set(rootId, (byRoot.get(rootId) ?? 0) + (item.total_price ?? 0));
      }
    }
    const totalShare = [...byRoot.values()].reduce((a, b) => a + b, 0) || 1;
    const categoryShare = [...byRoot.entries()]
      .map(([id, amount]) => ({ name: categoryOf(id)?.name ?? 'Boshqalar', amount, percent: Math.round((amount / totalShare) * 100) }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    const lowStockItems = products.flatMap((product) =>
      warehouses
        .map((w) => ({
          product, warehouse: w,
          quantity: stock.find((s) => s.product_id === product.id && s.warehouse_id === w.id)?.quantity ?? 0,
        }))
        .filter(({ quantity }) => quantity <= product.min_stock)
        .map(({ warehouse, quantity }) => ({
          product_id: product.id,
          product_name: product.name,
          warehouse_name: warehouse.name,
          quantity,
          min_stock: product.min_stock,
          unit: unitOf(product.unit_id)?.short_name ?? '',
        })),
    )
      .sort((a, b) => a.quantity / (a.min_stock || 1) - b.quantity / (b.min_stock || 1))
      .slice(0, 5);

    const unpaid = valid.reduce((sum, o) => sum + ((o.total_amount ?? 0) - (o.paid_amount ?? 0)), 0);
    const activeCustomers = new Set(valid.map((o) => o.customer_id)).size;

    const report: DashboardReport = {
      monthly_sales: current,
      monthly_sales_delta: delta,
      active_customers: activeCustomers,
      active_customers_delta: 5.1,
      low_stock_count: products.filter((p) => worstStockLevel(p.id, p.min_stock) === 'KRITIK').length,
      low_stock_delta: -2,
      unpaid_amount: unpaid,
      unpaid_delta: -8.3,
      sales_chart: salesChart,
      category_share: categoryShare,
      recent_orders: [...valid].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5).map((o) => hydrateOrder(o)),
      low_stock_items: lowStockItems,
    };
    const permissions = sessionPermissions(request);
    return ok(permissions ? maskDashboard(report, permissions, sessionUser(request)?.role) : report);
  }),

  http.get(`${BASE}/reports/sales-chart`, async ({ request }) => {
    await delay(250);
    const path = '/reports/sales-chart';
    const denied = lacks(request, 'reports.dashboard', path);
    if (denied) return denied;
    const actor = sessionUser(request);
    // Revenue is hidden from OMBORCHI (ADR-12), like `sales_chart` on the dashboard.
    if (hidesMoney(actor?.role)) {
      return fail(403, 'Bu amalni bajarish uchun huquqingiz yetarli emas', 'Forbidden', path);
    }
    // Required, like the backend DTO: no silent default.
    const range = new URL(request.url).searchParams.get('range');
    if (!isSalesChartRange(range)) {
      return fail(400, "range faqat month, quarter yoki year bo'lishi mumkin", 'Bad Request', path);
    }
    // SOTUVCHI sees own sales only.
    const scope = orders.filter(
      (o) => o.status !== 'BEKOR_QILINGAN' && (actor?.role !== 'SOTUVCHI' || o.user_id === actor.id),
    );
    const points = salesChartBuckets(range, new Date()).map(({ period, start, end }) => ({
      period,
      amount: scope
        .filter((o) => {
          const created = new Date(o.created_at);
          return created >= start && created < end;
        })
        .reduce((sum, o) => sum + (o.total_amount ?? 0), 0),
    }));
    const report: SalesChartReport = { range, points };
    return ok(report);
  }),

  http.get(`${BASE}/reports/abc`, async ({ request }) => {
    await delay(300);
    const path = '/reports/abc';
    const denied = lacks(request, 'reports.abc', path);
    if (denied) return denied;
    const url = new URL(request.url);
    const dimension = url.searchParams.get('dimension') ?? 'product';
    const metric = url.searchParams.get('metric') ?? 'revenue';
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const aShare = Number(url.searchParams.get('aShare') ?? 80);
    const bShare = Number(url.searchParams.get('bShare') ?? 95);
    const warehouseId = url.searchParams.get('warehouseId');
    if (!['product', 'category', 'customer'].includes(dimension) || !['revenue', 'profit', 'quantity'].includes(metric)) {
      return fail(400, "dimension yoki metric noto'g'ri", 'Bad Request', path);
    }
    if (!(aShare > 0 && aShare < bShare && bShare <= 100)) {
      return fail(400, "aShare va bShare: 0 < a < b <= 100", 'Bad Request', path);
    }
    const permissions = sessionPermissions(request);
    if (permissions && metric === 'profit' && !permissions.includes('reports.stock')) {
      return fail(403, 'Bu amalni bajarish uchun huquqingiz yetarli emas', 'Forbidden', path);
    }
    if (permissions && dimension === 'customer' && !permissions.includes('customers.read')) {
      return fail(403, 'Bu amalni bajarish uchun huquqingiz yetarli emas', 'Forbidden', path);
    }

    let scope = orders.filter((o) => o.status !== 'BEKOR_QILINGAN');
    if (from) scope = scope.filter((o) => o.created_at >= from);
    if (to) scope = scope.filter((o) => o.created_at <= `${to}T23:59:59.999Z`);
    if (warehouseId) scope = scope.filter((o) => o.warehouse_id === Number(warehouseId));
    const orderById = new Map(scope.map((o) => [o.id, o]));

    const buckets = new Map<string, { id: number | null; name: string; value: number }>();
    for (const item of orderItems) {
      const order = orderById.get(item.order_id);
      if (!order) continue;
      const product = products.find((p) => p.id === item.product_id);
      if (!product) continue;
      const amount =
        metric === 'quantity' ? item.quantity
        : metric === 'profit' ? (item.total_price ?? 0) - item.quantity * (product.purchase_price ?? 0)
        : (item.total_price ?? 0);
      const [key, id, name] =
        dimension === 'category' ? [`category:${product.category_id}`, product.category_id, categoryOf(product.category_id)?.name ?? '']
        : dimension === 'customer' ? [`customer:${order.customer_id}`, order.customer_id, customerOf(order.customer_id)?.full_name ?? '']
        : [`product:${product.id}`, product.id, product.name];
      const bucket = buckets.get(key as string) ?? { id: id as number, name: name as string, value: 0 };
      bucket.value += amount;
      buckets.set(key as string, bucket);
    }

    const result = classifyAbc([...buckets.entries()].map(([key, b]) => ({ key, ...b })), aShare, bShare);
    return ok({
      dimension, metric, from, to, a_share: aShare, b_share: bShare, ...result,
    });
  }),

  http.get(`${BASE}/reports/sales`, async ({ request }) => {
    await delay(400);
    const url = new URL(request.url);
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const warehouseId = url.searchParams.get('warehouseId');

    let scope = orders.filter((o) => o.status !== 'BEKOR_QILINGAN');
    if (from) scope = scope.filter((o) => o.created_at >= from);
    if (to) scope = scope.filter((o) => o.created_at <= `${to}T23:59:59.999Z`);
    if (warehouseId) scope = scope.filter((o) => o.warehouse_id === Number(warehouseId));

    const scopeIds = new Set(scope.map((o) => o.id));
    const items = orderItems.filter((i) => scopeIds.has(i.order_id));

    // RET-08 — naqd oqimi: shu davr/ombordagi BARCHA buyurtmalarga tegishli
    // to'lovlar (bekor qilinganlar ham — ularning TOLOV+QAYTARISH jufti
    // bir-birini yopadi), sana filtri `payments.paid_at`ga qo'llanadi.
    const warehouseByOrderId = new Map(orders.map((o) => [o.id, o.warehouse_id]));
    let cashFlowPayments = payments.filter((p) => {
      const orderWarehouseId = warehouseByOrderId.get(p.order_id);
      if (warehouseId && orderWarehouseId !== Number(warehouseId)) return false;
      return true;
    });
    if (from) cashFlowPayments = cashFlowPayments.filter((p) => p.paid_at >= from);
    if (to) cashFlowPayments = cashFlowPayments.filter((p) => p.paid_at <= `${to}T23:59:59.999Z`);
    const netCashFlow = cashFlowPayments.reduce(
      (sum, p) => sum + ((p.type ?? 'TOLOV') === 'TOLOV' ? p.amount : -p.amount),
      0,
    );

    const revenue = scope.reduce((s, o) => s + (o.total_amount ?? 0), 0);
    const cost = items.reduce((s, i) => {
      const product = products.find((p) => p.id === i.product_id);
      return s + i.quantity * (product?.purchase_price ?? 0);
    }, 0);

    // Oylar kesimida tushum va foyda
    const months = new Map<string, { revenue: number; cost: number }>();
    for (const order of scope) {
      const key = monthKey(order.created_at);
      const bucket = months.get(key) ?? { revenue: 0, cost: 0 };
      bucket.revenue += (order.total_amount ?? 0);
      for (const item of orderItems.filter((i) => i.order_id === order.id)) {
        const product = products.find((p) => p.id === item.product_id);
        bucket.cost += item.quantity * (product?.purchase_price ?? 0);
      }
      months.set(key, bucket);
    }

    // Eng ko'p sotilgan mahsulotlar
    const byProduct = new Map<number, { quantity: number; revenue: number }>();
    for (const item of items) {
      const bucket = byProduct.get(item.product_id) ?? { quantity: 0, revenue: 0 };
      bucket.quantity += item.quantity;
      bucket.revenue += (item.total_price ?? 0);
      byProduct.set(item.product_id, bucket);
    }

    // Eng faol mijozlar
    const byCustomer = new Map<number, { count: number; total: number }>();
    for (const order of scope) {
      const bucket = byCustomer.get(order.customer_id) ?? { count: 0, total: 0 };
      bucket.count += 1;
      bucket.total += (order.total_amount ?? 0);
      byCustomer.set(order.customer_id, bucket);
    }

    const report: SalesReport = {
      total_revenue: revenue,
      order_count: scope.length,
      average_check: scope.length ? Math.round(revenue / scope.length) : 0,
      net_profit: revenue - cost,
      net_profit_delta: 18.2,
      net_cash_flow: netCashFlow,
      monthly: [...months.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, v]) => ({ month, revenue: v.revenue, profit: v.revenue - v.cost })),
      top_products: [...byProduct.entries()]
        .sort(([, a], [, b]) => b.revenue - a.revenue)
        .slice(0, 6)
        .map(([id, v]) => {
          const product = products.find((p) => p.id === id)!;
          return { product_id: id, name: product.name, quantity: v.quantity, unit: unitOf(product.unit_id)?.short_name ?? '', revenue: v.revenue };
        }),
      top_customers: [...byCustomer.entries()]
        .sort(([, a], [, b]) => b.total - a.total)
        .slice(0, 6)
        .map(([id, v]) => ({ customer_id: id, full_name: customerOf(id)?.full_name ?? '', order_count: v.count, total: v.total })),
    };
    const permissions = sessionPermissions(request);
    return ok(permissions ? maskSalesReport(report, permissions) : report);
  }),
];

/* ===== ADR-13: kassa apparatlari va do'kon rekvizitlari ===== */

/** 403 when the session user lacks the code (unknown sessions pass, as elsewhere). */
function lacks(request: Request, code: PermissionCode, path: string) {
  const permissions = sessionPermissions(request);
  if (permissions && !permissions.includes(code)) {
    return fail(403, 'Bu amalni bajarish uchun huquqingiz yetarli emas', 'Forbidden', path);
  }
  return null;
}

type RegisterBody = Partial<Omit<CashRegisterRow, 'id' | 'created_at' | 'updated_at'>>;

/** Adds the `warehouse` relation, as the backend does. */
function hydrateRegister(r: CashRegisterRow): CashRegister {
  const warehouse = warehouseOf(r.warehouse_id);
  return { ...r, warehouse: warehouse ? { id: warehouse.id, name: warehouse.name } : null };
}

/** Same rules as the backend DTO; clears the fields of other connection types. */
function validateRegister(r: CashRegisterRow): string | null {
  if (!r.name?.trim()) return 'Kassa nomi kiritilmagan';
  if (!['BROWSER', 'NETWORK', 'USB'].includes(r.printer_connection)) return "Printer ulanishi noto'g'ri";
  if (r.paper_width !== 58 && r.paper_width !== 80) return "Qog'oz kengligi 58 yoki 80 mm bo'lishi kerak";
  if (r.printer_connection === 'NETWORK') {
    if (!r.printer_host || !isValidPrinterHost(r.printer_host)) return "Printer IP manzili noto'g'ri";
    if (r.printer_port === null || !isValidPrinterPort(r.printer_port)) return PRINTER_PORT_MESSAGE;
  }
  if (r.printer_connection === 'USB' && !r.printer_name?.trim()) return 'USB printer nomi kiritilmagan';
  return null;
}

function normalizeRegister(r: CashRegisterRow): CashRegisterRow {
  const network = r.printer_connection === 'NETWORK';
  return {
    ...r,
    name: r.name.trim(),
    printer_host: network ? r.printer_host?.trim() ?? null : null,
    printer_port: network ? r.printer_port : null,
    printer_name: r.printer_connection === 'USB' ? r.printer_name?.trim() ?? null : null,
  };
}

const duplicateName = (r: CashRegisterRow) =>
  cashRegisters.some((o) => o.id !== r.id && o.warehouse_id === r.warehouse_id
    && o.name.trim().toLowerCase() === r.name.trim().toLowerCase());

/** Mock only: LAN-looking hosts "answer", everything else is unreachable. */
const reachableHost = (host: string) => ['192.168.', '10.', '127.'].some((p) => host.startsWith(p));

const cashRegisterHandlers = [
  http.get(`${BASE}/cash-registers`, async ({ request }) => {
    await delay(120);
    const denied = lacks(request, 'cash_registers.read', '/cash-registers');
    if (denied) return denied;
    const url = new URL(request.url);
    const warehouseId = Number(url.searchParams.get('warehouseId') ?? 0);
    const role = sessionUser(request)?.role;
    // SOTUVCHI only ever gets active registers.
    const withInactive = url.searchParams.get('includeInactive') === 'true' && role !== 'SOTUVCHI';
    const rows = cashRegisters
      .filter((r) => (!warehouseId || r.warehouse_id === warehouseId) && (withInactive || r.is_active))
      .sort((a, b) => a.warehouse_id - b.warehouse_id || a.name.localeCompare(b.name, 'uz'));
    return list(rows.map(hydrateRegister), url);
  }),

  http.get(`${BASE}/cash-registers/:id`, async ({ request, params }) => {
    await delay(100);
    const denied = lacks(request, 'cash_registers.read', `/cash-registers/${params.id}`);
    if (denied) return denied;
    const register = cashRegisters.find((r) => r.id === Number(params.id));
    // SOTUVCHI never sees a deactivated register.
    const hidden = register && !register.is_active && sessionUser(request)?.role === 'SOTUVCHI';
    if (!register || hidden) return notFound(`/cash-registers/${params.id}`, 'Kassa topilmadi');
    return ok(hydrateRegister(register));
  }),

  http.post(`${BASE}/cash-registers`, async ({ request }) => {
    await delay(200);
    const path = '/cash-registers';
    const denied = lacks(request, 'cash_registers.manage', path);
    if (denied) return denied;
    const body = (await request.json()) as RegisterBody;
    if (!warehouses.some((w) => w.id === body.warehouse_id)) return fail(400, 'Ombor tanlanmagan', 'Bad Request', path);
    const nowIso = new Date().toISOString();
    const draft: CashRegisterRow = {
      id: nextId(cashRegisters), warehouse_id: body.warehouse_id ?? 0, name: body.name ?? '',
      printer_connection: body.printer_connection ?? 'BROWSER', printer_host: body.printer_host ?? null,
      printer_port: body.printer_port ?? null, printer_name: body.printer_name ?? null,
      paper_width: body.paper_width ?? 80, serial_number: body.serial_number ?? null,
      fiscal_module_number: body.fiscal_module_number ?? null, is_active: true, created_at: nowIso, updated_at: nowIso,
    };
    const error = validateRegister(draft);
    if (error) return fail(400, error, 'Bad Request', path);
    const register = normalizeRegister(draft);
    if (duplicateName(register)) return conflict(path, 'Bu omborda shu nomli kassa allaqachon bor');
    cashRegisters.push(register);
    return ok(hydrateRegister(register), 201);
  }),

  http.patch(`${BASE}/cash-registers/:id`, async ({ request, params }) => {
    await delay(200);
    const path = `/cash-registers/${params.id}`;
    const denied = lacks(request, 'cash_registers.manage', path);
    if (denied) return denied;
    const index = cashRegisters.findIndex((r) => r.id === Number(params.id));
    const current = cashRegisters[index];
    if (!current) return notFound(path, 'Kassa topilmadi');
    const { warehouse_id: _ignored, ...body } = (await request.json()) as RegisterBody;
    if (body.is_active === false && current.is_active
      && cashShifts.some((s) => s.status === 'OCHIQ' && s.cash_register_id === current.id)) {
      return conflict(path, 'Bu kassada ochiq smena bor — nofaol qilishdan oldin smenani yoping');
    }
    const draft: CashRegisterRow = { ...current, ...body, updated_at: new Date().toISOString() };
    const error = validateRegister(draft);
    if (error) return fail(400, error, 'Bad Request', path);
    const register = normalizeRegister(draft);
    if (duplicateName(register)) return conflict(path, 'Bu omborda shu nomli kassa allaqachon bor');
    cashRegisters[index] = register;
    return ok(hydrateRegister(register));
  }),

  http.post(`${BASE}/cash-registers/:id/test-print`, async ({ request, params }) => {
    await delay(300);
    const path = `/cash-registers/${params.id}/test-print`;
    const denied = lacks(request, 'cash_registers.manage', path);
    if (denied) return denied;
    const register = cashRegisters.find((r) => r.id === Number(params.id));
    if (!register) return notFound(path, 'Kassa topilmadi');
    if (register.printer_connection !== 'NETWORK' || !register.printer_host || !register.printer_port) {
      return fail(400, 'Bu kassa tarmoq printeriga ulanmagan', 'Bad Request', path);
    }
    const address = `${register.printer_host}:${register.printer_port}`;
    if (!reachableHost(register.printer_host)) {
      return fail(502, `Printerga ulanib bo'lmadi: ${address}`, 'Bad Gateway', path);
    }
    return ok({ ok: true });
  }),
];

const storeHandlers = [
  http.get(`${BASE}/store/requisites`, async () => {
    await delay(100);
    return ok({ ...storeRequisites });
  }),

  http.patch(`${BASE}/store/requisites`, async ({ request }) => {
    await delay(200);
    const path = '/store/requisites';
    const denied = lacks(request, 'stores.requisites.manage', path);
    if (denied) return denied;
    const body = (await request.json()) as Partial<StoreRequisites>;
    const clean = (v: string | null | undefined) => (v?.trim() ? v.trim() : null);
    const inn = body.inn === undefined ? storeRequisites.inn : clean(body.inn);
    if (inn !== null && !/^(\d{9}|\d{14})$/.test(inn)) {
      return fail(400, "STIR 9 ta yoki PINFL 14 ta raqamdan iborat bo'lishi kerak", 'Bad Request', path);
    }
    storeRequisites.inn = inn;
    if (body.legal_name !== undefined) storeRequisites.legal_name = clean(body.legal_name);
    if (body.address !== undefined) storeRequisites.address = clean(body.address);
    if (body.phone !== undefined) storeRequisites.phone = clean(body.phone);
    return ok({ ...storeRequisites });
  }),
];

/**
 * DE-FIX band 1 (POS-02) — `GET /config/receipt`. Mock rejimda do'kon
 * haqiqiy ro'yxatdan o'tmagani uchun rekvizitlar "sozlanmagan" holatda
 * qoladi (backenddagi bo'sh `.env` bilan BIR XIL xatti-harakat — soxta
 * STIR/raqam hech qachon ko'rsatilmaydi).
 */
const shopConfigHandlers = [
  http.get(`${BASE}/config/receipt`, async ({ request }) => {
    await delay(100);
    // ADR-13: requisites come from the store; register fields from `?cashRegisterId=`.
    const registerId = Number(new URL(request.url).searchParams.get('cashRegisterId') ?? 0);
    const register = registerId ? cashRegisters.find((r) => r.id === registerId) : undefined;
    return ok({
      legal_name: storeRequisites.legal_name ?? 'BINOKOR',
      inn: storeRequisites.inn,
      address: storeRequisites.address,
      phone: storeRequisites.phone,
      fiscal_module_number: register?.fiscal_module_number ?? null,
      serial_number: register?.serial_number ?? null,
      paper_width: register?.paper_width ?? null,
      cash_register_name: register?.name ?? null,
    });
  }),
];

const subscriptionHandlers = createSubscriptionHandlers({ ok, list, fail, lacks });

export const handlers = [
  ...authHandlers,
  ...referenceHandlers,
  ...userHandlers,
  ...auditLogHandlers,
  ...productHandlers,
  ...stockHandlers,
  ...supplyHandlers,
  ...transferHandlers,
  ...customerHandlers,
  ...orderHandlers,
  ...cashShiftHandlers,
  ...cashRegisterHandlers,
  ...storeHandlers,
  ...fiscalHandlers,
  ...reportHandlers,
  ...shopConfigHandlers,
  ...subscriptionHandlers,
];
