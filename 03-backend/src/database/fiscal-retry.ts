/**
 * E1 (ACCEPTANCE.md POS-05, E-bo'lim — "fon-job qayta urinishi (≥3 marta)")
 * — fiskal operatorga qayta urinish FON-JOB skripti.
 *
 * `audit-prune.ts` bilan AYNAN BIR XIL naqsh — `seed.ts`/`audit-prune.ts`
 * kabi MUSTAQIL ishga tushadi (NestJS ilovasini ko'tarmasdan to'g'ridan-to'g'ri
 * `DataSource`), YANGI navbat/cron kutubxonasi QO'SHILMAGAN; muntazam
 * yuritish uchun TASHQI rejalashtiruvchi (Linux cron/systemd timer) kerak:
 *
 *   # /etc/cron.d/binokor-fiscal-retry (har 10 daqiqada — 0,10,20,30,40,50)
 *   0,10,20,30,40,50 * * * * cd /path/to/03-backend && node --env-file=.env dist/database/fiscal-retry.js >> /var/log/binokor-fiscal-retry.log 2>&1
 *
 * Ishga tushirish (qo'lda):
 *   npm run build
 *   npm run fiscal:retry
 *
 * Nima qiladi:
 *   1. `fiscal_status IN (SOZLANMAGAN, KUTILMOQDA)` bo'lgan barcha
 *      sotuvlarni topadi (`XATOLIK`/`URINISH_TUGADI` — qo'lda ko'rib
 *      chiqish kerak, fon-job ularga tegmaydi).
 *   2. Har biri uchun joriy adapterni (kalit yo'q bo'lsa `NullFiscalAdapter`
 *      — BRIEF.md 6-qoida, hech qachon soxta muvaffaqiyat) chaqiradi,
 *      `fiscal_retry_count`ni oshiradi, `fiscal_last_retry_at`ni yozadi.
 *   3. Natijani `fiscal_receipts`ga YANGI qator sifatida yozadi (tarix
 *      saqlanishi uchun, `FiscalService.persistOutcome` bilan BIR XIL
 *      shakl) va audit jurnaliga (`FISCAL_BG_RETRY`) yozadi.
 *   4. Agar hamon `MUVAFFAQIYATLI` bo'lmasa VA `fiscal_retry_count`
 *      `FISCAL_MAX_BACKGROUND_RETRIES`dan oshsa — `fiscal_status`ni
 *      ALOHIDA `URINISH_TUGADI` holatiga o'tkazadi (`XATOLIK` bilan
 *      ARALASHTIRILMAYDI — bu "operator aniq rad etdi" emas, "qancha
 *      urinsak ham hal bo'lmadi, qo'lda tekshirish kerak" degani).
 *
 * Test/CI muhitida `.env`da `FISCAL_OPERATOR_API_KEY`/`BASE_URL` BO'SH —
 * shuning uchun bu skript ham DOIM `NullFiscalAdapter` orqali ishlaydi,
 * tashqi tarmoqqa HECH QACHON so'rov yubormaydi (BRIEF.md 6-qoida).
 */
import 'reflect-metadata';
import { fileURLToPath } from 'node:url';
import { DataSource, In } from 'typeorm';
import { ALL_ENTITIES, AuditLog, FiscalReceipt, FiscalStatus, Order, Store } from './entities/index.js';
import { withSuperadminContext } from './with-superadmin-context.js';
import { NullFiscalAdapter } from '../modules/fiscal/null-fiscal.adapter.js';
import { FiscalTransientError, RealFiscalAdapter } from '../modules/fiscal/real-fiscal.adapter.js';
import type { FiscalAdapter, FiscalizeOrderInput, FiscalizeResult } from '../modules/fiscal/fiscal-adapter.interface.js';

function buildInput(order: Order): FiscalizeOrderInput {
  return {
    orderId: order.id,
    orderNumber: order.order_number,
    totalAmount: order.total_amount,
    vatTotal: order.vat_total,
    items: (order.items ?? []).map((item) => ({
      name: item.product?.name ?? "Noma'lum mahsulot",
      quantity: item.quantity,
      unitPrice: item.unit_price,
      vatPercent: item.vat_percent,
    })),
  };
}

async function attemptOne(adapter: FiscalAdapter, order: Order): Promise<FiscalizeResult> {
  try {
    return await adapter.fiscalize(buildInput(order));
  } catch (err) {
    if (err instanceof FiscalTransientError) {
      return { status: FiscalStatus.KUTILMOQDA, errorMessage: err.message };
    }
    return {
      status: FiscalStatus.XATOLIK,
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Fon-job tomonidan qayta urinish uchun tanlanadigan fiskal holatlar. */
const RETRYABLE_STATUSES = [FiscalStatus.SOZLANMAGAN, FiscalStatus.KUTILMOQDA] as const;

/**
 * Bitta `DataSource` ustida ishlaydi (test ham shu funksiyani haqiqiy
 * `binokor_test` bazasiga ulanib chaqiradi — `audit-prune.ts`dagi
 * `pruneAuditLogs` bilan BIR XIL "eksport qilingan sof funksiya" naqshi).
 *
 * NACHALNIK TUZATISHI (ko'rik, POS-05 band 7a) — ILGARI barcha nomzod
 * sotuvlar OLDINDAN o'qilib, keyin HECH QANDAY QULFSIZ bitta-bitta
 * yangilanardi: agar bu skript IKKI NUSXADA bir vaqtda ishga tushsa
 * (masalan cron ustma-ust, yoki qo'lda ishga tushirish fon vazifasi
 * bilan to'qnashsa) — ikkisi ham BIR XIL sotuvni fiskal operatorga
 * YUBORIB, IKKI marta `fiscal_receipts` yozuvi va IKKI marta audit
 * yaratishi mumkin edi (soliq organiga DUBLIKAT chek yuborilishi —
 * moliyaviy/huquqiy xato). Endi har bir sotuv UCHUN ALOHIDA tranzaksiya
 * ochiladi, qator `SELECT ... FOR UPDATE SKIP LOCKED` bilan qulflanadi
 * VA holat qayta tekshiriladi: boshqa nusxa allaqachon shu qatorni band
 * qilgan bo'lsa (`SKIP LOCKED` tufayli `getOne()` `null` qaytaradi) YOKI
 * boshqa nusxa ORASADA holatni o'zgartirib ulgurgan bo'lsa (fiskal
 * holat endi `RETRYABLE_STATUSES`da emas) — bu nusxa shu sotuvni
 * O'TKAZIB YUBORADI, ikki marta ishlov bermaydi.
 */
export async function runFiscalRetry(
  dataSource: DataSource,
  opts: { apiKey: string; baseUrl: string; maxRetries: number; orderIds?: number[] },
): Promise<{ checked: number; succeeded: number; exhausted: number; storeCount: number }> {
  // MT-10 -- withSuperadminContext() orqali aniq: bu fon-job tizim
  // darajasida, bironta aniq do'konga tegishli emas (RLS uni cheklamasligi kerak).
  return withSuperadminContext(dataSource, async (manager) => {
    const storeCount = await manager.getRepository(Store).count();
    const adapter: FiscalAdapter = opts.apiKey.length > 0 && opts.baseUrl.length > 0
      ? new RealFiscalAdapter(opts.baseUrl, opts.apiKey)
      : new NullFiscalAdapter();


  // Faqat nomzod ID'lar — qulf HAR BIR sotuv uchun ALOHIDA tranzaksiyada
  // olinadi (pastga qarang), shuning uchun bu yerda qulfsiz, yengil so'rov.
  // `opts.orderIds` — ixtiyoriy: berilsa FAQAT shu ID'lar ko'rib chiqiladi
  // (masalan admin "bitta sotuvni qayta urin" amali yoki e2e test — ikkala
  // holatda ham butun bazadagi tasodifiy (ushbu chaqiruvga aloqasi yo'q)
  // boshqa nomzodlar bilan aralashmasligi kerak); bo'lmasa — standart
  // xatti-harakat: BUTUN bazadagi barcha nomzodlar (fon-job/cron).
  const candidateIds = (
    await dataSource.getRepository(Order).find({
      where: {
        fiscal_status: In(RETRYABLE_STATUSES),
        ...(opts.orderIds ? { id: In(opts.orderIds) } : {}),
      },
      select: { id: true },
    })
  ).map((o) => o.id);

  let checked = 0;
  let succeeded = 0;
  let exhausted = 0;

  for (const orderId of candidateIds) {
    const processed = await dataSource.transaction(async (manager) => {
      // `lockTables: ['o']` — qulf FAQAT `orders` qatoriga qo'yiladi.
      // Postgres `LEFT JOIN` orqali ulangan qatorga (`items`/`product`,
      // NULL bo'lishi mumkin bo'lgan tomon) `FOR UPDATE` qo'llashga
      // RUXSAT BERMAYDI ("FOR UPDATE cannot be applied to the nullable
      // side of an outer join") — aniq shu lockTables bilan oldini oladi.
      const order = await manager
        .getRepository(Order)
        .createQueryBuilder('o')
        .setLock('pessimistic_write', undefined, ['o'])
        .setOnLocked('skip_locked')
        .leftJoinAndSelect('o.items', 'items')
        .leftJoinAndSelect('items.product', 'product')
        .where('o.id = :orderId', { orderId })
        .andWhere('o.fiscal_status IN (:...statuses)', { statuses: RETRYABLE_STATUSES })
        .getOne();
      // `null` — qator band (boshqa nusxa ishlayapti) YOKI holat allaqachon
      // o'zgargan (masalan qo'lda retry ulgurib bo'lgan) — o'tkazib yuboriladi.
      if (!order) return false;

      const result = await attemptOne(adapter, order);
      const nextRetryCount = order.fiscal_retry_count + 1;
      const exceededLimit = result.status !== FiscalStatus.MUVAFFAQIYATLI && nextRetryCount >= opts.maxRetries;
      const nextStatus = exceededLimit ? FiscalStatus.URINISH_TUGADI : result.status;

      await manager.getRepository(FiscalReceipt).save(
        manager.getRepository(FiscalReceipt).create({
          store_id: order.store_id,
          order_id: order.id,
          status: result.status,
          fiscal_sign: result.fiscalSign ?? null,
          qr_url: result.qrUrl ?? null,
          receipt_number: result.receiptNumber ?? null,
          error_message: exceededLimit
            ? `${result.errorMessage ?? ''} (fon-job qayta urinish chegarasi (${opts.maxRetries}) oshib ketdi)`.trim()
            : result.errorMessage ?? null,
          attempt_count: nextRetryCount,
          total_amount: order.total_amount,
        }),
      );

      await manager.getRepository(Order).update(order.id, {
        fiscal_status: nextStatus,
        fiscal_retry_count: nextRetryCount,
        fiscal_last_retry_at: new Date(),
      });

      // SYS-02 — bu ichki (HTTP'siz) o'zgarish `AuditInterceptor` ko'rmaydi,
      // `FiscalService.recordAudit`/`ProductsService.applyIncomingSupply` bilan
      // BIR XIL naqsh — qo'lda yoziladi. `action` 30 belgidan qisqa.
      await manager.getRepository(AuditLog).save(
        manager.getRepository(AuditLog).create({
          user_id: null,
          user_role: null,
          action: 'FISCAL_BG_RETRY',
          entity: 'orders',
          entity_id: String(order.id),
          method: 'CRON',
          path: '/fiscal/retry',
          status_code: result.status === FiscalStatus.MUVAFFAQIYATLI ? 200 : 202,
          ip_address: null,
          user_agent: null,
          summary: `fiscal:retry fon-job: sotuv ${order.order_number} -> ${nextStatus} (${nextRetryCount}-urinish)`.slice(0, 1000),
          old_value: { fiscal_status: order.fiscal_status },
          new_value: { fiscal_status: nextStatus },
        }),
      );

      if (nextStatus === FiscalStatus.MUVAFFAQIYATLI) succeeded++;
      if (nextStatus === FiscalStatus.URINISH_TUGADI) exhausted++;
      return true;
    });

      if (processed) checked++;
    }

    return { checked, succeeded, exhausted, storeCount };
  });
}

async function main(): Promise<void> {
  const apiKey = process.env.FISCAL_OPERATOR_API_KEY ?? '';
  const baseUrl = process.env.FISCAL_OPERATOR_BASE_URL ?? '';
  const maxRetries = Number(process.env.FISCAL_MAX_BACKGROUND_RETRIES ?? 10);

  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 5432),
    // MT-06 — `DB_APP_USER` (cheklangan rol), `configuration.ts`/`seed.ts`
    // bilan BIR XIL naqsh; `withSuperadminContext()` orqali bypass qilinadi.
    username: process.env.DB_APP_USER ?? process.env.DB_USER ?? 'postgres',
    password: process.env.DB_APP_PASSWORD ?? process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'binokor_db',
    // `audit-prune.ts`dagi kabi — `Order` bog'langan BUTUN entity grafini
    // (TypeORM metadata uchun) talab qiladi. 2026-11-15 (yakuniy jonli
    // sinov, 2-band): qo'lda yozilgan qisman ro'yxat eskirgan edi — endi
    // `entities/index.ts`dagi YAGONA `ALL_ENTITIES`dan foydalaniladi.
    entities: ALL_ENTITIES,
    synchronize: false,
    logging: false,
  });

  console.log(
    `Ulanish: ${process.env.DB_HOST ?? '127.0.0.1'}:${process.env.DB_PORT ?? 5432}/` +
      `${process.env.DB_NAME ?? 'binokor_db'} — adapter: ${apiKey && baseUrl ? 'RealFiscalAdapter' : 'NullFiscalAdapter'}, ` +
      `chegara: ${maxRetries} urinish`,
  );
  await dataSource.initialize();

  try {
    const result = await runFiscalRetry(dataSource, { apiKey, baseUrl, maxRetries });
    console.log(
      `✓ fiscal:retry: ${result.storeCount} ta do'kon, jami ${result.checked} ta sotuv tekshirildi, ` +
        `${result.succeeded} ta MUVAFFAQIYATLI, ${result.exhausted} ta URINISH_TUGADI holatiga o'tdi.`,
    );
  } finally {
    await dataSource.destroy();
  }
}

// Faqat to'g'ridan-to'g'ri (`node dist/database/fiscal-retry.js`) ishga
// tushirilganda bajariladi — testda side-effect yo'q (`audit-prune.ts` bilan
// BIR XIL himoya).
const isMainModule = process.argv[1] !== undefined
  && fileURLToPath(import.meta.url) === process.argv[1];
if (isMainModule) {
  main().catch((err) => {
    console.error("\n✗ fiscal:retry skripti xatolik bilan to'xtadi:", err);
    process.exitCode = 1;
  });
}
