/**
 * The mock API mirrors `GET /reports/sales-chart` and the ADR-13 rule that an
 * order takes the register of its creator's own open shift.
 */
import axios from 'axios';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_PASSWORD, customers, orders, stock } from './db';
import { handlers } from './handlers';
import type { AuthResponse, Order, SalesChartReport } from '@/shared/types/domain';

const server = setupServer(...handlers);
const client = axios.create({ baseURL: `${window.location.origin}/api/v1`, validateStatus: () => true });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

async function as(email: string) {
  const login = await client.post<{ data: AuthResponse }>('/auth/login', { email, password: DEMO_PASSWORD });
  return { headers: { Authorization: `Bearer ${login.data.data.access_token}` } };
}

const chart = async (range: string, session: { headers: Record<string, string> }) =>
  client.get<{ data: SalesChartReport }>(`/reports/sales-chart?range=${range}`, session);

const total = (report: SalesChartReport) => report.points.reduce((sum, p) => sum + p.amount, 0);

describe('mock /reports/sales-chart', () => {
  it('month: 30 daily, quarter: 13 Monday weeks, year: 12 months, oldest first', async () => {
    const admin = await as('admin@binokor.uz');

    const month = (await chart('month', admin)).data.data;
    expect(month.range).toBe('month');
    expect(month.points).toHaveLength(30);
    expect(month.points.every((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.period))).toBe(true);

    const quarter = (await chart('quarter', admin)).data.data;
    expect(quarter.points).toHaveLength(13);
    expect(quarter.points.every((p) => new Date(`${p.period}T00:00:00`).getDay() === 1)).toBe(true);

    const year = (await chart('year', admin)).data.data;
    expect(year.points).toHaveLength(12);
    expect(year.points.every((p) => /^\d{4}-\d{2}$/.test(p.period))).toBe(true);
    const periods = year.points.map((p) => p.period);
    expect([...periods].sort()).toEqual(periods);
    expect(total(year)).toBeGreaterThan(0);
  });

  it('SOTUVCHI gets own sales only; OMBORCHI 403; an unknown range is 400', async () => {
    const admin = (await chart('year', await as('admin@binokor.uz'))).data.data;
    const seller = (await chart('year', await as('sotuvchi@binokor.uz'))).data.data;
    expect(total(seller)).toBeLessThan(total(admin));
    const firstMonth = new Date(`${seller.points[0]!.period}-01T00:00:00`);
    const own = orders
      .filter((o) => o.user_id === 4 && o.status !== 'BEKOR_QILINGAN' && new Date(o.created_at) >= firstMonth)
      .reduce((sum, o) => sum + (o.total_amount ?? 0), 0);
    expect(total(seller)).toBe(own);

    expect((await chart('year', await as('omborchi@binokor.uz'))).status).toBe(403);
    expect((await chart('week', await as('admin@binokor.uz'))).status).toBe(400);
    const missing = await client.get('/reports/sales-chart', await as('admin@binokor.uz'));
    expect(missing.status).toBe(400);
  });
});

describe('mock /orders — ADR-13 cash register', () => {
  const productInWarehouse1 = () => stock.find((s) => s.warehouse_id === 1 && s.quantity >= 1)!.product_id;
  const newOrder = (session: { headers: Record<string, string> }) => client.post<{ data: Order }>('/orders', {
    customer_id: customers[0]!.id, warehouse_id: 1, items: [{ product_id: productInWarehouse1(), quantity: 1 }],
  }, session);

  it('without an own open shift the order has no register', async () => {
    const created = await newOrder(await as('sotuvchi@binokor.uz'));
    expect(created.status).toBe(201);
    expect(created.data.data).toMatchObject({ user_id: 4, cash_register_id: null, cash_register: null });
  });

  it("takes the register of the creator's own open shift; another user's shift does not count", async () => {
    const seller = await as('sotuvchi@binokor.uz');
    expect((await client.post('/cash-shifts', { warehouse_id: 1, cash_register_id: 1, starting_cash: 0 }, seller)).status)
      .toBe(201);

    const created = await newOrder(seller);
    expect(created.data.data).toMatchObject({ cash_register_id: 1, cash_register: { id: 1, name: 'Kassa 1' } });
    const fetched = await client.get<{ data: Order }>(`/orders/${created.data.data.id}`, seller);
    expect(fetched.data.data.cash_register).toEqual({ id: 1, name: 'Kassa 1' });

    const byManager = await newOrder(await as('menejer@binokor.uz'));
    expect(byManager.data.data).toMatchObject({ user_id: 2, cash_register_id: null });
  });
});
