/**
 * ADR-13 — `CashRegistersService` unit tests with in-memory repositories (the
 * same hand-written fake style as `cash-shifts.service.spec.ts`).
 */
import { createServer, type Server } from 'node:net';
import {
  BadGatewayException, BadRequestException, ConflictException, ForbiddenException, NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import { CashRegister, CashShift, UserRole, Warehouse } from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import { CASH_REGISTER_MESSAGES, CashRegistersService, normalizePrinterSettings } from './cash-registers.service.js';
import { freePrinterPort, listenOnPrinterPort } from '../../../test/helpers/printer-port.js';

type Row = Partial<CashRegister> & { id: number };

function matches(row: object, where: Record<string, unknown> | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, value]) => (row as Record<string, unknown>)[key] === value);
}

type CallLog = { entity: string; method: string; options?: unknown }[];

function fakeRepos(registers: Row[], warehouses: Partial<Warehouse>[], openShifts = 0, log: CallLog = []) {
  const registerRepo = {
    findOne: vi.fn(async (options?: { where?: Record<string, unknown> }) => {
      log.push({ entity: 'CashRegister', method: 'findOne', options });
      const row = registers.find((r) => matches(r, options?.where));
      if (!row) return null;
      const warehouse = warehouses.find((w) => w.id === row.warehouse_id) ?? null;
      return { ...row, warehouse };
    }),
    create: vi.fn((data: Partial<CashRegister>) => data),
    save: vi.fn(async (data: Partial<CashRegister>) => {
      const id = data.id ?? registers.length + 1;
      const existing = registers.findIndex((r) => r.id === id);
      const { warehouse: _warehouse, ...plain } = data;
      const saved = { ...plain, id } as Row;
      if (existing >= 0) registers[existing] = saved;
      else registers.push(saved);
      return saved;
    }),
  } as unknown as Repository<CashRegister>;
  const warehouseRepo = {
    findOne: vi.fn(async (options?: { where?: Record<string, unknown> }) => {
      log.push({ entity: 'Warehouse', method: 'findOne', options });
      return warehouses.find((w) => matches(w, options?.where)) ?? null;
    }),
  } as unknown as Repository<Warehouse>;
  const shiftRepo = {
    count: vi.fn(async () => {
      log.push({ entity: 'CashShift', method: 'count' });
      return openShifts;
    }),
  } as unknown as Repository<CashShift>;
  const byEntity = new Map<unknown, unknown>([[CashRegister, registerRepo], [Warehouse, warehouseRepo], [CashShift, shiftRepo]]);
  const manager = { getRepository: (entity: unknown) => byEntity.get(entity) };
  const dataSource = {
    transaction: vi.fn(async (cb: (m: typeof manager) => unknown) => cb(manager)),
  } as unknown as DataSource;
  return { registerRepo, dataSource };
}

const DEV_CIDRS = ['127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'];

function config(cidrs: string[]): ConfigService {
  return { get: vi.fn((key: string) => (key === 'printerTestAllowedCidrs' ? cidrs : undefined)) } as unknown as ConfigService;
}

const ADMIN: AuthUser = { id: 1, email: 'a@binokor.uz', role: UserRole.ADMIN, storeId: 1 };
const SOTUVCHI: AuthUser = { id: 2, email: 's@binokor.uz', role: UserRole.SOTUVCHI, storeId: 1 };
const WAREHOUSES: Partial<Warehouse>[] = [
  { id: 5, store_id: 1, name: 'Markaziy' },
  { id: 9, store_id: 2, name: 'Begona' },
];

function service(registers: Row[] = [], options: { openShifts?: number; cidrs?: string[]; log?: CallLog } = {}) {
  const { registerRepo, dataSource } = fakeRepos(registers, WAREHOUSES, options.openShifts ?? 0, options.log);
  return new CashRegistersService(registerRepo, dataSource, config(options.cidrs ?? DEV_CIDRS));
}

function register(overrides: Partial<CashRegister> = {}): Row {
  return {
    id: 1, store_id: 1, warehouse_id: 5, name: 'Kassa 1', printer_connection: 'BROWSER',
    printer_host: null, printer_port: null, printer_name: null, paper_width: 80,
    serial_number: null, fiscal_module_number: null, is_active: true, ...overrides,
  };
}

describe('normalizePrinterSettings', () => {
  it('NETWORK keeps host, defaults the port to 9100 and drops the USB name', () => {
    expect(normalizePrinterSettings({ printer_connection: 'NETWORK', printer_host: '192.168.1.5', printer_port: null, printer_name: 'X' }))
      .toEqual({ printer_connection: 'NETWORK', printer_host: '192.168.1.5', printer_port: 9100, printer_name: null });
  });

  it('NETWORK without a host is a 400', () => {
    expect(() => normalizePrinterSettings({ printer_connection: 'NETWORK', printer_host: null, printer_port: 9100, printer_name: null }))
      .toThrow(new BadRequestException(CASH_REGISTER_MESSAGES.networkHostRequired));
  });

  it('USB keeps the printer name only and requires it', () => {
    expect(normalizePrinterSettings({ printer_connection: 'USB', printer_host: '10.0.0.1', printer_port: 9100, printer_name: 'XP_Q260' }))
      .toEqual({ printer_connection: 'USB', printer_host: null, printer_port: null, printer_name: 'XP_Q260' });
    expect(() => normalizePrinterSettings({ printer_connection: 'USB', printer_host: null, printer_port: null, printer_name: null }))
      .toThrow(new BadRequestException(CASH_REGISTER_MESSAGES.usbNameRequired));
  });

  it('BROWSER clears every printer field', () => {
    expect(normalizePrinterSettings({ printer_connection: 'BROWSER', printer_host: '10.0.0.1', printer_port: 9100, printer_name: 'X' }))
      .toEqual({ printer_connection: 'BROWSER', printer_host: null, printer_port: null, printer_name: null });
  });
});

describe('CashRegistersService', () => {
  describe('create', () => {
    it("answers 404 for another store's warehouse", async () => {
      await expect(service().create({ warehouse_id: 9, name: 'Kassa' }, ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('answers 409 for a duplicate name in the warehouse', async () => {
      await expect(service([register()]).create({ warehouse_id: 5, name: 'Kassa 1' }, ADMIN))
        .rejects.toThrow(new ConflictException(CASH_REGISTER_MESSAGES.duplicateName));
    });

    it('stores defaults and the store of the caller', async () => {
      const rows: Row[] = [];
      const created = await service(rows).create({ warehouse_id: 5, name: 'Kassa 2', printer_connection: 'NETWORK', printer_host: '192.168.1.9' }, ADMIN);
      expect(created).toMatchObject({
        name: 'Kassa 2', warehouse: { id: 5, name: 'Markaziy' }, printer_port: 9100, paper_width: 80, is_active: true,
      });
      expect(rows[0]).toMatchObject({ store_id: 1 });
    });
  });

  describe('locking (ADR-13 races with POST /cash-shifts)', () => {
    it('create locks the warehouse row FOR UPDATE first', async () => {
      const log: CallLog = [];
      await service([], { log }).create({ warehouse_id: 5, name: 'Yangi' }, ADMIN);
      expect(log[0]).toMatchObject({
        entity: 'Warehouse', method: 'findOne', options: { where: { id: 5, store_id: 1 }, lock: { mode: 'pessimistic_write' } },
      });
    });

    it('deactivation locks the register FOR UPDATE before counting its open shifts', async () => {
      const log: CallLog = [];
      await service([register()], { log }).update(1, { is_active: false }, ADMIN);
      const steps = log.map((c) => `${c.entity}.${c.method}`);
      expect(steps.slice(0, 2)).toEqual(['CashRegister.findOne', 'CashShift.count']);
      expect(log[0]!.options).toMatchObject({ lock: { mode: 'pessimistic_write' } });
    });
  });

  describe('update', () => {
    it('switching to USB drops the network target and requires a printer name', async () => {
      const rows = [register({ printer_connection: 'NETWORK', printer_host: '192.168.1.5', printer_port: 9100 })];
      await expect(service(rows).update(1, { printer_connection: 'USB' }, ADMIN))
        .rejects.toThrow(new BadRequestException(CASH_REGISTER_MESSAGES.usbNameRequired));
      const updated = await service(rows).update(1, { printer_connection: 'USB', printer_name: 'XP_Q260' }, ADMIN);
      expect(updated).toMatchObject({ printer_connection: 'USB', printer_host: null, printer_port: null, printer_name: 'XP_Q260' });
    });

    it('keeps stored network fields when only the port changes', async () => {
      const rows = [register({ printer_connection: 'NETWORK', printer_host: '192.168.1.5', printer_port: 9100 })];
      const updated = await service(rows).update(1, { printer_port: 9101 }, ADMIN);
      expect(updated).toMatchObject({ printer_host: '192.168.1.5', printer_port: 9101 });
    });

    it('refuses to deactivate a register with an open shift (409)', async () => {
      await expect(service([register()], { openShifts: 1 }).update(1, { is_active: false }, ADMIN))
        .rejects.toThrow(new ConflictException(CASH_REGISTER_MESSAGES.openShiftOnDeactivate));
      await expect(service([register()]).update(1, { is_active: false }, ADMIN)).resolves.toMatchObject({ is_active: false });
    });

    it("answers 404 for another store's register", async () => {
      await expect(service([register({ store_id: 2 })]).update(1, { name: 'X' }, ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('findOne', () => {
    it('hides a deactivated register from SOTUVCHI but not from ADMIN', async () => {
      const rows = [register({ is_active: false })];
      await expect(service(rows).findOne(1, SOTUVCHI)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service(rows).findOne(1, ADMIN)).resolves.toMatchObject({ id: 1, is_active: false });
    });
  });

  describe('testPrint', () => {
    let server: Server | undefined;
    afterEach(async () => {
      const current = server;
      server = undefined;
      if (current) await new Promise<void>((resolve) => current.close(() => resolve()));
    });

    it('is only for NETWORK registers (400)', async () => {
      await expect(service([register()]).testPrint(1, ADMIN))
        .rejects.toThrow(new BadRequestException(CASH_REGISTER_MESSAGES.testPrintNetworkOnly));
    });

    it('refuses addresses outside PRINTER_TEST_ALLOWED_CIDRS (400)', async () => {
      await expect(service([register({ printer_connection: 'NETWORK', printer_host: '8.8.8.8', printer_port: 9100 })]).testPrint(1, ADMIN))
        .rejects.toThrow(new BadRequestException(CASH_REGISTER_MESSAGES.printerHostForbidden));
      const lan = [register({ printer_connection: 'NETWORK', printer_host: '10.1.2.3', printer_port: 9100 })];
      await expect(service(lan, { cidrs: ['192.168.1.0/24'] }).testPrint(1, ADMIN))
        .rejects.toThrow(new BadRequestException(CASH_REGISTER_MESSAGES.printerHostForbidden));
    });

    it('is disabled with an empty allowlist (403), the production default', async () => {
      const lan = [register({ printer_connection: 'NETWORK', printer_host: '192.168.1.5', printer_port: 9100 })];
      await expect(service(lan, { cidrs: [] }).testPrint(1, ADMIN))
        .rejects.toThrow(new ForbiddenException(CASH_REGISTER_MESSAGES.testPrintDisabled));
    });

    it('answers 502 with host:port when the printer refuses the connection', async () => {
      const port = await freePrinterPort();
      const rows = [register({ printer_connection: 'NETWORK', printer_host: '127.0.0.1', printer_port: port })];
      await expect(service(rows).testPrint(1, ADMIN))
        .rejects.toThrow(new BadGatewayException(`Printerga ulanib bo'lmadi: 127.0.0.1:${port}`));
    });

    it('sends the ESC/POS test receipt to the printer', async () => {
      const received: Buffer[] = [];
      const done = new Promise<void>((resolve) => {
        server = createServer((socket) => {
          socket.on('data', (chunk: Buffer) => received.push(chunk));
          socket.on('close', () => resolve());
        });
      });
      const port = await listenOnPrinterPort(server!);

      const rows = [register({ printer_connection: 'NETWORK', printer_host: '127.0.0.1', printer_port: port })];
      await expect(service(rows).testPrint(1, ADMIN)).resolves.toEqual({ ok: true });
      await done;
      const bytes = Buffer.concat(received);
      expect([...bytes.subarray(0, 2)]).toEqual([0x1b, 0x40]);
      expect(bytes.toString('latin1')).toContain('Sinov cheki');
      expect(bytes.toString('latin1')).toContain('Ombor: Markaziy');
    });
  });
});
