/**
 * D3 (ACCEPTANCE.md, D-bo'lim ish buyrug'i — D1 nachalnik ko'rigida
 * topilgan haqiqiy hodisa): `audit_logs.action` ustuni `varchar(30)`.
 * `PRODUCT_PURCHASE_PRICE_RECALCULATED` (35 belgi) kabi uzun `action`
 * nomi yozilganda, `AuditLogsService.record()` ILGARI Postgres xatosini
 * YUTIB, audit yozuvini JIMGINA yo'qotardi — faqat tasodifan aniqlangan.
 *
 * Bu test — `record()` endi (1) chegaradan oshgan maydonni YOZISHDAN
 * OLDIN xavfsiz qisqartirishini, (2) shu haqda ANIQ `logger.warn`
 * chiqarishini, (3) yozuv baribir SAQLANISHINI (jim yo'qolmasligini), va
 * (4) saqlashdagi BOSHQA (masalan DB vaqtincha mavjud emas) xato ham
 * hech qachon jim yutilmay, `logger.error` orqali aniq chiqishini
 * tekshiradi — ASOSIY amal (chaqiruvchi funksiya) baribir buzilmasligi
 * kerak (`record()` hech qachon `throw` qilmaydi).
 */
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import type { AuditLog } from '../../database/entities/index.js';
import { AuditLogsService, type AuditLogEntry } from './audit-logs.service.js';

function baseEntry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    user_id: 1,
    user_role: 'ADMIN',
    action: 'UPDATE',
    entity: 'products',
    entity_id: '5',
    method: 'PATCH',
    path: '/products/5',
    status_code: 200,
    ip_address: null,
    user_agent: null,
    summary: null,
    ...overrides,
  };
}

/** `repo.save`/`repo.create` ni minimal taqlid qiladi — haqiqiy DB kerak emas. */
function fakeRepo(saveImpl?: (entity: AuditLog) => Promise<AuditLog>) {
  return {
    create: vi.fn((entry: AuditLogEntry) => ({ ...entry }) as unknown as AuditLog),
    save: vi.fn(saveImpl ?? (async (entity: AuditLog) => entity)),
  } as unknown as Repository<AuditLog>;
}

describe('AuditLogsService.record — uzun maydon va xatoni yutmaslik', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    // `vi.spyOn` xuddi shu metod ALLAQACHON spy bo'lsa, YANGI spy
    // yaratmasdan ESKISINI qaytaradi (chaqiruvlar tarixi bilan birga) —
    // shuning uchun har test OLDIDAN avvalgisini qayta tiklash (restore)
    // SHART, aks holda testlar bir-birining `mock.calls`ini "meros qilib
    // oladi" (xuddi shu holat sodir bo'lgan va testni yiqitgan edi).
    vi.restoreAllMocks();
    warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    errorSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("30 belgidan uzun action YOZUVDAN OLDIN qisqartiriladi, yozuv SAQLANADI va ogohlantirish chiqadi", async () => {
    const repo = fakeRepo();
    const service = new AuditLogsService(repo);

    // Haqiqiy hodisa: PRODUCT_PURCHASE_PRICE_RECALCULATED — 35 belgi.
    const longAction = 'PRODUCT_PURCHASE_PRICE_RECALCULATED';
    expect(longAction.length).toBeGreaterThan(30);

    await service.record(baseEntry({ action: longAction }));

    expect((repo.save as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
    const saved = (repo.save as ReturnType<typeof vi.fn>).mock.calls[0]![0] as AuditLogEntry;
    expect(saved.action).toBe(longAction.slice(0, 30));
    expect(saved.action.length).toBe(30);

    expect(warnSpy).toHaveBeenCalled();
    expect(String(warnSpy.mock.calls[0]![0])).toContain('action');
  });

  it('chegaraga sig\'adigan action o\'zgarishsiz saqlanadi, ogohlantirish chiqmaydi', async () => {
    const repo = fakeRepo();
    const service = new AuditLogsService(repo);

    await service.record(baseEntry({ action: 'CUSTOMER_ANONYMIZED' }));

    const saved = (repo.save as ReturnType<typeof vi.fn>).mock.calls[0]![0] as AuditLogEntry;
    expect(saved.action).toBe('CUSTOMER_ANONYMIZED');
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("boshqa cheklangan maydonlar (masalan entity) ham xuddi shunday qisqartiriladi", async () => {
    const repo = fakeRepo();
    const service = new AuditLogsService(repo);
    const longEntity = 'x'.repeat(60); // limit: 50

    await service.record(baseEntry({ entity: longEntity }));

    const saved = (repo.save as ReturnType<typeof vi.fn>).mock.calls[0]![0] as AuditLogEntry;
    expect(saved.entity.length).toBe(50);
    expect(warnSpy).toHaveBeenCalled();
  });

  it("saqlashda xato chiqsa (masalan DB vaqtincha mavjud emas) — jim yutilmaydi, aniq logger.error chiqadi, va funksiya throw qilmaydi", async () => {
    const repo = fakeRepo(async () => {
      throw new Error('DB vaqtincha mavjud emas');
    });
    const service = new AuditLogsService(repo);

    await expect(service.record(baseEntry({ action: 'DELETE', entity: 'orders' }))).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const message = String(errorSpy.mock.calls[0]![0]);
    expect(message).toContain('DELETE');
    expect(message).toContain('orders');
    expect(message).toContain('DB vaqtincha mavjud emas');
  });

  it('summary/old_value/new_value kabi cheksiz maydonlar qisqartirilmaydi', async () => {
    const repo = fakeRepo();
    const service = new AuditLogsService(repo);
    const longSummary = JSON.stringify({ note: 'x'.repeat(2000) });

    await service.record(baseEntry({ summary: longSummary }));

    const saved = (repo.save as ReturnType<typeof vi.fn>).mock.calls[0]![0] as AuditLogEntry;
    expect(saved.summary).toBe(longSummary);
  });
});
