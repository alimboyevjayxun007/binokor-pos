import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { DataSource, type EntityTarget, type ObjectLiteral } from 'typeorm';
import { Observable, catchError, defer, mergeMap } from 'rxjs';
import { AuditLogsService } from './audit-logs.service.js';
import { AUDIT_ENTITY_REGISTRY } from './audit-entity-registry.js';
import type { AuthUser } from '../../common/index.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Hech qachon audit `summary`/`old_value`/`new_value` ga tushmasligi SHART
 * bo'lgan maydonlar. Aniq nomlar bilan birga, kalit nomida shu so'zlardan
 * biri uchrasa ham (katta-kichik harfga qaramasdan) — tozalanadi, masalan
 * `newPassword`, `oldPassword`, `confirm_password`, `client_secret`,
 * `refresh_token`. Shu orqali yangi maydon qo'shilsa ham ro'yxatni qo'lda
 * kengaytirish shart emas.
 */
const SENSITIVE_SUBSTRINGS = ['password', 'token', 'secret'];

const MAX_SUMMARY_LENGTH = 1000;

/** Diff hisoblashda e'tiborga olinmaydigan, har doim o'zgaradigan texnik ustunlar. */
const EXCLUDED_DIFF_KEYS = new Set(['updated_at', 'created_at']);

/** `/auth/<subpath>` uchun o'qilishi oson harakat nomi. */
const AUTH_ACTION_MAP: Record<string, { success: string; failed: string }> = {
  login: { success: 'LOGIN_SUCCESS', failed: 'LOGIN_FAILED' },
  register: { success: 'REGISTER', failed: 'REGISTER_FAILED' },
  refresh: { success: 'TOKEN_REFRESH', failed: 'TOKEN_REFRESH_FAILED' },
  logout: { success: 'LOGOUT', failed: 'LOGOUT_FAILED' },
  me: { success: 'UPDATE_PROFILE', failed: 'UPDATE_PROFILE_FAILED' },
  'change-password': { success: 'CHANGE_PASSWORD', failed: 'CHANGE_PASSWORD_FAILED' },
  // AUD-04 (ACCEPTANCE-2.md, A.6) — `POST /auth/select-store` (SA-06, 2+
  // do'konli foydalanuvchi). `LOGIN_SUCCESS` BILAN BIR XIL ko'rinish,
  // lekin ALOHIDA kod — "kim qachon QAYSI do'konni tanladi" savolini
  // oddiy logindan ajratadi.
  'select-store': { success: 'STORE_SELECTED', failed: 'STORE_SELECT_FAILED' },
};

interface RequestWithUser extends Request {
  user?: AuthUser;
}

interface ParsedPath {
  /** So'ralgan to'liq yo'l (`/api/v1/...`), so'rov satrisiz. */
  path: string;
  /**
   * Modul nomi — brief 6-bo'limidagi URL tuzilishiga ko'ra birinchi segment.
   * AUD-03 (ACCEPTANCE-2.md, A.7) ISTISNOSI: `/superadmin/*` ostida HAMMA
   * sub-resurs bir xil `superadmin` prefiksini baham ko'radi (`stores`/
   * `users`/`permissions`) — shuning uchun BU YERDA qo'shma kalit
   * (`superadmin/stores`, `superadmin/users`) ishlatiladi, `AUDIT_ENTITY_
   * REGISTRY`dagi BIR XIL nom bilan (`audit-entity-registry.ts`).
   */
  entity: string;
  /** Ikkinchi segment — raqamli bo'lsa (`/products/5`) entity_id, aks holda (`/auth/login`) sub-amal nomi. */
  secondSegment: string | null;
  /** To'liq segmentlar ro'yxati (prefiks olib tashlangan) — AUD-03'da chuqur ichma-ich yo'llarni (`/superadmin/users/:id/stores`) ajratish uchun. */
  segments: string[];
}

function parsePath(originalUrl: string): ParsedPath {
  const path = originalUrl.split('?')[0] ?? originalUrl;
  const withoutPrefix = path.replace(/^\/api\/v1\/?/, '');
  const segments = withoutPrefix.split('/').filter(Boolean);
  const rawEntity = segments[0] ?? 'root';
  const secondSegment = segments[1] ?? null;
  const entity = rawEntity === 'superadmin' && secondSegment ? `${rawEntity}/${secondSegment}` : rawEntity;
  return { path, entity, secondSegment, segments };
}

/** Raqamli ID (`/products/5`) bo'lsa — entity_id, aks holda null. */
function entityIdFromPath(secondSegment: string | null): string | null {
  return secondSegment && /^\d+$/.test(secondSegment) ? secondSegment : null;
}

/**
 * AUD-03 (ACCEPTANCE-2.md, A.7) — superadmin harakatlarining ALOHIDA audit
 * kodlari (PRM-04dagi `PERMISSION_GRANTED`/`PERMISSION_REVOKED` bilan BIRGA
 * "superadmin harakatlari" to'plamini tashkil qiladi). FAQAT ANIQ shu BESH
 * amal — boshqa superadmin so'rovlari (masalan oddiy xodim yaratish)
 * generic `CREATE`/`UPDATE`/`DELETE` bilan QOLADI, chunki qabul mezoni
 * BOSHQA kod talab qilmaydi.
 *
 * `body` — javob tanasi (controller qaytargan XOM obyekt, `write()`dagi
 * izohga qarang): `PATCH /superadmin/stores/:id` javobi yangilangan
 * `Store`ning O'ZI, shuning uchun `is_active` to'g'ridan-to'g'ri o'qiladi.
 */
function resolveSuperadminAction(entity: string, segments: string[], method: string, body: unknown): string | null {
  if (entity === 'superadmin/stores') {
    // segments: ['superadmin','stores'] (POST) yoki [...,':id'] (PATCH/GET).
    if (method === 'POST' && segments.length === 2) return 'STORE_CREATED';
    if (method === 'PATCH' && segments.length === 3 && isPlainRecord(body) && typeof body.is_active === 'boolean') {
      return body.is_active ? 'STORE_REACTIVATED' : 'STORE_DEACTIVATED';
    }
    // ADR-16 — `/superadmin/stores/:id/restrict|unrestrict` and `PATCH .../subscription`.
    if (method === 'POST' && segments.length === 4 && segments[3] === 'restrict') return 'STORE_RESTRICTED';
    if (method === 'POST' && segments.length === 4 && segments[3] === 'unrestrict') return 'STORE_UNRESTRICTED';
    if (method === 'PATCH' && segments.length === 4 && segments[3] === 'subscription') return 'SUBSCRIPTION_ASSIGNED';
    return null;
  }
  if (entity === 'superadmin/users' && segments[3] === 'stores') {
    // segments: ['superadmin','users',':id','stores'] (POST) yoki [...,':storeId'] (DELETE).
    if (method === 'POST') return 'USER_ASSIGNED_TO_STORE';
    if (method === 'DELETE') return 'USER_REMOVED_FROM_STORE';
  }
  return null;
}

/**
 * ADR-16 — routes whose request body must never reach the generic audit trail:
 * `POST /payme` (JSON-RPC, audited by `PaymeService` itself as PAYME_*) and the
 * card endpoints `/subscription/cards*` (card number, expiry, SMS code).
 */
function isAuditExcluded(segments: string[]): boolean {
  if (segments[0] === 'payme') return true;
  return segments[0] === 'subscription' && segments[1] === 'cards';
}

function resolveAction(
  entity: string,
  secondSegment: string | null,
  method: string,
  failed: boolean,
  segments: string[],
  body: unknown,
): string {
  if (entity === 'auth' && secondSegment && AUTH_ACTION_MAP[secondSegment]) {
    return failed ? AUTH_ACTION_MAP[secondSegment].failed : AUTH_ACTION_MAP[secondSegment].success;
  }
  if (!failed) {
    const superadminAction = resolveSuperadminAction(entity, segments, method, body);
    if (superadminAction) return superadminAction;
  }
  if (method === 'DELETE') return 'DELETE';
  if (method === 'POST') return 'CREATE';
  return 'UPDATE';
}

/** Javob tanasidan (yoki `/auth/*` uchun `{user: {...}}` shaklidan) obyekt ID sini oladi. */
function extractIdFromBody(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  if (typeof record.id === 'number' || typeof record.id === 'string') return String(record.id);
  const user = record.user as Record<string, unknown> | undefined;
  if (user && (typeof user.id === 'number' || typeof user.id === 'string')) return String(user.id);
  return null;
}

/** Login/register muvaffaqiyatida javob tanasidagi foydalanuvchini aniqlaydi. */
function resolveActorFromBody(body: unknown): { id: number; role: string } | null {
  if (!body || typeof body !== 'object') return null;
  const user = (body as Record<string, unknown>).user as Record<string, unknown> | undefined;
  if (user && typeof user.id === 'number' && typeof user.role === 'string') {
    return { id: user.id, role: user.role };
  }
  return null;
}

/** Kalit nomi maxfiy hisoblanadimi — katta-kichik harfga qaramasdan qisman mos kelish. */
function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  return SENSITIVE_SUBSTRINGS.some((needle) => lower.includes(needle));
}

/** Parol/token kabi maxfiy maydonlarni olib tashlab, qisqa JSON xulosa yasaydi. */
function buildSummary(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (isSensitiveKey(key)) continue;
    clean[key] = value;
  }
  if (Object.keys(clean).length === 0) return null;
  const json = JSON.stringify(clean);
  return json.length > MAX_SUMMARY_LENGTH ? `${json.slice(0, MAX_SUMMARY_LENGTH)}…` : json;
}

/** Obyekt ichidagi barcha maxfiy maydonlarni (ichkarigacha) olib tashlaydi. */
function deepStripSensitive(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => deepStripSensitive(item, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      if (isSensitiveKey(key)) continue;
      out[key] = deepStripSensitive(v, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * Har qanday qiymatni (entity instansiyasi, DTO, oddiy obyekt) JSON orqali
 * "tekis" obyektga aylantiradi (funksiyalar, `undefined`, class metodlari
 * yo'qoladi — faqat ma'lumot qoladi) va maxfiy maydonlarni tozalaydi.
 * Bo'sh obyekt yoki obyekt bo'lmagan qiymat uchun `null` qaytaradi.
 */
function toPlainSanitized(value: unknown): Record<string, unknown> | null {
  if (value === null || value === undefined) return null;
  let plain: unknown;
  try {
    plain = JSON.parse(JSON.stringify(value));
  } catch {
    return null;
  }
  if (typeof plain !== 'object' || plain === null || Array.isArray(plain)) return null;
  const sanitized = deepStripSensitive(plain) as Record<string, unknown>;
  return Object.keys(sanitized).length > 0 ? sanitized : null;
}

/** Oddiy obyekt (massiv/`null` emas) — javob tanasi "yozuv" shaklida bo'lishini tekshiradi. */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `{success: true, message: "..."}` kabi "faqat tasdiq" javoblarini aniqlaydi — bular yozuv emas. */
function isAckOnly(value: Record<string, unknown>): boolean {
  const keys = Object.keys(value);
  return keys.length > 0 && keys.length <= 2 && ('success' in value || 'message' in value) && !('id' in value);
}

/** Ikki qiymatni (raqam/satr/sana aralashmasi bo'lsa ham) solishtiradi. */
function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || a === undefined || b === null || b === undefined) return false;
  if (typeof a !== typeof b) {
    const an = Number(a);
    const bn = Number(b);
    if (!Number.isNaN(an) && !Number.isNaN(bn)) return an === bn;
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  if (typeof a === 'object' && typeof b === 'object') {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Ikki "tekis" obyektni solishtirib, FAQAT o'zgargan maydonlarni qaytaradi.
 * Hech narsa o'zgarmagan bo'lsa — ikkisi ham `null` (jurnalni yengil saqlash
 * uchun, ACCEPTANCE.md SYS-02).
 */
function diffRecords(
  oldObj: Record<string, unknown> | null,
  newObj: Record<string, unknown> | null,
): { old: Record<string, unknown> | null; new: Record<string, unknown> | null } {
  if (!oldObj || !newObj) return { old: null, new: null };
  const oldDiff: Record<string, unknown> = {};
  const newDiff: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);
  for (const key of keys) {
    if (EXCLUDED_DIFF_KEYS.has(key)) continue;
    if (!valuesEqual(oldObj[key], newObj[key])) {
      oldDiff[key] = oldObj[key] ?? null;
      newDiff[key] = newObj[key] ?? null;
    }
  }
  if (Object.keys(oldDiff).length === 0) return { old: null, new: null };
  return { old: oldDiff, new: newDiff };
}

/**
 * AUD-04 (ACCEPTANCE-2.md, A.6) — `STORE_SELECTED` uchun `store_id`ni
 * so'rov tanasidan (`req.body.store_id`) o'qiydi, `req.user?.storeId` EMAS
 * (bu yo'l `@Public()` — Guard zanjiri ishlamagani uchun `req.user` yo'q).
 *
 * MT-02 xavfi BU YERDA QO'LLANMAYDI: u "mijoz aytgan storeId'ga ishonib
 * MA'LUMOTNI shu do'konga cheklash" haqida — bu yerda esa `AuthService.
 * selectStore()` ALLAQACHON (servis darajasida, `user_stores`dan) tasdiqlab
 * BO'LGANDAN KEYIN (aks holda 403 bilan bu yergacha YETIB KELMAYDI) FAQAT
 * TARIXIY yozuv uchun o'qiladi — ma'lumotga kirish/cheklash emas.
 */
function resolveAuditStoreId(action: string, req: RequestWithUser): number | null {
  if (action === 'STORE_SELECTED') {
    const raw = (req.body as Record<string, unknown> | undefined)?.store_id;
    const parsed = Number(raw);
    return Number.isInteger(parsed) ? parsed : null;
  }
  return req.user?.storeId ?? null;
}

function statusFromError(err: unknown): number {
  if (err && typeof err === 'object' && 'getStatus' in err) {
    const candidate = (err as { getStatus: unknown }).getStatus;
    if (typeof candidate === 'function') {
      const status = candidate.call(err);
      if (typeof status === 'number') return status;
    }
  }
  return 500;
}

/**
 * SYS-02 — audit interceptor.
 *
 * `ResponseInterceptor` dan KEYIN ro'yxatdan o'tgan (`app.module.ts`),
 * shuning uchun bu yerdagi `body` hali o'ralmagan (ya'ni controller/servis
 * qaytargan XOM obyekt) — `id`/`user` maydonlariga to'g'ridan-to'g'ri
 * murojaat qilish mumkin.
 *
 * `old_value`/`new_value` — UMUMIY (generic) yondashuv: `AUDIT_ENTITY_REGISTRY`
 * orqali marshrut prefiksidan (`products`, `orders`, ...) TypeORM entity
 * sinfini topib, yozuvni TO'G'RIDAN-TO'G'RI bazadan o'qiydi — amaldan OLDIN
 * (`old_value`) va amaldan KEYIN (`new_value`), bir xil ustunlar to'plami
 * bo'lishi uchun. Bu har bir modul servisining javob shaklini (ba'zan
 * `category`/`unit` kabi ichma-ich obyektlarga aylantirilgan,
 * `purchase_price` kabi rolga qarab olib tashlangan) bilishni talab
 * qilmaydi va solishtirishni ishonchli qiladi. Registrda yo'q yo'l
 * (masalan `/auth/me`) uchun — javob tanasi (yoki so'rov tanasi) tozalanib
 * `new_value` sifatida to'liq saqlanadi, diff olinmaydi.
 *
 * Mutatsion so'rovlar uchun audit yozuvi javob QAYTARILISHIDAN OLDIN
 * kutiladi (`await`, ACCEPTANCE.md SYS-02) — server shu lahzada qulasa ham
 * yozuv yo'qolmasligi uchun. Audit yozishdagi xato asosiy amalni
 * BUZMAYDI (`AuditLogsService.record` o'z ichida try/catch).
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private readonly auditLogs: AuditLogsService,
    private readonly dataSource: DataSource,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const method = req.method.toUpperCase();

    if (!MUTATING_METHODS.has(method)) {
      return next.handle();
    }

    const res = context.switchToHttp().getResponse<Response>();
    const { path, entity, secondSegment, segments } = parsePath(req.originalUrl ?? req.url);
    if (isAuditExcluded(segments)) return next.handle();
    const entityClass = AUDIT_ENTITY_REGISTRY[entity];
    const pathEntityId = entityIdFromPath(secondSegment);

    // `old_value` HAR DOIM handler ishga tushishidan OLDIN o'qiladi —
    // aks holda UPDATE/DELETE "eski" qiymatni emas, allaqachon o'zgargan
    // qiymatni ko'rardi.
    return defer(() => this.loadOldValue(method, entityClass, pathEntityId)).pipe(
      mergeMap((oldValue) =>
        next.handle().pipe(
          mergeMap((body: unknown) =>
            defer(() =>
              this.write({
                req, res, method, path, entity, secondSegment, segments, entityClass, pathEntityId,
                oldValue, body, failed: false,
              }).then(() => body),
            ),
          ),
          catchError((err: unknown) =>
            defer(() =>
              this.write({
                req, res, method, path, entity, secondSegment, segments, entityClass, pathEntityId,
                oldValue, body: undefined, failed: true, err,
              }).then(() => {
                throw err;
              }),
            ),
          ),
        ),
      ),
    );
  }

  /** `CREATE` uchun hamisha `null` — yangi yozuvning "eskisi" bo'lmaydi. */
  private async loadOldValue(
    method: string,
    entityClass: EntityTarget<ObjectLiteral> | undefined,
    pathEntityId: string | null,
  ): Promise<Record<string, unknown> | null> {
    if (method === 'POST') return null;
    return this.fetchEntitySnapshot(entityClass, pathEntityId);
  }

  /** Registrdagi entity sinfi orqali bazadan bitta yozuvni o'qiydi va tozalaydi. */
  private async fetchEntitySnapshot(
    entityClass: EntityTarget<ObjectLiteral> | undefined,
    id: string | null,
  ): Promise<Record<string, unknown> | null> {
    if (!entityClass || !id || !/^\d+$/.test(id)) return null;
    try {
      const repo = this.dataSource.getRepository(entityClass);
      const row = await repo.findOne({ where: { id: Number(id) } } as never);
      return toPlainSanitized(row);
    } catch (err) {
      this.logger.error(
        `Audit uchun entity holatini o'qib bo'lmadi: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  /** Registrda topilmagan/entity_id yo'q yo'llar uchun — javob yoki so'rov tanasidan tozalangan to'liq qiymat. */
  private fallbackNewValue(body: unknown, reqBody: unknown): Record<string, unknown> | null {
    if (isPlainRecord(body) && !isAckOnly(body)) return toPlainSanitized(body);
    return toPlainSanitized(reqBody);
  }

  private async write(opts: {
    req: RequestWithUser;
    res: Response;
    method: string;
    path: string;
    entity: string;
    secondSegment: string | null;
    segments: string[];
    entityClass: EntityTarget<ObjectLiteral> | undefined;
    pathEntityId: string | null;
    oldValue: Record<string, unknown> | null;
    body: unknown;
    failed: boolean;
    err?: unknown;
  }): Promise<void> {
    const {
      req, res, method, path, entity, secondSegment, segments, entityClass, pathEntityId, oldValue, body, failed, err,
    } = opts;

    const statusCode = failed ? statusFromError(err) : res.statusCode;
    const action = resolveAction(entity, secondSegment, method, failed, segments, body);

    const actor = req.user ?? (failed ? null : resolveActorFromBody(body));
    const entityId = pathEntityId ?? extractIdFromBody(body);

    let old_value: Record<string, unknown> | null = null;
    let new_value: Record<string, unknown> | null = null;

    if (failed) {
      // So'rov muvaffaqiyatsiz bo'ldi — "nimaga o'zgartirilmoqchi edi" kontekst
      // uchun eski holat saqlanadi, lekin yangi holat yo'q (hech narsa yozilmadi).
      old_value = oldValue;
      new_value = null;
    } else if (method === 'DELETE') {
      old_value = oldValue;
      new_value = null;
    } else if (method === 'POST') {
      // Faqat marshrutning ENG YUQORI darajasidagi `CREATE`lari uchun
      // (masalan `/orders`), sub-resurs amallari (`/orders/:id/payments`)
      // uchun emas — aks holda noto'g'ri entity ID bilan xato yozuv o'qilib
      // qolishi mumkin.
      if (!secondSegment && entityClass) {
        const createdId = extractIdFromBody(body);
        const dbSnapshot = await this.fetchEntitySnapshot(entityClass, createdId);
        new_value = dbSnapshot ?? this.fallbackNewValue(body, req.body);
      } else {
        new_value = this.fallbackNewValue(body, req.body);
      }
      old_value = null;
    } else if (entityClass && pathEntityId) {
      // PATCH/PUT — bitta registrlangan resurs ustida: ikkala tomon ham
      // bazadan (bir xil shaklda) o'qilgani uchun diff ishonchli.
      const freshValue = await this.fetchEntitySnapshot(entityClass, pathEntityId);
      const diff = diffRecords(oldValue, freshValue);
      old_value = diff.old;
      new_value = diff.new;
    } else {
      // Registrda yo'q yo'l (masalan `/auth/me`, `/auth/change-password`) —
      // diff olish uchun "eski" taraf yo'q, shuning uchun faqat tozalangan
      // yangi qiymat (bo'sh bo'lsa — `null`, masalan parol almashtirishda).
      old_value = null;
      new_value = this.fallbackNewValue(body, req.body);
    }

    await this.auditLogs.record({
      user_id: actor?.id ?? null,
      user_role: actor?.role ?? null,
      // AUD-01/A.7 — `req.user` (agar bor bo'lsa, JWT'dan DB orqali
      // hisoblangan) storeId'si yoziladi; autentifikatsiyasiz hodisalar
      // (login/register) uchun `null` (platforma darajasidagi yozuv).
      // AUD-04 — `STORE_SELECTED` ISTISNO: `/auth/select-store` `@Public()`
      // (req.user YO'Q), TANLANGAN do'kon esa `resolveAuditStoreId()`da
      // so'rov tanasidan o'qiladi (pastdagi izoh).
      store_id: resolveAuditStoreId(action, req),
      action,
      entity,
      entity_id: entityId,
      method,
      path: path.slice(0, 255),
      status_code: statusCode,
      ip_address: req.ip ? req.ip.slice(0, 64) : null,
      user_agent: req.headers['user-agent']?.toString().slice(0, 500) ?? null,
      summary: buildSummary(req.body),
      old_value,
      new_value,
    });
  }
}
