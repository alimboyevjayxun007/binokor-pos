/**
 * Mock of the subscription / tariff API (ADR-15/16), following the backend
 * contract. The mock has one store (id 1, the demo store) for the store-side
 * endpoints and two fixture stores for the superadmin screens.
 *
 * Not mocked: the global 402 SUBSCRIPTION_REQUIRED gate on other endpoints.
 * `restrictStore(1)` only flips `store_restricted` in `/auth/me` and the
 * subscription answers.
 */
import { http, delay } from 'msw';
import type {
  InvoiceView, PaymeCard, PaymentRow, RestrictedReason, StoreSubscription, SubscriptionListItem,
  SubscriptionStatus, SuperadminStoreSubscription, SuperadminTariff,
} from '@/shared/types/subscription';
import type { PermissionCode } from '@/shared/types/permissions';

const BASE = '/api/v1';
const DAY = 86_400_000;
const daysFromNow = (n: number) => new Date(Date.now() + n * DAY).toISOString();

export interface SubscriptionMockDeps {
  ok: <T>(data: T, status?: number) => Response;
  list: <T>(rows: T[], url: URL) => Response;
  fail: (status: number, message: string, error: string, path: string, code?: string) => Response;
  /** `null` when the request is allowed, otherwise the 403 response. */
  lacks: (request: Request, code: PermissionCode, path: string) => Response | null;
}

const tariffs: SuperadminTariff[] = [
  {
    id: 1, code: 'trial', name: 'Sinov', description: 'Bepul sinov tarifi', price: 0, period_days: 30, trial_days: 30,
    max_users: 3, max_warehouses: 1, max_products: 100, features: {}, is_active: true, sort_order: 0, subscriptions_count: 1,
  },
  {
    id: 2, code: 'standard', name: 'Standart', description: "Kichik do'konlar uchun", price: 199000, period_days: 30,
    trial_days: 0, max_users: 10, max_warehouses: 3, max_products: 5000, features: {}, is_active: true, sort_order: 1,
    subscriptions_count: 1,
  },
  {
    id: 3, code: 'business', name: 'Biznes', description: 'Cheklovsiz', price: 499000, period_days: 30, trial_days: 0,
    max_users: null, max_warehouses: null, max_products: null, features: {}, is_active: true, sort_order: 2, subscriptions_count: 0,
  },
];

interface StoreRow {
  store_id: number;
  store_name: string;
  tariff_id: number;
  status: SubscriptionStatus;
  period_end: string;
  access_restricted: boolean;
  restricted_reason: RestrictedReason | null;
  restricted_at: string | null;
}

const stores: StoreRow[] = [
  { store_id: 1, store_name: 'Binokor demo', tariff_id: 2, status: 'ACTIVE', period_end: daysFromNow(20), access_restricted: false, restricted_reason: null, restricted_at: null },
  { store_id: 2, store_name: 'Chilonzor filiali', tariff_id: 1, status: 'TRIAL', period_end: daysFromNow(5), access_restricted: false, restricted_reason: null, restricted_at: null },
];

const invoices: InvoiceView[] = [
  {
    id: 1, tariff_id: 2, tariff_name: 'Standart', amount: 199000, period_days: 30, status: 'PAID',
    paid_at: daysFromNow(-10), created_at: daysFromNow(-10), checkout_url: null,
  },
];

const payments: PaymentRow[] = [
  {
    id: 1, store_id: 1, store_name: 'Binokor demo', invoice_id: 1, tariff_name: 'Standart', payme_id: '64a1f0c2e3b4a5d6c7e8f901',
    amount: 199000, amount_tiyin: 19900000, state: 2, reason: null, create_time: Date.now() - 10 * DAY,
    perform_time: Date.now() - 10 * DAY, cancel_time: 0, created_at: daysFromNow(-10),
  },
];

export const subscriptionMockState = { paymeConfigured: true, smsCode: '666666' };

/** Test and dev helper: closes or opens the demo store. */
export function restrictStore(storeId: number, restricted: boolean, reason: RestrictedReason = 'MANUAL') {
  const row = stores.find((s) => s.store_id === storeId);
  if (!row) return;
  row.access_restricted = restricted;
  row.restricted_reason = restricted ? reason : null;
  row.restricted_at = restricted ? new Date().toISOString() : null;
}

export const isStoreRestricted = (storeId = 1) => !!stores.find((s) => s.store_id === storeId)?.access_restricted;

const tariffOf = (id: number) => tariffs.find((t) => t.id === id) ?? null;
const view = ({ subscriptions_count: _count, ...rest }: SuperadminTariff) => rest;
const daysLeft = (end: string) => Math.max(0, Math.ceil((new Date(end).getTime() - Date.now()) / DAY));

const usage = { users: 4, warehouses: 2, products: 120 };
const limitsOf = (t: SuperadminTariff | null) => ({
  max_users: t?.max_users ?? null, max_warehouses: t?.max_warehouses ?? null, max_products: t?.max_products ?? null,
});

function storeSubscription(row: StoreRow): StoreSubscription {
  const tariff = tariffOf(row.tariff_id);
  return {
    store_id: row.store_id, status: row.status, tariff: tariff ? view(tariff) : null, trial_ends_at: null,
    period_start: daysFromNow(-10), period_end: row.period_end, days_left: daysLeft(row.period_end),
    access_restricted: row.access_restricted, restricted_reason: row.restricted_reason, restricted_at: row.restricted_at,
    limits: limitsOf(tariff), usage,
  };
}

function adminDetail(row: StoreRow): SuperadminStoreSubscription {
  const tariff = tariffOf(row.tariff_id);
  return {
    id: row.store_id, store_id: row.store_id, store_name: row.store_name, store_is_active: true,
    access_restricted: row.access_restricted, restricted_reason: row.restricted_reason, tariff_id: row.tariff_id,
    status: row.status, trial_ends_at: null, period_start: daysFromNow(-10), period_end: row.period_end,
    days_left: daysLeft(row.period_end), tariff: tariff ? view(tariff) : null, limits: limitsOf(tariff), usage,
  };
}

function listItem(row: StoreRow): SubscriptionListItem {
  const tariff = tariffOf(row.tariff_id);
  return {
    id: row.store_id, store_id: row.store_id, store_name: row.store_name, store_is_active: true,
    access_restricted: row.access_restricted, restricted_reason: row.restricted_reason, tariff_id: row.tariff_id,
    tariff_code: tariff?.code ?? null, tariff_name: tariff?.name ?? null, status: row.status, trial_ends_at: null,
    period_start: daysFromNow(-10), period_end: row.period_end, days_left: daysLeft(row.period_end),
  };
}

/** Mock cards by token; the number never leaves this function. */
const cards = new Map<string, { verified: boolean }>();
let nextId = 100;

export function createSubscriptionHandlers({ ok, list, fail, lacks }: SubscriptionMockDeps) {
  const readOnly = (request: Request, path: string) => lacks(request, 'subscription.read', path);
  const payOnly = (request: Request, path: string) => lacks(request, 'subscription.pay', path);
  const tariffAdmin = (request: Request, path: string) => lacks(request, 'platform.tariffs.manage', path);
  const subAdmin = (request: Request, path: string) => lacks(request, 'platform.subscriptions.manage', path);
  const demoStore = () => stores[0]!;

  return [
    /* ===== store side ===== */
    http.get(`${BASE}/subscription`, async ({ request }) => {
      await delay(100);
      return readOnly(request, '/subscription') ?? ok(storeSubscription(demoStore()));
    }),

    http.get(`${BASE}/subscription/tariffs`, async ({ request }) => {
      await delay(100);
      return readOnly(request, '/subscription/tariffs') ?? ok(tariffs.filter((t) => t.is_active).map(view));
    }),

    http.post(`${BASE}/subscription/invoices`, async ({ request }) => {
      await delay(200);
      const path = '/subscription/invoices';
      const denied = payOnly(request, path);
      if (denied) return denied;
      const { tariff_id } = (await request.json()) as { tariff_id?: number };
      const tariff = tariffs.find((t) => t.id === tariff_id && t.is_active);
      if (!tariff) return fail(404, 'Tarif topilmadi', 'Not Found', path);
      if (tariff.price <= 0) return fail(400, "Bepul tarif uchun to'lov kerak emas", 'Bad Request', path);
      if (!subscriptionMockState.paymeConfigured) return fail(503, 'Payme sozlanmagan', 'Service Unavailable', path);
      const id = nextId++;
      const invoice: InvoiceView = {
        id, tariff_id: tariff.id, tariff_name: tariff.name, amount: tariff.price, period_days: tariff.period_days,
        status: 'PENDING', paid_at: null, created_at: new Date().toISOString(),
        checkout_url: `https://checkout.test.paycom.uz/mock-${id}`,
      };
      invoices.unshift(invoice);
      return ok(invoice, 201);
    }),

    http.get(`${BASE}/subscription/invoices`, async ({ request }) => {
      await delay(100);
      return readOnly(request, '/subscription/invoices') ?? list(invoices, new URL(request.url));
    }),

    http.post(`${BASE}/subscription/cards`, async ({ request }) => {
      await delay(150);
      const path = '/subscription/cards';
      const denied = payOnly(request, path);
      if (denied) return denied;
      const body = (await request.json()) as { number?: string; expire?: string };
      if (!/^\d{16}$/.test(body.number ?? '') || !/^(0[1-9]|1[0-2])\d{2}$/.test(body.expire ?? '')) {
        return fail(400, "Karta ma'lumotlari noto'g'ri", 'Bad Request', path, 'PAYME_ERROR');
      }
      const token = `mock-card-${nextId++}`;
      cards.set(token, { verified: false });
      const card: PaymeCard = {
        number: `${body.number!.slice(0, 6)}******${body.number!.slice(-4)}`, expire: body.expire!, token, recurrent: false, verify: false,
      };
      return ok(card, 201);
    }),

    http.post(`${BASE}/subscription/cards/verify-code`, async ({ request }) => {
      await delay(150);
      const path = '/subscription/cards/verify-code';
      const denied = payOnly(request, path);
      if (denied) return denied;
      const { token } = (await request.json()) as { token?: string };
      if (!token || !cards.has(token)) return fail(400, 'Karta topilmadi', 'Bad Request', path, 'PAYME_ERROR');
      return ok({ sent: true, phone: '99890*****67', wait: 60000 });
    }),

    http.post(`${BASE}/subscription/cards/verify`, async ({ request }) => {
      await delay(150);
      const path = '/subscription/cards/verify';
      const denied = payOnly(request, path);
      if (denied) return denied;
      const { token, code } = (await request.json()) as { token?: string; code?: string };
      const card = token ? cards.get(token) : undefined;
      if (!card) return fail(400, 'Karta topilmadi', 'Bad Request', path, 'PAYME_ERROR');
      if (code !== subscriptionMockState.smsCode) return fail(400, "SMS-kod noto'g'ri", 'Bad Request', path, 'PAYME_ERROR');
      card.verified = true;
      const verified: PaymeCard = { number: '860000******0000', expire: '1229', token: token!, recurrent: false, verify: true };
      return ok(verified);
    }),

    http.post(`${BASE}/subscription/invoices/:id/pay-by-card`, async ({ request, params }) => {
      await delay(250);
      const path = `/subscription/invoices/${String(params.id)}/pay-by-card`;
      const denied = payOnly(request, path);
      if (denied) return denied;
      const { token } = (await request.json()) as { token?: string };
      const invoice = invoices.find((i) => i.id === Number(params.id));
      if (!invoice) return fail(404, 'Hisob-faktura topilmadi', 'Not Found', path);
      if (!token || !cards.get(token)?.verified) return fail(400, 'Karta tasdiqlanmagan', 'Bad Request', path, 'PAYME_ERROR');
      const row = demoStore();
      invoice.status = 'PAID';
      invoice.paid_at = new Date().toISOString();
      row.tariff_id = invoice.tariff_id;
      row.status = 'ACTIVE';
      row.period_end = new Date(Math.max(Date.now(), new Date(row.period_end).getTime()) + invoice.period_days * DAY).toISOString();
      if (row.restricted_reason === 'SUBSCRIPTION_EXPIRED') restrictStore(row.store_id, false);
      cards.delete(token);
      return ok({ paid: true, invoice });
    }),

    /* ===== superadmin: tariffs ===== */
    http.get(`${BASE}/superadmin/tariffs`, async ({ request }) => {
      await delay(100);
      const denied = tariffAdmin(request, '/superadmin/tariffs');
      if (denied) return denied;
      const url = new URL(request.url);
      const q = url.searchParams.get('search')?.trim().toLowerCase();
      const active = url.searchParams.get('isActive');
      const rows = tariffs
        .filter((t) => !q || t.name.toLowerCase().includes(q) || t.code.includes(q))
        .filter((t) => active === null || String(t.is_active) === active)
        .sort((a, b) => a.sort_order - b.sort_order);
      return list(rows, url);
    }),

    http.post(`${BASE}/superadmin/tariffs`, async ({ request }) => {
      await delay(150);
      const path = '/superadmin/tariffs';
      const denied = tariffAdmin(request, path);
      if (denied) return denied;
      const body = (await request.json()) as Partial<SuperadminTariff>;
      if (!body.code || !/^[a-z0-9][a-z0-9_-]{1,49}$/.test(body.code) || !body.name) {
        return fail(400, "Kod yoki nom noto'g'ri", 'Bad Request', path);
      }
      if (tariffs.some((t) => t.code === body.code)) return fail(409, 'Bu kodli tarif mavjud', 'Conflict', path);
      const tariff: SuperadminTariff = {
        id: nextId++, code: body.code, name: body.name, description: body.description ?? null, price: body.price ?? 0,
        period_days: body.period_days ?? 30, trial_days: body.trial_days ?? 0, max_users: body.max_users ?? null,
        max_warehouses: body.max_warehouses ?? null, max_products: body.max_products ?? null, features: {},
        is_active: body.is_active ?? true, sort_order: body.sort_order ?? 0, subscriptions_count: 0,
      };
      tariffs.push(tariff);
      return ok(tariff, 201);
    }),

    http.patch(`${BASE}/superadmin/tariffs/:id/active`, async ({ request, params }) => {
      await delay(100);
      const path = `/superadmin/tariffs/${String(params.id)}/active`;
      const denied = tariffAdmin(request, path);
      if (denied) return denied;
      const tariff = tariffs.find((t) => t.id === Number(params.id));
      if (!tariff) return fail(404, 'Tarif topilmadi', 'Not Found', path);
      tariff.is_active = ((await request.json()) as { is_active: boolean }).is_active;
      return ok(tariff);
    }),

    http.patch(`${BASE}/superadmin/tariffs/:id`, async ({ request, params }) => {
      await delay(150);
      const path = `/superadmin/tariffs/${String(params.id)}`;
      const denied = tariffAdmin(request, path);
      if (denied) return denied;
      const tariff = tariffs.find((t) => t.id === Number(params.id));
      if (!tariff) return fail(404, 'Tarif topilmadi', 'Not Found', path);
      const body = (await request.json()) as Partial<SuperadminTariff> & { code?: string };
      if ('code' in body) return fail(400, "Tarif kodini o'zgartirib bo'lmaydi", 'Bad Request', path);
      Object.assign(tariff, body);
      return ok(tariff);
    }),

    /* ===== superadmin: subscriptions ===== */
    http.get(`${BASE}/superadmin/subscriptions`, async ({ request }) => {
      await delay(100);
      const denied = subAdmin(request, '/superadmin/subscriptions');
      if (denied) return denied;
      const url = new URL(request.url);
      const status = url.searchParams.get('status');
      const q = url.searchParams.get('search')?.trim().toLowerCase();
      const rows = stores
        .filter((s) => !status || s.status === status)
        .filter((s) => !q || s.store_name.toLowerCase().includes(q))
        .map(listItem);
      return list(rows, url);
    }),

    http.get(`${BASE}/superadmin/stores/:id/subscription`, async ({ request, params }) => {
      await delay(100);
      const path = `/superadmin/stores/${String(params.id)}/subscription`;
      const denied = subAdmin(request, path);
      if (denied) return denied;
      const row = stores.find((s) => s.store_id === Number(params.id));
      return row ? ok(adminDetail(row)) : fail(404, "Do'kon topilmadi", 'Not Found', path);
    }),

    http.patch(`${BASE}/superadmin/stores/:id/subscription`, async ({ request, params }) => {
      await delay(150);
      const path = `/superadmin/stores/${String(params.id)}/subscription`;
      const denied = subAdmin(request, path);
      if (denied) return denied;
      const row = stores.find((s) => s.store_id === Number(params.id));
      if (!row) return fail(404, "Do'kon topilmadi", 'Not Found', path);
      const body = (await request.json()) as { tariff_id?: number; period_end?: string; status?: SubscriptionStatus };
      if (body.tariff_id === undefined && !body.period_end && !body.status) {
        return fail(400, "Kamida bitta maydon kerak", 'Bad Request', path);
      }
      if (body.tariff_id !== undefined) {
        if (!tariffOf(body.tariff_id)) return fail(404, 'Tarif topilmadi', 'Not Found', path);
        row.tariff_id = body.tariff_id;
      }
      if (body.period_end) row.period_end = body.period_end;
      if (body.status) row.status = body.status;
      return ok(adminDetail(row));
    }),

    ...(['restrict', 'unrestrict'] as const).map((action) =>
      http.post(`${BASE}/superadmin/stores/:id/${action}`, async ({ request, params }) => {
        await delay(100);
        const path = `/superadmin/stores/${String(params.id)}/${action}`;
        const denied = subAdmin(request, path);
        if (denied) return denied;
        const row = stores.find((s) => s.store_id === Number(params.id));
        if (!row) return fail(404, "Do'kon topilmadi", 'Not Found', path);
        restrictStore(row.store_id, action === 'restrict', 'MANUAL');
        return ok({
          id: row.store_id, store_id: row.store_id, access_restricted: row.access_restricted,
          restricted_reason: row.restricted_reason, restricted_at: row.restricted_at,
        });
      }),
    ),

    /* ===== superadmin: payments ===== */
    http.get(`${BASE}/superadmin/payments`, async ({ request }) => {
      await delay(100);
      const denied = subAdmin(request, '/superadmin/payments');
      if (denied) return denied;
      const url = new URL(request.url);
      const state = url.searchParams.get('state');
      const storeId = url.searchParams.get('store_id');
      return list(
        payments.filter((p) => (!state || String(p.state) === state) && (!storeId || String(p.store_id) === storeId)),
        url,
      );
    }),
  ];
}
