/** ADR-15/16 — the mock API follows the subscription contract: permissions, invoices, card steps, superadmin. */
import axios from 'axios';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_PASSWORD } from './db';
import { handlers } from './handlers';
import { restrictStore, subscriptionMockState } from './subscription';
import type { AuthResponse, User } from '@/shared/types/domain';
import type { InvoiceView, PaymeCard, StoreSubscription } from '@/shared/types/subscription';

const server = setupServer(...handlers);
const client = axios.create({ baseURL: `${window.location.origin}/api/v1`, validateStatus: () => true });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  subscriptionMockState.paymeConfigured = true;
  restrictStore(1, false);
});

async function as(email: string) {
  const login = await client.post<{ data: AuthResponse }>('/auth/login', { email, password: DEMO_PASSWORD });
  return { headers: { Authorization: `Bearer ${login.data.data.access_token}` } };
}

describe('mock store-side subscription', () => {
  it('ADMIN and MENEJER read; SOTUVCHI gets 403', async () => {
    const admin = await client.get<{ data: StoreSubscription }>('/subscription', await as('admin@binokor.uz'));
    expect(admin.status).toBe(200);
    expect(admin.data.data.limits).toHaveProperty('max_users');
    expect(admin.data.data.days_left).toBeGreaterThan(0);
    expect((await client.get('/subscription', await as('menejer@binokor.uz'))).status).toBe(200);
    expect((await client.get('/subscription', await as('sotuvchi@binokor.uz'))).status).toBe(403);
  });

  it('/auth/me carries store_restricted', async () => {
    const admin = await as('admin@binokor.uz');
    expect((await client.get<{ data: User }>('/auth/me', admin)).data.data.store_restricted).toBe(false);
    restrictStore(1, true, 'SUBSCRIPTION_EXPIRED');
    expect((await client.get<{ data: User }>('/auth/me', admin)).data.data.store_restricted).toBe(true);
  });

  it('only ADMIN creates invoices; free tariff is 400; unconfigured Payme is 503', async () => {
    const admin = await as('admin@binokor.uz');
    expect((await client.post('/subscription/invoices', { tariff_id: 2 }, await as('menejer@binokor.uz'))).status).toBe(403);
    expect((await client.post('/subscription/invoices', { tariff_id: 1 }, admin)).status).toBe(400);
    expect((await client.post('/subscription/invoices', { tariff_id: 999 }, admin)).status).toBe(404);
    const ok = await client.post<{ data: InvoiceView }>('/subscription/invoices', { tariff_id: 2 }, admin);
    expect(ok.status).toBe(201);
    expect(ok.data.data.checkout_url).toContain('paycom.uz');
    subscriptionMockState.paymeConfigured = false;
    expect((await client.post('/subscription/invoices', { tariff_id: 2 }, admin)).status).toBe(503);
  });

  it('card flow: bad code is 400 PAYME_ERROR, right code pays and reopens an expired store', async () => {
    const admin = await as('admin@binokor.uz');
    restrictStore(1, true, 'SUBSCRIPTION_EXPIRED');
    const invoice = (await client.post<{ data: InvoiceView }>('/subscription/invoices', { tariff_id: 2 }, admin)).data.data;
    expect((await client.post('/subscription/cards', { number: '123', expire: '1229' }, admin)).status).toBe(400);
    const card = (await client.post<{ data: PaymeCard }>('/subscription/cards', { number: '8600123412343456', expire: '1229' }, admin)).data.data;
    expect(card.number).not.toContain('12343456');
    expect(card.verify).toBe(false);
    expect((await client.post('/subscription/cards/verify-code', { token: card.token }, admin)).data.data.sent).toBe(true);
    const bad = await client.post<{ code: string }>('/subscription/cards/verify', { token: card.token, code: '000000' }, admin);
    expect(bad.status).toBe(400);
    expect(bad.data.code).toBe('PAYME_ERROR');
    const early = await client.post(`/subscription/invoices/${invoice.id}/pay-by-card`, { token: card.token }, admin);
    expect(early.status).toBe(400);
    expect((await client.post<{ data: PaymeCard }>('/subscription/cards/verify', { token: card.token, code: subscriptionMockState.smsCode }, admin)).data.data.verify).toBe(true);
    const paid = await client.post<{ data: { paid: boolean; invoice: InvoiceView } }>(`/subscription/invoices/${invoice.id}/pay-by-card`, { token: card.token }, admin);
    expect(paid.data.data.paid).toBe(true);
    expect(paid.data.data.invoice.status).toBe('PAID');
    expect((await client.get<{ data: User }>('/auth/me', admin)).data.data.store_restricted).toBe(false);
  });
});

describe('mock superadmin billing', () => {
  it('store ADMIN is refused on every superadmin billing route', async () => {
    const admin = await as('admin@binokor.uz');
    for (const url of ['/superadmin/tariffs', '/superadmin/subscriptions', '/superadmin/payments', '/superadmin/stores/1/subscription']) {
      expect((await client.get(url, admin)).status, url).toBe(403);
    }
  });

  it('tariff create validates the code, rejects a duplicate (409) and a code change on PATCH', async () => {
    // No SUPERADMIN user in the mock data: an unknown session is allowed, as for other mock handlers.
    expect((await client.post('/superadmin/tariffs', { code: 'Bad Code', name: 'x', price: 1, period_days: 30 })).status).toBe(400);
    const created = await client.post<{ data: { id: number } }>('/superadmin/tariffs', { code: 'mock-new', name: 'Yangi', price: 1000, period_days: 30 });
    expect(created.status).toBe(201);
    expect((await client.post('/superadmin/tariffs', { code: 'mock-new', name: 'Yangi', price: 1000, period_days: 30 })).status).toBe(409);
    expect((await client.patch(`/superadmin/tariffs/${created.data.data.id}`, { code: 'other' })).status).toBe(400);
    const off = await client.patch<{ data: { is_active: boolean } }>(`/superadmin/tariffs/${created.data.data.id}/active`, { is_active: false });
    expect(off.data.data.is_active).toBe(false);
  });

  it('assigns a subscription, needs at least one field, restricts and unrestricts', async () => {
    expect((await client.patch('/superadmin/stores/2/subscription', {})).status).toBe(400);
    const patched = await client.patch<{ data: { tariff_id: number; status: string } }>('/superadmin/stores/2/subscription', { tariff_id: 3, status: 'ACTIVE' });
    expect(patched.data.data).toMatchObject({ tariff_id: 3, status: 'ACTIVE' });
    const closed = await client.post<{ data: { access_restricted: boolean; restricted_reason: string } }>('/superadmin/stores/2/restrict');
    expect(closed.data.data).toMatchObject({ access_restricted: true, restricted_reason: 'MANUAL' });
    expect((await client.post<{ data: { access_restricted: boolean } }>('/superadmin/stores/2/unrestrict')).data.data.access_restricted).toBe(false);
    const list = await client.get<{ data: Array<{ status: string }> }>('/superadmin/subscriptions', { params: { status: 'ACTIVE' } });
    expect(list.data.data.every((r) => r.status === 'ACTIVE')).toBe(true);
    expect((await client.get<{ data: unknown[] }>('/superadmin/payments', { params: { state: 2 } })).data.data.length).toBeGreaterThan(0);
  });
});
