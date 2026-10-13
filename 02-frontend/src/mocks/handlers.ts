/**
 * Mock API — brief 6-bo'limidagi shartnomani bir-bir bajaradi.
 *
 * Muhim: javob formati, status kodlari va xato matnlari 3-bosqichda yoziladigan
 * NestJS backend bilan AYNAN bir xil bo'lishi kerak. Shunda 4-bosqichda mockni
 * o'chirish kifoya — frontend kodiga tegilmaydi.
 */
import { HttpResponse, http, delay } from 'msw';
import {
  DEMO_PASSWORD, customers, categories, movements, orderItems, orders, payments,
  products, stock, suppliers, units, users, warehouses, nextId,
} from './db';
import type {
  Category, Customer, DashboardReport, Order, OrderItem, Product, SalesReport,
  StockLevel, StockMovement, Supplier, User, Warehouse,
} from '@/shared/types/domain';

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

function fail(status: number, message: string, error: string, path: string) {
  return HttpResponse.json(
    { statusCode: status, message, error, path, timestamp: new Date().toISOString() },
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

function hydrateProduct(product: Product): Product {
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
  };
}

function hydrateOrder(order: Order, withItems = false): Order {
  const customer = customerOf(order.customer_id);
  const warehouse = warehouseOf(order.warehouse_id);
  const user = userOf(order.user_id);
  const result: Order = {
    ...order,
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
    const user: User = {
      id: nextId(users),
      full_name: body.full_name,
      email: body.email,
      role: body.role ?? 'SOTUVCHI',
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
    return response ?? ok(user);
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
    const hydrated = rows.map((s) => ({ ...s, product_count: products.filter((p) => p.supplier_id === s.id).length }));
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

/* ===== Mahsulotlar ===== */

const productHandlers = [
  http.get(`${BASE}/products/low-stock`, async () => {
    await delay(150);
    const rows = products
      .map(hydrateProduct)
      .filter((p) => p.stock_level === 'KRITIK')
      .sort((a, b) => (a.total_stock ?? 0) / (a.min_stock || 1) - (b.total_stock ?? 0) / (b.min_stock || 1));
    return HttpResponse.json({ data: rows, meta: { page: 1, limit: rows.length, total: rows.length, totalPages: 1 } });
  }),

  http.get(`${BASE}/products/:id`, async ({ params }) => {
    await delay(150);
    const product = products.find((p) => p.id === Number(params.id));
    if (!product) return notFound(`/products/${params.id}`, 'Mahsulot topilmadi');
    return ok(hydrateProduct(product));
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

    let hydrated = rows.map(hydrateProduct);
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

    return list(rows, url);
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

    return ok({
      warehouses: perWarehouse,
      total_value: perWarehouse.reduce((sum, w) => sum + w.value, 0),
      product_count: products.length,
      levels,
    });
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

    return list(rows.map(hydrateMovement), url);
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

    const sign = body.type === 'KIRIM' ? 1 : -1;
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
    };
    movements.unshift(movement);
    return ok(hydrateMovement(movement), 201);
  }),
];

/* ===== Mijozlar ===== */

const customerHandlers = [
  http.get(`${BASE}/customers/:id`, async ({ params }) => {
    await delay(150);
    const customer = customers.find((c) => c.id === Number(params.id));
    if (!customer) return notFound(`/customers/${params.id}`, 'Mijoz topilmadi');
    return ok(customer);
  }),

  http.get(`${BASE}/customers`, async ({ request }) => {
    await delay(180);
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
      inn: body.inn ?? null, debt: 0, order_count: 0, total_purchase: 0, last_order_at: null,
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
];

/* ===== Sotuvlar ===== */

function recalcCustomer(customerId: number) {
  const customer = customers.find((c) => c.id === customerId);
  if (!customer) return;
  const own = orders.filter((o) => o.customer_id === customerId && o.status !== 'BEKOR_QILINGAN');
  customer.debt = own.reduce((sum, o) => sum + (o.total_amount - o.paid_amount), 0);
  customer.order_count = own.length;
  customer.total_purchase = own.reduce((sum, o) => sum + o.total_amount, 0);
  customer.last_order_at = own.at(-1)?.created_at ?? null;
}

function paymentStatusOf(total: number, paid: number) {
  if (paid <= 0) return 'TOLANMAGAN' as const;
  if (paid >= total) return 'TOLANGAN' as const;
  return 'QISMAN' as const;
}

const orderHandlers = [
  http.get(`${BASE}/orders/:id`, async ({ params }) => {
    await delay(180);
    const order = orders.find((o) => o.id === Number(params.id));
    if (!order) return notFound(`/orders/${params.id}`, 'Sotuv topilmadi');
    return ok(hydrateOrder(order, true));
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
    return list(rows.map((o) => hydrateOrder(o)), url);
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
      const price = item.unit_price ?? product.sale_price;
      const total = price * item.quantity;
      subtotal += total;
      rows.push({ id: nextId(orderItems) + rows.length, order_id: orderId, product_id: product.id, quantity: item.quantity, unit_price: price, total_price: total });
    }

    const discount = Math.max(0, Math.min(body.discount ?? 0, subtotal));
    const totalAmount = subtotal - discount;
    const paid = Math.max(0, Math.min(body.payment?.amount ?? 0, totalAmount));
    const createdAt = new Date().toISOString();

    const order: Order = {
      id: orderId,
      order_number: `SOT-2026-${String(orderId).padStart(6, '0')}`,
      customer_id: customer.id,
      warehouse_id: warehouse.id,
      user_id: 1,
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
        user_id: 1, created_at: createdAt,
      });
    }

    if (paid > 0 && body.payment) {
      payments.push({ id: nextId(payments), order_id: orderId, amount: paid, method: body.payment.method, user_id: 1, paid_at: createdAt, note: null });
    }

    recalcCustomer(customer.id);
    return ok(hydrateOrder(order, true), 201);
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

    order.status = status;
    order.updated_at = new Date().toISOString();
    recalcCustomer(order.customer_id);
    return ok(hydrateOrder(order, true));
  }),

  http.post(`${BASE}/orders/:id/payments`, async ({ request, params }) => {
    await delay(300);
    const order = orders.find((o) => o.id === Number(params.id));
    if (!order) return notFound(`/orders/${params.id}`, 'Sotuv topilmadi');

    const body = (await request.json()) as { amount: number; method: 'NAQD' | 'PLASTIK' | 'OTKAZMA'; note?: string };
    if (!body.amount || body.amount <= 0) return fail(400, "To'lov summasi noldan katta bo'lishi kerak", 'Bad Request', `/orders/${order.id}/payments`);

    const remaining = order.total_amount - order.paid_amount;
    if (body.amount > remaining) {
      return conflict(`/orders/${order.id}/payments`, `To'lov qoldiqdan ko'p: qolgan summa ${remaining}`);
    }

    payments.push({ id: nextId(payments), order_id: order.id, amount: body.amount, method: body.method, user_id: 1, paid_at: new Date().toISOString(), note: body.note ?? null });
    order.paid_amount += body.amount;
    order.payment_status = paymentStatusOf(order.total_amount, order.paid_amount);
    order.updated_at = new Date().toISOString();
    recalcCustomer(order.customer_id);

    return ok(hydrateOrder(order, true), 201);
  }),
];

/* ===== Hisobotlar ===== */

const monthKey = (iso: string) => iso.slice(0, 7);

const reportHandlers = [
  http.get(`${BASE}/reports/dashboard`, async () => {
    await delay(350);
    const now = new Date();
    const thisMonth = monthKey(now.toISOString());
    const prev = new Date(now);
    prev.setMonth(prev.getMonth() - 1);
    const prevMonth = monthKey(prev.toISOString());

    const valid = orders.filter((o) => o.status !== 'BEKOR_QILINGAN');
    const sumOf = (month: string) =>
      valid.filter((o) => monthKey(o.created_at) === month).reduce((s, o) => s + o.total_amount, 0);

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
        byRoot.set(rootId, (byRoot.get(rootId) ?? 0) + item.total_price);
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

    const unpaid = valid.reduce((sum, o) => sum + (o.total_amount - o.paid_amount), 0);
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
    return ok(report);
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

    const revenue = scope.reduce((s, o) => s + o.total_amount, 0);
    const cost = items.reduce((s, i) => {
      const product = products.find((p) => p.id === i.product_id);
      return s + i.quantity * (product?.purchase_price ?? 0);
    }, 0);

    // Oylar kesimida tushum va foyda
    const months = new Map<string, { revenue: number; cost: number }>();
    for (const order of scope) {
      const key = monthKey(order.created_at);
      const bucket = months.get(key) ?? { revenue: 0, cost: 0 };
      bucket.revenue += order.total_amount;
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
      bucket.revenue += item.total_price;
      byProduct.set(item.product_id, bucket);
    }

    // Eng faol mijozlar
    const byCustomer = new Map<number, { count: number; total: number }>();
    for (const order of scope) {
      const bucket = byCustomer.get(order.customer_id) ?? { count: 0, total: 0 };
      bucket.count += 1;
      bucket.total += order.total_amount;
      byCustomer.set(order.customer_id, bucket);
    }

    const report: SalesReport = {
      total_revenue: revenue,
      order_count: scope.length,
      average_check: scope.length ? Math.round(revenue / scope.length) : 0,
      net_profit: revenue - cost,
      net_profit_delta: 18.2,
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
    return ok(report);
  }),
];

export const handlers = [
  ...authHandlers,
  ...referenceHandlers,
  ...userHandlers,
  ...productHandlers,
  ...stockHandlers,
  ...customerHandlers,
  ...orderHandlers,
  ...reportHandlers,
];
