/** ADR-13 — receipt requisites from the store row; `.env` fallback only on a single-store platform. */
import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import { CashRegister, Store, UserRole } from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import type { AppConfig } from '../../config/configuration.js';
import { ShopConfigService } from './shop-config.service.js';

const ENV_SHOP = { legalName: 'Env MChJ', inn: '111111111', address: 'Env manzil', phone: '+998700000000', fiscalModuleNumber: 'ENV-FM' };

function matches(row: object, where: Record<string, unknown> | undefined): boolean {
  return Object.entries(where ?? {}).every(([key, value]) => (row as Record<string, unknown>)[key] === value);
}

function build(stores: Partial<Store>[], registers: Partial<CashRegister>[], shop = ENV_SHOP, storeCount = stores.length) {
  const save = vi.fn(async (s: Partial<Store>) => s);
  const storeRepo = {
    findOne: vi.fn(async (o?: { where?: Record<string, unknown> }) => stores.find((s) => matches(s, o?.where)) ?? null),
    count: vi.fn(async () => storeCount),
    save,
  } as unknown as Repository<Store>;
  const registerRepo = {
    findOne: vi.fn(async (o?: { where?: Record<string, unknown> }) => registers.find((r) => matches(r, o?.where)) ?? null),
  } as unknown as Repository<CashRegister>;
  const config = { get: vi.fn(() => shop) } as unknown as ConfigService<AppConfig, true>;
  return { service: new ShopConfigService(config, storeRepo, registerRepo), save };
}

const ADMIN: AuthUser = { id: 1, email: 'a@binokor.uz', role: UserRole.ADMIN, storeId: 1 };
const SUPERADMIN: AuthUser = { id: 9, email: 's@binokor.uz', role: UserRole.SUPERADMIN, storeId: null };
const STORE: Partial<Store> = { id: 1, name: "Asosiy do'kon", legal_name: 'Do\'kon MChJ', inn: null, address: 'Do\'kon manzili', phone: null };
const MANAGER_LESS: AuthUser = { id: 2, email: 'x@binokor.uz', role: UserRole.SOTUVCHI, storeId: 1 };
const REGISTER: Partial<CashRegister> = {
  id: 3, store_id: 1, warehouse_id: 5, name: 'Kassa 1', serial_number: 'SN-1', fiscal_module_number: null, paper_width: 58, is_active: true,
  printer_connection: 'NETWORK', printer_host: '192.168.1.5', printer_port: 9100, printer_name: null,
};

describe('ShopConfigService', () => {
  describe('receipt', () => {
    it('single-store platform: each field from the store, .env per field as a fallback', async () => {
      const { service } = build([STORE], []);
      await expect(service.receipt(ADMIN)).resolves.toEqual({
        legal_name: "Do'kon MChJ",
        inn: '111111111',
        address: "Do'kon manzili",
        phone: '+998700000000',
        fiscal_module_number: 'ENV-FM',
        serial_number: null,
        paper_width: null,
        cash_register_name: null,
      });
    });

    it("several stores: no .env fallback — empty fields stay null, legal_name falls back to the store's name", async () => {
      const { service } = build([{ ...STORE, legal_name: null }], [], ENV_SHOP, 2);
      await expect(service.receipt(ADMIN)).resolves.toEqual({
        legal_name: "Asosiy do'kon",
        inn: null,
        address: "Do'kon manzili",
        phone: null,
        fiscal_module_number: null,
        serial_number: null,
        paper_width: null,
        cash_register_name: null,
      });
    });

    it('without store or .env values keeps the old defaults', async () => {
      const empty = { legalName: '', inn: '', address: '', phone: '', fiscalModuleNumber: '' };
      const { service } = build([], [], empty);
      await expect(service.receipt(SUPERADMIN)).resolves.toMatchObject({
        legal_name: 'BINOKOR', inn: null, address: null, phone: null, fiscal_module_number: null,
      });
    });

    it('with cashRegisterId returns the register details, its own fiscal module number included', async () => {
      const { service } = build([STORE], [REGISTER]);
      await expect(service.receipt(ADMIN, 3)).resolves.toMatchObject({
        fiscal_module_number: null,
        serial_number: 'SN-1',
        paper_width: 58,
        cash_register_name: 'Kassa 1',
      });
    });

    it('never exposes printer settings', async () => {
      const { service } = build([STORE], [REGISTER]);
      const result = await service.receipt(ADMIN, 3);
      for (const key of ['printer_connection', 'printer_host', 'printer_port', 'printer_name']) {
        expect(result).not.toHaveProperty(key);
      }
    });

    it('a deactivated register is 404 for non-managers only', async () => {
      const { service } = build([STORE], [{ ...REGISTER, is_active: false }]);
      await expect(service.receipt(MANAGER_LESS, 3)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.receipt(ADMIN, 3)).resolves.toMatchObject({ cash_register_name: 'Kassa 1' });
    });

    it("answers 404 for another store's register and for a caller without a store", async () => {
      const { service } = build([STORE], [{ ...REGISTER, store_id: 2 }]);
      await expect(service.receipt(ADMIN, 3)).rejects.toBeInstanceOf(NotFoundException);
      await expect(build([STORE], [REGISTER]).service.receipt(SUPERADMIN, 3)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('requisites', () => {
    it('updates only the given fields of the current store; null clears', async () => {
      const store = { ...STORE };
      const { service, save } = build([store], []);
      const result = await service.updateRequisites({ inn: '12345678901234', address: null }, ADMIN);
      expect(result).toEqual({
        id: 1, name: "Asosiy do'kon", legal_name: "Do'kon MChJ", inn: '12345678901234', address: null, phone: null,
      });
      expect(save).toHaveBeenCalledTimes(1);
    });

    it('answers 404 without a store', async () => {
      await expect(build([STORE], []).service.getRequisites(SUPERADMIN)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
