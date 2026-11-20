/**
 * MT-06/MT-09 (ACCEPTANCE-2.md) — RLS/`store_id` STRUKTURAVIY muvofiqlik
 * testi. "Unutilgan filtr test bilan ushlanishi" talabining ANIQ,
 * avtomatik, inson ko'rigiga bog'liq bo'lmagan implementatsiyasi: agar
 * yangi jadval `store_id` ustuni bilan qo'shilib, RLS policy YOZISHNI
 * unutilsa — bu test QIZARADI (CI'da ko'rinmay qolmaydi).
 *
 * YAGONA, HUJJATLASHTIRILGAN istisno — `audit_logs`: `store_id` NULLABLE
 * (platforma darajasidagi yozuvlar uchun, A.7/AUD-01), shuning uchun RLS
 * SIYOSATI unga ATAYLAB yoqilmagan — izolyatsiyasi APP DARAJASIDA
 * (`AuditLogsService.findAll`, SO'ZSIZ qo'llanadigan `store_id` filtri)
 * ta'minlanadi, MT-03/AUD-01 testlari orqali TASDIQLANADI.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { Client as PgClient } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { UserRole } from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import { createCategory, createProduct, createUnit, createWarehouse, createSupplier } from './helpers/fixtures.js';

/** A.7/AUD-01 — ATAYLAB RLS'dan chetlantirilgan, HUJJATLASHTIRILGAN YAGONA istisno. */
const DOCUMENTED_RLS_EXCEPTIONS = new Set(['audit_logs']);

describe('MT-06/MT-09 — RLS strukturaviy muvofiqlik (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  async function tablesWithStoreIdColumn(): Promise<Set<string>> {
    const rows: { table_name: string }[] = await dataSource.query(`
      SELECT DISTINCT table_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'store_id'
    `);
    return new Set(rows.map((r) => r.table_name));
  }

  async function tablesWithRlsEnabled(): Promise<Set<string>> {
    const rows: { relname: string }[] = await dataSource.query(`
      SELECT c.relname FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = true
    `);
    return new Set(rows.map((r) => r.relname));
  }

  async function tablesWithForceRls(): Promise<Set<string>> {
    const rows: { relname: string }[] = await dataSource.query(`
      SELECT c.relname FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity = true
    `);
    return new Set(rows.map((r) => r.relname));
  }

  async function tablesWithStoreIsolationPolicy(): Promise<Set<string>> {
    const rows: { tablename: string }[] = await dataSource.query(`
      SELECT tablename FROM pg_policies WHERE schemaname = 'public' AND policyname = 'store_isolation'
    `);
    return new Set(rows.map((r) => r.tablename));
  }

  it("store_id ustuni bor HAR BIR jadvalda RLS ENABLE qilingan (audit_logs'dan tashqari)", async () => {
    const withColumn = await tablesWithStoreIdColumn();
    const withRls = await tablesWithRlsEnabled();

    const missing = [...withColumn].filter(
      (t) => !DOCUMENTED_RLS_EXCEPTIONS.has(t) && !withRls.has(t),
    );
    expect(missing).toEqual([]);

    // Teskari tomon — RLS yoqilgan jadval `store_id`siz qolmasligi kerak
    // (ya'ni RLS "ortiqcha" joyga ham yoqilib qolmagan — ikki ro'yxat
    // ANIQ bir xil to'plam, hujjatlashtirilgan istisnodan tashqari).
    const extra = [...withRls].filter((t) => !withColumn.has(t));
    expect(extra).toEqual([]);
  });

  it('store_id ustuni bor HAR BIR jadvalda FORCE ROW LEVEL SECURITY ham yoqilgan', async () => {
    const withColumn = await tablesWithStoreIdColumn();
    const withForce = await tablesWithForceRls();
    const missing = [...withColumn].filter(
      (t) => !DOCUMENTED_RLS_EXCEPTIONS.has(t) && !withForce.has(t),
    );
    expect(missing).toEqual([]);
  });

  it("store_id ustuni bor HAR BIR jadvalda 'store_isolation' policy mavjud", async () => {
    const withColumn = await tablesWithStoreIdColumn();
    const withPolicy = await tablesWithStoreIsolationPolicy();
    const missing = [...withColumn].filter(
      (t) => !DOCUMENTED_RLS_EXCEPTIONS.has(t) && !withPolicy.has(t),
    );
    expect(missing).toEqual([]);
  });

  it("A.1dagi 12 'to'g'ridan-to'g'ri' jadval + order_number_counters + user_stores — aniq ro'yxat bilan mos", async () => {
    const withColumn = await tablesWithStoreIdColumn();
    const expected = new Set([
      'categories', 'suppliers', 'warehouses', 'products', 'stock',
      'stock_movements', 'customers', 'orders', 'supplies',
      'warehouse_transfers', 'fiscal_receipts', 'cash_shifts',
      'order_number_counters', 'user_stores',
      // audit_logs — store_id BOR, lekin RLS'dan istisno (yuqoridagi testlar).
      'audit_logs',
    ]);
    expect([...withColumn].sort()).toEqual([...expected].sort());
  });

  it("SET LOCAL app.current_store_id boshqa (keyingi) tranzaksiyaga 'oqib qolmaydi'", async () => {
    // A.3/MT-06 — `SET LOCAL` (oddiy `SET` EMAS) ishlatilgani uchun har
    // tranzaksiya TUGAGANDA standart holatga (NULL) qaytishi SHART.
    await dataSource.transaction(async (manager) => {
      await manager.query("SELECT set_config('app.current_store_id', '777', true)");
      const inside = await manager.query("SELECT current_setting('app.current_store_id', true) AS v");
      expect(inside[0].v).toBe('777');
    });

    await dataSource.transaction(async (manager) => {
      const after = await manager.query("SELECT current_setting('app.current_store_id', true) AS v");
      expect(after[0].v === '' || after[0].v === null).toBe(true);
    });
  });
});
