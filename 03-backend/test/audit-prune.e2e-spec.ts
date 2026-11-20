/**
 * SYS-02 — soha mutaxassisi auditi (A++ 5-band, O'RQ-547): `audit_logs`
 * saqlash muddati va `audit:prune` skripti (`src/database/audit-prune.ts`).
 *
 * Tekshiradi: saqlash muddatidan ESKI yozuv o'chadi, muddat ICHIDAGI (yangi)
 * yozuv esa SAQLANIB qoladi. `binokor_test` bazasida ishlaydi
 * (`DB_NAME=binokor_test npm run test:e2e`) — `binokor_db`ga TEGILMAYDI.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { AuditLog } from '../src/database/entities/index.js';
import { pruneAuditLogs } from '../src/database/audit-prune.js';

const RETENTION_DAYS = 90;

describe('audit:prune — saqlash muddati tozalash skripti (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let oldRowId: number;
  let newRowId: number;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    dataSource = app.get(DataSource);

    const repo = dataSource.getRepository(AuditLog);

    const oldRow = await repo.save(
      repo.create({
        action: 'AUDIT_PRUNE_TEST_OLD',
        entity: 'audit-prune-test',
        entity_id: 'old',
        method: 'GET',
        path: '/api/v1/audit-prune-test',
        status_code: 200,
      }),
    );
    oldRowId = oldRow.id;
    // `created_at` — `@CreateDateColumn`, lekin oddiy ustun sifatida ham
    // `UPDATE` qilish mumkin: saqlash muddatidan (90 kun) ANIQ 10 kun
    // ESKIROQ qilib qo'yamiz.
    const oldDate = new Date();
    oldDate.setDate(oldDate.getDate() - (RETENTION_DAYS + 10));
    await repo.update({ id: oldRowId }, { created_at: oldDate });

    const newRow = await repo.save(
      repo.create({
        action: 'AUDIT_PRUNE_TEST_NEW',
        entity: 'audit-prune-test',
        entity_id: 'new',
        method: 'GET',
        path: '/api/v1/audit-prune-test',
        status_code: 200,
      }),
    );
    newRowId = newRow.id;
    // Yangi yozuv — joriy vaqt (saqlash muddati ICHIDA), hech narsa o'zgartirilmaydi.
  }, 60_000);

  afterAll(async () => {
    const repo = dataSource.getRepository(AuditLog);
    await repo.delete({ id: oldRowId }).catch(() => undefined);
    await repo.delete({ id: newRowId }).catch(() => undefined);
    await app.close();
  });

  it(`eski (${RETENTION_DAYS + 10} kunlik) yozuv o'chadi, yangi yozuv saqlanib qoladi`, async () => {
    const repo = dataSource.getRepository(AuditLog);

    expect(await repo.findOne({ where: { id: oldRowId } })).not.toBeNull();
    expect(await repo.findOne({ where: { id: newRowId } })).not.toBeNull();

    const { deleted, storeCount, totalChecked } = await pruneAuditLogs(dataSource, RETENTION_DAYS);
    expect(deleted).toBeGreaterThanOrEqual(1);
    // MT-10 — natija endi do'konlar/tekshirilgan yozuvlar sonini HAM beradi
    // (RLS/kontekst unutilib "0 ta" deb jim noto'g'ri ishlab ketmasligi uchun).
    expect(storeCount).toBeGreaterThanOrEqual(1);
    expect(totalChecked).toBeGreaterThanOrEqual(2);

    expect(await repo.findOne({ where: { id: oldRowId } })).toBeNull();
    const stillThere = await repo.findOne({ where: { id: newRowId } });
    expect(stillThere).not.toBeNull();
    expect(stillThere!.action).toBe('AUDIT_PRUNE_TEST_NEW');
  });
});
