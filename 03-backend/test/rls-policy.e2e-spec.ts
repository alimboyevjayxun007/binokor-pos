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
import {
  createCategory, createProduct, createUnit, createWarehouse, createSupplier, resolveMainStoreId,
} from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';
import { withSuperadminContext } from '../src/database/with-superadmin-context.js';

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

  it("A.1dagi 12 'to'g'ridan-to'g'ri' jadval + order_number_counters + user_stores + user_permissions — aniq ro'yxat bilan mos", async () => {
    const withColumn = await tablesWithStoreIdColumn();
    const expected = new Set([
      'categories', 'suppliers', 'warehouses', 'products', 'stock',
      'stock_movements', 'customers', 'orders', 'supplies',
      'warehouse_transfers', 'fiscal_receipts', 'cash_shifts',
      'order_number_counters', 'user_stores',
      // PRM-02 (28-permissions-model.sql) — `user_permissions` store-skopli
      // override, KRITIK texnik shart bo'yicha RLS ro'yxatiga qo'shildi
      // (`permissions`/`role_permissions` esa GLOBAL — store_id yo'q,
      // shuning uchun bu ro'yxatda YO'Q).
      'user_permissions',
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

  /**
   * MT-06 — XATTI-HARAKAT testlari (strukturaviy emas): yuqoridagi testlar
   * faqat "policy/RLS-flag mavjudligini" tekshiradi, lekin RLS CHINDAN
   * BLOKLAYAPTIMI (kimdir `.env`dan `DB_APP_USER`ni olib tashlasa ham
   * SEZILMASDAN qolishi mumkin edi — shu "teshik" shu bilan yopiladi.
   */
  it(
    "ilova ulanadigan rol rolbypassrls=false VA rolsuper=false (`.env`dan DB_APP_USER olib tashlansa " +
      'bu test DARHOL yiqiladi)',
    async () => {
      const rows: { rolsuper: boolean; rolbypassrls: boolean }[] = await dataSource.query(
        'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user',
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]!.rolsuper).toBe(false);
      expect(rows[0]!.rolbypassrls).toBe(false);
    },
  );

  it(
    "RLS yoqilgan HAR BIR jadval: kontekstsiz holatda 0 qator, 'Asosiy do'kon' konteksti bilan esa " +
      "FAQAT shu do'konning qatorlari (pg-rls.patch.ts/tenant-context.ts CHINDAN ishlayotganining isboti)",
    async () => {
      const withColumn = await tablesWithStoreIdColumn();
      const rlsTables = [...withColumn].filter((t) => !DOCUMENTED_RLS_EXCEPTIONS.has(t));
      expect(rlsTables.length).toBeGreaterThan(0);

      const mainStoreId = await resolveMainStoreId(dataSource);

      for (const table of rlsTables) {
        // Joriy "it" o'z AsyncLocalStorage kontekstida boshlanadi — hech
        // qanday `runWithTenantContext` chaqirilmagan, demak bu — "kontekst
        // yo'q" holati (`pg-rls.patch.ts`dagi standart: hech narsa ko'rinmaydi).
        const withoutCtx = await dataSource.query(`SELECT count(*)::int AS c FROM "${table}"`);
        expect(withoutCtx[0].c).toBe(0);

        // ANIQ `mainStoreId` kontekstida — faqat shu do'kon qatorlari ko'rinishi kerak.
        const scoped = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
          dataSource.query(`SELECT count(*)::int AS c FROM "${table}"`),
        );
        // Haqiqiy (RLS'dan MUSTAQIL, `withSuperadminContext()` orqali
        // bypass qilingan) "Asosiy do'kon" qatorlari soni — RLS orqali
        // ko'ringan son bilan ANIQ teng bo'lishi kerak (ko'proq ham, kamroq
        // ham emas — ikkisi ham noto'g'ri izolyatsiya belgisi bo'lardi).
        const trueCount = await withSuperadminContext(dataSource, () =>
          dataSource.query(`SELECT count(*)::int AS c FROM "${table}" WHERE store_id = $1`, [mainStoreId]),
        );
        expect(scoped[0].c).toBe(trueCount[0].c);
      }
    },
  );

  /**
   * `27-rls-enforcement-role.sql` — "yangi jadval qo'shilganda `binokor_app`
   * ga GRANT berish unutilishi" real xavfidan himoya qiluvchi
   * `ALTER DEFAULT PRIVILEGES` mavjudligini tasdiqlovchi strukturaviy test.
   */
  it(
    "ALTER DEFAULT PRIVILEGES — public sxemadagi yangi jadval/sequence'lar ham avtomatik binokor_app'ga GRANT qilinadi",
    async () => {
      const rows: { defaclobjtype: string; acl: string }[] = await dataSource.query(`
        SELECT a.defaclobjtype, a.defaclacl::text AS acl
        FROM pg_default_acl a
        JOIN pg_namespace n ON n.oid = a.defaclnamespace
        WHERE n.nspname = 'public'
      `);
      const tableAcl = rows.find((r) => r.defaclobjtype === 'r'); // 'r' — jadvallar
      const seqAcl = rows.find((r) => r.defaclobjtype === 'S'); // 'S' — sequence'lar
      expect(tableAcl?.acl).toContain('binokor_app=');
      expect(seqAcl?.acl).toContain('binokor_app=');
    },
  );
});
