/**
 * SYS-02 — audit jurnali (`audit_logs`) ni saqlash muddatidan (O'RQ-547,
 * soha mutaxassisi auditi A++ 5-band) eski yozuvlardan tozalash skripti.
 *
 * Seed skripti (`src/database/seed.ts`) kabi MUSTAQIL ishga tushadi —
 * NestJS ilovasini ko'tarmasdan TypeORM `DataSource` to'g'ridan-to'g'ri
 * yaratiladi, ulanish parametrlari `.env` fayldan olinadi.
 *
 * YANGI kutubxona (cron paketi) QO'SHILMAGAN — bu skript faqat BIR MARTA
 * ishlaydi va chiqadi; muntazam (masalan kuniga bir marta) yuritish uchun
 * TASHQI rejalashtiruvchi (Linux cron yoki systemd timer) ishlatiladi:
 *
 *   # /etc/cron.d/binokor-audit-prune (har kuni soat 03:17 da)
 *   17 3 * * * cd /path/to/03-backend && node --env-file=.env dist/database/audit-prune.js >> /var/log/binokor-audit-prune.log 2>&1
 *
 * Ishga tushirish (qo'lda):
 *   npm run build
 *   npm run audit:prune
 */
import 'reflect-metadata';
import { fileURLToPath } from 'node:url';
import { DataSource } from 'typeorm';
import { ALL_ENTITIES, AuditLog, Store } from './entities/index.js';
import { withSuperadminContext } from './with-superadmin-context.js';

/**
 * `retentionDays`dan ESKI (`created_at < now() - retentionDays kun`)
 * `audit_logs` yozuvlarini o'chiradi. O'chirilgan qator sonini qaytaradi.
 *
 * Parametrlangan interval (`:days`) ishlatiladi — SQL ichiga to'g'ridan-
 * to'g'ri son qo'shib yozish (`interval '${days} days'`) o'rniga — xavfsizlik
 * va TypeORM konvensiyasiga mosligi uchun.
 */
export interface PruneAuditLogsResult {
  deleted: number;
  storeCount: number;
  totalChecked: number;
}

/**
 * MT-10 — `withSuperadminContext()` ORQALI ANIQ chaqiriladi: bu skript
 * TIZIM darajasida, bironta aniq do'konga tegishli EMAS (RLS uni
 * cheklamasligi kerak). Natija ENDI "N ta do'kon, jami M ta yozuv
 * tekshirildi" ko'rinishida — faqat bitta umumiy son o'rniga — chunki
 * RLS/kontekst unutilib, skript "0 ta o'chirildi" deb JIM noto'g'ri
 * ishlashi mumkin edi (NUQSONLAR-REGISTRI.md 6.2-band bilan bir xil xavf
 * sinfi, endi KO'RINADIGAN qilingan).
 */
export async function pruneAuditLogs(
  dataSource: DataSource,
  retentionDays: number,
): Promise<PruneAuditLogsResult> {
  return withSuperadminContext(dataSource, async (manager) => {
    const storeCount = await manager.getRepository(Store).count();
    const totalChecked = await manager.getRepository(AuditLog).count();

    const result = await manager
      .createQueryBuilder()
      .delete()
      .from(AuditLog)
      .where("created_at < now() - (interval '1 day' * :days)", { days: retentionDays })
      .execute();

    return { deleted: result.affected ?? 0, storeCount, totalChecked };
  });
}

async function main(): Promise<void> {
  const retentionDays = Number(process.env.AUDIT_RETENTION_DAYS ?? 1095);
  if (!Number.isFinite(retentionDays) || retentionDays < 30) {
    console.error(
      `✗ AUDIT_RETENTION_DAYS (${process.env.AUDIT_RETENTION_DAYS ?? '(yo\'q)'}) noto'g'ri — ` +
        "kamida 30 kun bo'lishi SHART. .env faylni tekshiring.",
    );
    process.exitCode = 1;
    return;
  }

  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 5432),
    // MT-06 — `DB_APP_USER` (cheklangan rol), `configuration.ts`/`seed.ts`
    // bilan BIR XIL naqsh; `withSuperadminContext()` orqali bypass qilinadi.
    username: process.env.DB_APP_USER ?? process.env.DB_USER ?? 'postgres',
    password: process.env.DB_APP_PASSWORD ?? process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'binokor_db',
    // Faqat `AuditLog`+`User` YETARLI EMAS — bog'langan BUTUN entity grafi
    // (`Order`->`Customer`/`Warehouse`/`OrderItem`/`Payment`->`Product`/
    // `Category`/`Unit`/`Supplier`/`Stock`/`StockMovement` va h.k.) TypeORM
    // metadata sifatida talab qilinadi. 2026-11-15 (yakuniy jonli sinov,
    // 2-band): bu yerda qo'lda yozilgan qisman ro'yxat `Supply`/
    // `SupplierPayment`/`WarehouseTransfer` kabi `Supplier`ga bog'langan
    // entity'larni o'z ichiga olmagani uchun skript ishga tushgan zahoti
    // `Entity metadata for Supplier#supplies was not found` bilan qulardi.
    // Endi `entities/index.ts`dagi YAGONA `ALL_ENTITIES` — drift qaytmaydi.
    entities: ALL_ENTITIES,
    synchronize: false,
    logging: false,
  });

  console.log(
    `Ulanish: ${process.env.DB_HOST ?? '127.0.0.1'}:${process.env.DB_PORT ?? 5432}/` +
      `${process.env.DB_NAME ?? 'binokor_db'} — saqlash muddati: ${retentionDays} kun`,
  );
  await dataSource.initialize();

  try {
    const { deleted, storeCount, totalChecked } = await pruneAuditLogs(dataSource, retentionDays);
    console.log(
      `✓ ${storeCount} ta do'kon, jami ${totalChecked} ta audit_logs yozuvi tekshirildi — ` +
        `${deleted} tasi o'chirildi (${retentionDays} kundan eski, O'RQ-547 — saqlash muddati siyosati).`,
    );
  } finally {
    await dataSource.destroy();
  }
}

// Faqat to'g'ridan-to'g'ri (`node dist/database/audit-prune.js`) ishga
// tushirilganda bajariladi — `import`/unit/e2e test paytida side-effect yo'q.
const isMainModule = process.argv[1] !== undefined
  && fileURLToPath(import.meta.url) === process.argv[1];
if (isMainModule) {
  main().catch((err) => {
    console.error("\n✗ audit:prune skripti xatolik bilan to'xtadi:", err);
    process.exitCode = 1;
  });
}
