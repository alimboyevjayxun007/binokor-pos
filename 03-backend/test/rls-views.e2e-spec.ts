/**
 * Review finding (2026-12-18): the SQL views were created without `security_invoker`, so a
 * direct read through them runs with the view owner's rights and would sidestep RLS.
 * With a tenant that owns no data every view must come back empty.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

describe('RLS applies to SQL views (e2e)', () => {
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

  it('every public view is empty for a tenant without data', async () => {
    const views: { viewname: string }[] = await dataSource.query(
      "SELECT viewname FROM pg_views WHERE schemaname = 'public' ORDER BY 1",
    );
    expect(views.length).toBeGreaterThan(0);
    const leaking: string[] = [];
    await runWithTenantContext({ storeId: 2_000_000_000, bypass: false }, async () => {
      for (const { viewname } of views) {
        const [{ n }] = await dataSource.query(`SELECT count(*)::int AS n FROM "${viewname}"`);
        if (n > 0) leaking.push(`${viewname}=${n}`);
      }
    });
    expect(leaking).toEqual([]);
  });
});
