/**
 * ADR-13 — cash registers, store requisites and the receipt config, against
 * the real `binokor_test` database: CRUD, role matrix, cross-store 404s and
 * the ESC/POS test print to a local TCP "printer".
 */
import { createServer, type Server } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CashRegister,
  Store,
  User,
  UserRole,
  Warehouse,
} from '../src/database/entities/index.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';
import { createTestApp } from './helpers/app.js';
import { freePrinterPort, listenOnPrinterPort } from './helpers/printer-port.js';
import {
  createAllRoleSessions,
  deleteRoleSessions,
  type RoleSession,
} from './helpers/roles.js';
import { createWarehouse, resolveMainStoreId } from './helpers/fixtures.js';
import {
  createSessionForStore,
  createStore,
  type StoreSession,
} from './fixtures/two-store.fixture.js';

const SUFFIX = `cashreg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

describe('ADR-13 — cash registers (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  let mainStoreId: number;
  let warehouseId: number;
  let otherWarehouseId: number;
  let storeBId: number;
  let adminB: StoreSession;
  let warehouseBId: number;
  const registerIds: number[] = [];
  const registerBIds: number[] = [];

  const as = (token: string) => ({
    get: (path: string) =>
      request(app.getHttpServer())
        .get(`/api/v1${path}`)
        .set('Authorization', `Bearer ${token}`),
    post: (path: string, body: object = {}) =>
      request(app.getHttpServer())
        .post(`/api/v1${path}`)
        .set('Authorization', `Bearer ${token}`)
        .send(body),
    patch: (path: string, body: object) =>
      request(app.getHttpServer())
        .patch(`/api/v1${path}`)
        .set('Authorization', `Bearer ${token}`)
        .send(body),
  });
  const admin = () => as(sessions[UserRole.ADMIN].token);

  async function createRegister(
    body: object,
  ): Promise<Record<string, unknown>> {
    const res = await admin().post('/cash-registers', body).expect(201);
    registerIds.push(res.body.data.id as number);
    return res.body.data as Record<string, unknown>;
  }

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);
    warehouseId = await createWarehouse(dataSource, `${SUFFIX}-a`);
    otherWarehouseId = await createWarehouse(dataSource, `${SUFFIX}-b`);

    storeBId = await createStore(dataSource, `E2E kassa do'koni ${SUFFIX}`);
    adminB = await createSessionForStore(
      app,
      dataSource,
      storeBId,
      UserRole.ADMIN,
      SUFFIX,
    );
    const warehouseRepo = dataSource.getRepository(Warehouse);
    const warehouseB = await runWithTenantContext(
      { storeId: storeBId, bypass: false },
      () =>
        warehouseRepo.save(
          warehouseRepo.create({
            store_id: storeBId,
            name: `E2E ombor B ${SUFFIX}`,
          }),
        ),
    );
    warehouseBId = warehouseB.id;
    const registerB = await as(adminB.token)
      .post('/cash-registers', { warehouse_id: warehouseBId, name: 'B kassa' })
      .expect(201);
    registerBIds.push(registerB.body.data.id as number);
  });

  afterAll(async () => {
    await runWithTenantContext(
      { storeId: mainStoreId, bypass: false },
      async () => {
        if (registerIds.length > 0)
          await dataSource
            .getRepository(CashRegister)
            .delete({ id: In(registerIds) });
        await dataSource
          .getRepository(Warehouse)
          .delete([warehouseId, otherWarehouseId]);
      },
    );
    await runWithTenantContext(
      { storeId: storeBId, bypass: false },
      async () => {
        if (registerBIds.length > 0)
          await dataSource
            .getRepository(CashRegister)
            .delete({ id: In(registerBIds) });
        await dataSource.getRepository(Warehouse).delete(warehouseBId);
      },
    );
    await runWithTenantContext({ storeId: null, bypass: true }, () =>
      dataSource.getRepository(User).delete(adminB.id),
    );
    await dataSource.getRepository(Store).delete(storeBId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  describe('CRUD', () => {
    it('POST creates a BROWSER register with defaults', async () => {
      const data = await createRegister({
        warehouse_id: warehouseId,
        name: 'Kassa 1',
      });
      expect(data).toMatchObject({
        warehouse_id: warehouseId,
        warehouse: { id: warehouseId },
        name: 'Kassa 1',
        printer_connection: 'BROWSER',
        printer_host: null,
        printer_port: null,
        printer_name: null,
        paper_width: 80,
        serial_number: null,
        fiscal_module_number: null,
        is_active: true,
      });
    });

    it('NETWORK defaults the port to 9100 and requires a host', async () => {
      const data = await createRegister({
        warehouse_id: warehouseId,
        name: 'Kassa tarmoq',
        printer_connection: 'NETWORK',
        printer_host: '192.168.1.50',
        paper_width: 58,
        serial_number: 'SN-001',
        fiscal_module_number: 'FM-001',
      });
      expect(data).toMatchObject({
        printer_connection: 'NETWORK',
        printer_host: '192.168.1.50',
        printer_port: 9100,
        paper_width: 58,
      });

      const missing = await admin()
        .post('/cash-registers', {
          warehouse_id: warehouseId,
          name: 'X',
          printer_connection: 'NETWORK',
        })
        .expect(400);
      expect(missing.body.message).toBe(
        'Tarmoq (NETWORK) printeri uchun IP manzil yoki host nomi majburiy',
      );
    });

    it('USB requires a printer name', async () => {
      const res = await admin()
        .post('/cash-registers', {
          warehouse_id: warehouseId,
          name: 'Kassa USB',
          printer_connection: 'USB',
        })
        .expect(400);
      expect(res.body.message).toBe('USB printer uchun printer nomi majburiy');
      const data = await createRegister({
        warehouse_id: warehouseId,
        name: 'Kassa USB',
        printer_connection: 'USB',
        printer_name: 'XP_Q260',
      });
      expect(data).toMatchObject({
        printer_connection: 'USB',
        printer_name: 'XP_Q260',
        printer_host: null,
      });
    });

    it.each([
      [{ printer_host: '999.1.1.1' }],
      [{ printer_host: 'http://printer' }],
      [{ printer_port: 70000 }],
      [{ printer_port: 0 }],
      [{ printer_port: 80 }],
      [{ printer_port: 9110 }],
      [{ paper_width: 72 }],
      [{ printer_connection: 'AGENT' }],
    ])('rejects invalid printer fields %j (400)', async (fields) => {
      await admin()
        .post('/cash-registers', {
          warehouse_id: warehouseId,
          name: 'Yaroqsiz',
          printer_connection: 'NETWORK',
          printer_host: '10.0.0.1',
          ...fields,
        })
        .expect(400);
    });

    it('duplicate name in the same warehouse is a 409, in another warehouse it is fine', async () => {
      const dup = await admin()
        .post('/cash-registers', { warehouse_id: warehouseId, name: 'Kassa 1' })
        .expect(409);
      expect(dup.body.message).toBe(
        'Bu omborda shu nomli kassa allaqachon mavjud',
      );
      await createRegister({ warehouse_id: otherWarehouseId, name: 'Kassa 1' });
    });

    it('PATCH edits fields, switches the connection and deactivates; GET filters by warehouse', async () => {
      const created = await createRegister({
        warehouse_id: warehouseId,
        name: 'Kassa tahrir',
      });
      const id = created.id as number;

      const patched = await admin()
        .patch(`/cash-registers/${id}`, {
          name: 'Kassa tahrirlandi',
          printer_connection: 'NETWORK',
          printer_host: 'printer-1.local',
          printer_port: 9101,
        })
        .expect(200);
      expect(patched.body.data).toMatchObject({
        name: 'Kassa tahrirlandi',
        printer_host: 'printer-1.local',
        printer_port: 9101,
      });

      await admin()
        .patch(`/cash-registers/${id}`, { warehouse_id: otherWarehouseId })
        .expect(400);
      const deactivated = await admin()
        .patch(`/cash-registers/${id}`, { is_active: false })
        .expect(200);
      expect(deactivated.body.data.is_active).toBe(false);

      const list = await admin()
        .get(
          `/cash-registers?warehouseId=${warehouseId}&includeInactive=true&limit=200`,
        )
        .expect(200);
      const ids = (
        list.body.data as { id: number; warehouse_id: number }[]
      ).map((r) => r.id);
      expect(ids).toContain(id);
      expect(
        (list.body.data as { warehouse_id: number }[]).every(
          (r) => r.warehouse_id === warehouseId,
        ),
      ).toBe(true);
      expect(list.body.meta).toMatchObject({ page: 1 });

      const activeOnly = await admin()
        .get(`/cash-registers?warehouseId=${warehouseId}&limit=200`)
        .expect(200);
      expect(
        (activeOnly.body.data as { id: number }[]).map((r) => r.id),
      ).not.toContain(id);
    });

    it('there is no DELETE route', async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/cash-registers/${registerIds[0]}`)
        .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
        .expect(404);
    });
  });

  describe('role matrix', () => {
    it('SOTUVCHI reads the active list only, even with includeInactive', async () => {
      const inactive = await createRegister({
        warehouse_id: otherWarehouseId,
        name: 'Nofaol',
        is_active: false,
      });
      const seller = as(sessions[UserRole.SOTUVCHI].token);
      const list = await seller
        .get(
          `/cash-registers?warehouseId=${otherWarehouseId}&includeInactive=true&limit=200`,
        )
        .expect(200);
      const rows = list.body.data as { id: number; is_active: boolean }[];
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.is_active)).toBe(true);
      await seller.get(`/cash-registers/${inactive.id as number}`).expect(404);
      await seller.get(`/cash-registers/${registerIds[0]}`).expect(200);
    });

    it('SOTUVCHI and MENEJER cannot manage (403); MENEJER reads inactive ones', async () => {
      for (const role of [UserRole.SOTUVCHI, UserRole.MENEJER]) {
        const client = as(sessions[role].token);
        await client
          .post('/cash-registers', {
            warehouse_id: warehouseId,
            name: `Ruxsatsiz ${role}`,
          })
          .expect(403);
        await client
          .patch(`/cash-registers/${registerIds[0]}`, { name: 'Ruxsatsiz' })
          .expect(403);
        await client
          .post(`/cash-registers/${registerIds[0]}/test-print`)
          .expect(403);
      }
      const list = await as(sessions[UserRole.MENEJER].token)
        .get(`/cash-registers?includeInactive=true&limit=200`)
        .expect(200);
      expect(
        (list.body.data as { is_active: boolean }[]).some((r) => !r.is_active),
      ).toBe(true);
    });

    it('OMBORCHI has no access (403)', async () => {
      const keeper = as(sessions[UserRole.OMBORCHI].token);
      await keeper.get('/cash-registers').expect(403);
      await keeper.get(`/cash-registers/${registerIds[0]}`).expect(403);
    });
  });

  describe('cross-store isolation', () => {
    it("another store's register and warehouse answer 404", async () => {
      const [registerB] = registerBIds;
      await admin().get(`/cash-registers/${registerB}`).expect(404);
      await admin()
        .patch(`/cash-registers/${registerB}`, { name: 'Bosib olish' })
        .expect(404);
      await admin().post(`/cash-registers/${registerB}/test-print`).expect(404);
      const res = await admin()
        .post('/cash-registers', {
          warehouse_id: warehouseBId,
          name: 'Begona ombor',
        })
        .expect(404);
      expect(res.body.message).toBe('Ombor topilmadi');
      const list = await admin()
        .get('/cash-registers?includeInactive=true&limit=200')
        .expect(200);
      expect(
        (list.body.data as { id: number }[]).map((r) => r.id),
      ).not.toContain(registerB);
      await admin()
        .get(`/config/receipt?cashRegisterId=${registerB}`)
        .expect(404);
    });
  });

  describe('POST /cash-registers/:id/test-print', () => {
    let printer: Server | undefined;

    afterAll(async () => {
      const current = printer;
      if (current)
        await new Promise<void>((resolve) => current.close(() => resolve()));
    });

    it('sends the ESC/POS test receipt to a NETWORK printer inside PRINTER_TEST_ALLOWED_CIDRS', async () => {
      const received: Buffer[] = [];
      const done = new Promise<void>((resolve) => {
        printer = createServer((socket) => {
          socket.on('data', (chunk: Buffer) => received.push(chunk));
          socket.on('close', () => resolve());
        });
      });
      const port = await listenOnPrinterPort(printer!);

      const created = await createRegister({
        warehouse_id: warehouseId,
        name: 'Kassa sinov',
        printer_connection: 'NETWORK',
        printer_host: '127.0.0.1',
        printer_port: port,
      });
      const res = await admin()
        .post(`/cash-registers/${created.id as number}/test-print`)
        .expect(200);
      expect(res.body.data).toEqual({ ok: true });

      await done;
      const bytes = Buffer.concat(received);
      expect([...bytes.subarray(0, 2)]).toEqual([0x1b, 0x40]);
      expect(bytes.toString('latin1')).toContain('Sinov cheki');
      expect(bytes.toString('latin1')).toContain('Kassa: Kassa sinov');
    });

    it('answers 502 when nothing listens on the printer port', async () => {
      const port = await freePrinterPort();

      const created = await createRegister({
        warehouse_id: warehouseId,
        name: 'Kassa ulanmaydi',
        printer_connection: 'NETWORK',
        printer_host: '127.0.0.1',
        printer_port: port,
      });
      const res = await admin()
        .post(`/cash-registers/${created.id as number}/test-print`)
        .expect(502);
      expect(res.body.message).toBe(
        `Printerga ulanib bo'lmadi: 127.0.0.1:${port}`,
      );
    });

    it('refuses public addresses (400) and non-NETWORK registers (400)', async () => {
      const publicHost = await createRegister({
        warehouse_id: warehouseId,
        name: 'Kassa ommaviy',
        printer_connection: 'NETWORK',
        printer_host: '8.8.8.8',
      });
      const res = await admin()
        .post(`/cash-registers/${publicHost.id as number}/test-print`)
        .expect(400);
      expect(res.body.message).toBe(
        "Printer manzili ruxsat etilgan tarmoqlar ro'yxatida emas (PRINTER_TEST_ALLOWED_CIDRS)",
      );

      const browser = await admin()
        .post(`/cash-registers/${registerIds[0]}/test-print`)
        .expect(400);
      expect(browser.body.message).toBe(
        'Sinov cheki faqat tarmoq (NETWORK) printeri uchun yuboriladi',
      );
    });
  });

  describe('store requisites and GET /config/receipt', () => {
    it('PATCH /store/requisites is ADMIN only and validates the TIN/PINFL', async () => {
      await as(sessions[UserRole.MENEJER].token)
        .patch('/store/requisites', { inn: '123456789' })
        .expect(403);
      await as(sessions[UserRole.SOTUVCHI].token)
        .patch('/store/requisites', { inn: '123456789' })
        .expect(403);
      for (const inn of [
        '12345678',
        '1234567890',
        '12345678901a',
        '123456789012345',
      ]) {
        await as(adminB.token).patch('/store/requisites', { inn }).expect(400);
      }
    });

    it('updates the current store only and GET returns the stored values', async () => {
      const res = await as(adminB.token)
        .patch('/store/requisites', {
          legal_name: '"Kassa Test" MChJ',
          inn: '12345678901234',
          address: 'Toshkent',
          phone: '+998 71 200-00-00',
        })
        .expect(200);
      expect(res.body.data).toEqual({
        id: storeBId,
        name: `E2E kassa do'koni ${SUFFIX}`,
        legal_name: '"Kassa Test" MChJ',
        inn: '12345678901234',
        address: 'Toshkent',
        phone: '+998 71 200-00-00',
      });

      const read = await as(adminB.token).get('/store/requisites').expect(200);
      expect(read.body.data.inn).toBe('12345678901234');

      const mainStore = await admin().get('/store/requisites').expect(200);
      expect(mainStore.body.data.id).toBe(mainStoreId);
      expect(mainStore.body.data.inn).not.toBe('12345678901234');
    });

    it('GET /store/requisites is open to every store role', async () => {
      for (const role of [
        UserRole.MENEJER,
        UserRole.OMBORCHI,
        UserRole.SOTUVCHI,
      ]) {
        await as(sessions[role].token).get('/store/requisites').expect(200);
      }
    });

    it('GET /config/receipt takes the requisites from the store row and the register details from ?cashRegisterId=', async () => {
      const receipt = await as(adminB.token).get('/config/receipt').expect(200);
      expect(receipt.body.data).toMatchObject({
        legal_name: '"Kassa Test" MChJ',
        inn: '12345678901234',
        address: 'Toshkent',
        phone: '+998 71 200-00-00',
        serial_number: null,
        paper_width: null,
        cash_register_name: null,
      });

      const [registerB] = registerBIds;
      await as(adminB.token)
        .patch(`/cash-registers/${registerB}`, {
          serial_number: 'SN-B',
          fiscal_module_number: 'FM-B',
          paper_width: 58,
          printer_connection: 'USB',
          printer_name: 'XP_Q260',
        })
        .expect(200);
      const withRegister = await as(adminB.token)
        .get(`/config/receipt?cashRegisterId=${registerB}`)
        .expect(200);
      expect(withRegister.body.data).toMatchObject({
        legal_name: '"Kassa Test" MChJ',
        fiscal_module_number: 'FM-B',
        serial_number: 'SN-B',
        paper_width: 58,
        cash_register_name: 'B kassa',
      });
      // No permission guard on this route, so printer settings stay out of it.
      for (const key of ['printer_connection', 'printer_host', 'printer_port', 'printer_name']) {
        expect(withRegister.body.data).not.toHaveProperty(key);
      }
    });

    it('GET /config/receipt?cashRegisterId= of a deactivated register is 404 for SOTUVCHI, 200 for ADMIN', async () => {
      const inactive = await createRegister({ warehouse_id: warehouseId, name: 'Chek nofaol', is_active: false });
      await as(sessions[UserRole.SOTUVCHI].token).get(`/config/receipt?cashRegisterId=${inactive.id as number}`).expect(404);
      await admin().get(`/config/receipt?cashRegisterId=${inactive.id as number}`).expect(200);
    });
  });
});
