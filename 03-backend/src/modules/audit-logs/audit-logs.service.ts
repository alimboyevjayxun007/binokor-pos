import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../../database/entities/index.js';
import { UserRole } from '../../database/entities/enums.js';
import { getTenantContext } from '../../common/tenancy/tenant-context.js';
import { addStableOrder, paginated, type AuthUser } from '../../common/index.js';
import type { QueryAuditLogDto } from './dto/query-audit-log.dto.js';

/** Yangi audit yozuvi yaratish uchun kerakli maydonlar. */
export interface AuditLogEntry {
  user_id: number | null;
  user_role: string | null;
  /**
   * AUD-01/A.7 (ACCEPTANCE-2.md) — do'kon darajasidagi amal uchun
   * to'ldiriladi (odatda `currentUser.storeId`), platforma darajasidagi
   * amal (Bosqich-1'da hali mavjud EMAS — SUPERADMIN keyingi bosqichda)
   * uchun `null`/berilmagan qoladi.
   */
  store_id?: number | null;
  action: string;
  entity: string;
  entity_id: string | null;
  method: string;
  path: string;
  status_code: number;
  ip_address: string | null;
  user_agent: string | null;
  summary: string | null;
  /** Faqat o'zgargan maydonlar, maxfiy maydonlarsiz. `CREATE` uchun `null`. */
  old_value?: Record<string, unknown> | null;
  /** Faqat o'zgargan maydonlar, maxfiy maydonlarsiz. `DELETE` uchun `null`. */
  new_value?: Record<string, unknown> | null;
}

/**
 * D3 — `audit_log.entity.ts`dagi `varchar(N)` ustunlarning HAQIQIY
 * uzunlik chegaralari (nachalnik topilmasi: `PRODUCT_PURCHASE_PRICE_RECALCULATED`
 * — 35 belgi — `action varchar(30)`dan oshib, yozuv Postgres xatosi bilan
 * BUTUNLAY yo'qolgan edi, chunki `record()` HAR QANDAY xatoni yutib,
 * faqat umumiy log yozardi — kim/qachon/nima o'zgartirgani bilinmay qoldi).
 *
 * `enforceFieldLengths()` yozishdan OLDIN shu chegaralarni tekshiradi va
 * oshib ketgan maydonni XAVFSIZ qisqartiradi (SAQLASH baribir davom etadi),
 * LEKIN jim qolmaydi — aniq `logger.warn` chiqadi, shunda kim bu holatni
 * ko'rib tuzatishi (action nomini qisqartirish) kerakligi aniq bo'ladi.
 *
 * `summary`/`old_value`/`new_value` bu ro'yxatda YO'Q — ular mos ravishda
 * `text`/`jsonb` (cheksiz), qisqartirish shart emas.
 */
const FIELD_MAX_LENGTHS: Record<string, number> = {
  user_role: 20,
  action: 30,
  entity: 50,
  entity_id: 50,
  method: 10,
  path: 255,
  ip_address: 64,
  user_agent: 500,
};

/**
 * SYS-02 — audit jurnali xizmati.
 *
 * `record()` — `AuditInterceptor` tomonidan har bir o'zgartiruvchi so'rov va
 * login urinishidan keyin, shuningdek ayrim servislar tomonidan (masalan
 * `CUSTOMER_ANONYMIZED`, `DELIVERY_ASSIGNED`) to'g'ridan-to'g'ri
 * chaqiriladi. Yozish muvaffaqiyatsiz bo'lsa (masalan baza vaqtincha mavjud
 * emas), xato YUTILADI — audit jurnali asosiy ishni TO'XTATMASLIGI kerak —
 * LEKIN hech qachon JIM qolmaydi: `logger.error` orqali aniq chiqadi
 * (qaysi `action`/`entity` uchun yozib bo'lmagani bilan), shunda muammo
 * ko'rinmas joyda yo'qolib qolmaydi.
 */
@Injectable()
export class AuditLogsService {
  private readonly logger = new Logger(AuditLogsService.name);

  constructor(@InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>) {}

  /**
   * Har bir cheklangan uzunlikdagi maydonni tekshiradi; chegaradan
   * oshganini joyida (mutatsiya bilan) qisqartiradi va ANIQ ogohlantirish
   * chiqaradi — yozuv shundan keyin baribir SAQLANADI (qisqartirilgan
   * holda), jim yo'qolmaydi.
   */
  private enforceFieldLengths(entry: AuditLogEntry): void {
    for (const [field, max] of Object.entries(FIELD_MAX_LENGTHS)) {
      const value = (entry as unknown as Record<string, unknown>)[field];
      if (typeof value === 'string' && value.length > max) {
        this.logger.warn(
          `Audit maydoni "${field}" uzunligi (${value.length}) ustun chegarasidan (${max}) oshdi — ` +
            `qisqartirilib saqlanadi: "${value}" -> "${value.slice(0, max)}"`,
        );
        (entry as unknown as Record<string, unknown>)[field] = value.slice(0, max);
      }
    }
  }

  async record(entry: AuditLogEntry): Promise<void> {
    try {
      this.enforceFieldLengths(entry);
      // Review finding: rows written without an explicit store (price override, delivery,
      // fiscal ...) were invisible to the store ADMIN. Fall back to the request's tenant.
      const storeId = entry.store_id ?? getTenantContext()?.storeId ?? null;
      await this.repo.save(this.repo.create({ ...entry, store_id: storeId }));
    } catch (err) {
      // Xato HECH QACHON jim yutilmaydi — qaysi amal/obyekt uchun yozib
      // bo'lmagani konteksti bilan birga aniq chiqadi (nachalnik topilmasi:
      // bundan oldin faqat xato matni chiqardi, "qayerda" degan savolga
      // javob yo'q edi).
      this.logger.error(
        `Audit yozuvini saqlab bo'lmadi (action=${entry.action}, entity=${entry.entity}, ` +
          `entity_id=${entry.entity_id ?? '—'}): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * AUD-01 (ACCEPTANCE-2.md) — ENG XAVFLI mavjud endpoint: `store_id` filtri
   * yo'q bo'lsa, HAR BIR do'kon ADMINi BARCHA boshqa do'konlarning
   * narx/mijoz/foydalanuvchi o'zgarishlarini ko'radi. `currentUser.storeId`
   * FAQAT tokendan (MT-02) — mijoz so'rovida `store_id`/`storeId` MAYDONI
   * ADMIN uchun UMUMAN O'QILMAYDI (`QueryAuditLogDto.storeId` — faqat
   * SUPERADMIN uchun ma'noli, pastga qarang).
   *
   * AUD-02 (A.7) — SUPERADMIN uchun bu MAJBURIY filtr QO'LLANMAYDI: barcha
   * do'konlarning yozuvlari BITTA ro'yxatda qaytadi, ixtiyoriy `?storeId=`
   * bilan BITTA do'konga toraytirish mumkin — bu QULAYLIK, "ruxsat
   * tasdiqlash" EMAS (SUPERADMIN allaqachon cheklovsiz). Javobga
   * `store`/`store_id`/`store_name` ko'rinishi uchun `Store` JOIN qilinadi
   * (ADMIN uchun ham zarari yo'q — natija doim bitta do'kon bo'lgani uchun
   * ortiqcha, lekin soddalik uchun ikkisiga HAM bir xil so'rov).
   */
  async findAll(dto: QueryAuditLogDto, currentUser: AuthUser) {
    const qb = this.repo.createQueryBuilder('a').leftJoin('a.user', 'user')
      .addSelect(['user.id', 'user.full_name', 'user.email'])
      .leftJoin('a.store', 'store')
      .addSelect(['store.id', 'store.name']);

    if (currentUser.role === UserRole.SUPERADMIN) {
      if (dto.storeId !== undefined) qb.andWhere('a.store_id = :filterStoreId', { filterStoreId: dto.storeId });
    } else {
      qb.andWhere('a.store_id = :storeId', { storeId: currentUser.storeId });
    }

    if (dto.user_id !== undefined) qb.andWhere('a.user_id = :userId', { userId: dto.user_id });
    if (dto.action) qb.andWhere('a.action = :action', { action: dto.action });
    if (dto.entity) qb.andWhere('a.entity = :entity', { entity: dto.entity });
    if (dto.entity_id) qb.andWhere('a.entity_id = :entityId', { entityId: dto.entity_id });
    if (dto.from) qb.andWhere('a.created_at >= :from', { from: dto.from });
    if (dto.to) qb.andWhere('a.created_at <= :to', { to: dto.to });

    const sortColumn = dto.sortBy === 'id' ? 'a.id' : 'a.created_at';
    const sortOrder = dto.sortOrder ?? 'DESC';
    qb.orderBy(sortColumn, sortOrder)
      .skip(dto.skip)
      .take(dto.limit ?? 20);
    addStableOrder(qb, 'a.id', sortOrder);

    const [rows, total] = await qb.getManyAndCount();
    return paginated(rows, total, dto);
  }
}
