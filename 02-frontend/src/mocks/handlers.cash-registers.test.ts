/**
 * ADR-13 — the mock API mirrors the cash register contract: permissions,
 * printer validation, duplicate names, test print, requisites and the
 * register rule when a cash shift is opened.
 */
import axios from 'axios';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_PASSWORD } from './db';
import { handlers } from './handlers';
import type { AuthResponse, CashRegister, CashShift } from '@/shared/types/domain';

const server = setupServer(...handlers);
const client = axios.create({ baseURL: `${window.location.origin}/api/v1`, validateStatus: () => true });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

async function as(email: string) {
  const login = await client.post<{ data: AuthResponse }>('/auth/login', { email, password: DEMO_PASSWORD });
  return { headers: { Authorization: `Bearer ${login.data.data.access_token}` } };
}

const network = (extra: Record<string, unknown> = {}) => ({
  warehouse_id: 2, name: 'Filial kassa', printer_connection: 'NETWORK', printer_host: '192.168.5.10', printer_port: 9100,
  printer_name: null, paper_width: 80, serial_number: null, fiscal_module_number: null, ...extra,
});

describe('mock /cash-registers', () => {
  it('ADMIN creates; NETWORK needs a valid host and port; duplicate name in a warehouse is 409', async () => {
    const admin = await as('admin@binokor.uz');
    expect((await client.post('/cash-registers', network({ printer_host: null }), admin)).status).toBe(400);
    expect((await client.post('/cash-registers', network({ printer_port: 70000 }), admin)).status).toBe(400);
    const outOfRange = await client.post<{ message: string }>('/cash-registers', network({ printer_port: 9110 }), admin);
    expect(outOfRange.status).toBe(400);
    expect(outOfRange.data.message).toBe("Port 9100–9109 oralig'ida bo'lishi kerak");
    expect((await client.post('/cash-registers', network({ name: 'Port 9109', printer_port: 9109 }), admin)).status).toBe(201);
    expect((await client.post('/cash-registers', network({ printer_connection: 'USB', printer_host: null }), admin)).status).toBe(400);

    const created = await client.post<{ data: CashRegister }>('/cash-registers', network(), admin);
    expect(created.status).toBe(201);
    expect(created.data.data).toMatchObject({
      printer_host: '192.168.5.10', printer_port: 9100, is_active: true, warehouse: { id: 2, name: 'Yunusobod filiali' },
    });
    expect(created.data.data).not.toHaveProperty('store_id');

    expect((await client.post('/cash-registers', network({ name: 'filial KASSA' }), admin)).status).toBe(409);
  });

  it('MENEJER and SOTUVCHI may read but not manage', async () => {
    for (const email of ['menejer@binokor.uz', 'sotuvchi@binokor.uz']) {
      const session = await as(email);
      expect((await client.get('/cash-registers', session)).status).toBe(200);
      expect((await client.post('/cash-registers', network({ name: email }), session)).status).toBe(403);
      expect((await client.patch('/cash-registers/1', { is_active: false }, session)).status).toBe(403);
    }
    expect((await client.get('/cash-registers', await as('omborchi@binokor.uz'))).status).toBe(403);
  });

  it('SOTUVCHI gets active registers only, even with includeInactive', async () => {
    const admin = await as('admin@binokor.uz');
    const created = await client.post<{ data: CashRegister }>('/cash-registers', network({ name: 'Eski kassa', warehouse_id: 3 }), admin);
    await client.patch(`/cash-registers/${created.data.data.id}`, { is_active: false }, admin);

    const params = { warehouseId: 3, includeInactive: true };
    const forAdmin = await client.get<{ data: CashRegister[] }>('/cash-registers', { ...admin, params });
    expect(forAdmin.data.data.map((r) => r.name)).toContain('Eski kassa');
    const seller = await as('sotuvchi@binokor.uz');
    const forSeller = await client.get<{ data: CashRegister[] }>('/cash-registers', { ...seller, params });
    expect(forSeller.data.data.map((r) => r.name)).not.toContain('Eski kassa');

    expect((await client.get(`/cash-registers/${created.data.data.id}`, admin)).status).toBe(200);
    expect((await client.get(`/cash-registers/${created.data.data.id}`, seller)).status).toBe(404);
  });

  it('test print succeeds for LAN hosts, 502 otherwise, 400 for a non-network register', async () => {
    const admin = await as('admin@binokor.uz');
    const sent = await client.post<{ data: unknown }>('/cash-registers/1/test-print', undefined, admin);
    expect(sent.status).toBe(200);
    expect(sent.data.data).toEqual({ ok: true });
    expect((await client.post('/cash-registers/2/test-print', undefined, admin)).status).toBe(400);

    const far = await client.post<{ data: CashRegister }>('/cash-registers', network({ name: 'Uzoq', printer_host: 'printer.example.com' }), admin);
    const res = await client.post<{ message: string }>(`/cash-registers/${far.data.data.id}/test-print`, undefined, admin);
    expect(res.status).toBe(502);
    expect(res.data.message).toBe("Printerga ulanib bo'lmadi: printer.example.com:9100");
  });

  it('receipt config takes register fields from ?cashRegisterId=', async () => {
    const admin = await as('admin@binokor.uz');
    const plain = await client.get<{ data: Record<string, unknown> }>('/config/receipt', admin);
    expect(plain.data.data).toMatchObject({ cash_register_name: null, serial_number: null });
    const withRegister = await client.get<{ data: Record<string, unknown> }>('/config/receipt', { ...admin, params: { cashRegisterId: 1 } });
    expect(withRegister.data.data).toMatchObject({ cash_register_name: 'Kassa 1', serial_number: 'ZN-100001', paper_width: 80 });
    expect(withRegister.data.data).not.toHaveProperty('printer_host');
  });
});

describe('mock /store/requisites', () => {
  it('only ADMIN edits; INN must be 9 or 14 digits', async () => {
    const admin = await as('admin@binokor.uz');
    expect((await client.patch('/store/requisites', { inn: '12345' }, admin)).status).toBe(400);
    expect((await client.patch('/store/requisites', { inn: '12345678901234', legal_name: 'BINOKOR MChJ' }, admin)).status).toBe(200);
    expect((await client.patch('/store/requisites', { inn: '123456789' }, await as('menejer@binokor.uz'))).status).toBe(403);

    const seller = await client.get<{ data: Record<string, unknown> }>('/store/requisites', await as('sotuvchi@binokor.uz'));
    expect(seller.data.data).toMatchObject({ inn: '12345678901234', legal_name: 'BINOKOR MChJ' });
  });
});

describe('mock POST /cash-shifts with registers', () => {
  it("GET current without cashRegisterId returns the caller's own shift first", async () => {
    const manager = await as('menejer@binokor.uz');
    const seller = await as('sotuvchi@binokor.uz');
    // Seller's shift on register 2 is opened in the next test; here the manager opens one on register 1.
    const own = await client.post<{ data: CashShift }>('/cash-shifts', { warehouse_id: 1, cash_register_id: 1 }, manager);
    expect(own.status).toBe(201);
    const current = await client.get<{ data: CashShift }>('/cash-shifts/current', { ...manager, params: { warehouseId: 1 } });
    expect(current.data.data.id).toBe(own.data.data.id);
    expect((await client.get('/cash-shifts/current', { ...seller, params: { warehouseId: 1 } })).status).toBe(404);
    await client.patch(`/cash-shifts/${own.data.data.id}/close`, { actual_cash: 0 }, manager);
  });

  it('requires a register where the warehouse has one, and refuses one where it has none', async () => {
    const seller = await as('sotuvchi@binokor.uz');
    expect((await client.post('/cash-shifts', { warehouse_id: 1 }, seller)).status).toBe(400);
    expect((await client.post('/cash-shifts', { warehouse_id: 3, cash_register_id: 1 }, seller)).status).toBe(400);

    const opened = await client.post<{ data: CashShift }>('/cash-shifts', { warehouse_id: 1, cash_register_id: 2 }, seller);
    expect(opened.status).toBe(201);
    expect(opened.data.data.cash_register).toMatchObject({ id: 2, name: 'Kassa 2' });

    // One open shift per user, and one per register.
    expect((await client.post('/cash-shifts', { warehouse_id: 1, cash_register_id: 1 }, seller)).status).toBe(409);
    const manager = await as('menejer@binokor.uz');
    expect((await client.post('/cash-shifts', { warehouse_id: 1, cash_register_id: 2 }, manager)).status).toBe(409);

    const current = await client.get<{ data: CashShift }>('/cash-shifts/current', { ...seller, params: { warehouseId: 1, cashRegisterId: 2 } });
    expect(current.data.data.id).toBe(opened.data.data.id);
    const other = await client.get('/cash-shifts/current', { ...seller, params: { warehouseId: 1, cashRegisterId: 1 } });
    expect(other.status).toBe(404);

    // A register with an open shift cannot be deactivated.
    const admin = await as('admin@binokor.uz');
    const blocked = await client.patch<{ message: string }>('/cash-registers/2', { is_active: false }, admin);
    expect(blocked.status).toBe(409);
    expect(blocked.data.message).toBe('Bu kassada ochiq smena bor — nofaol qilishdan oldin smenani yoping');
  });
});
