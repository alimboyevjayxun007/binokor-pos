import type { DataSource, EntityManager } from 'typeorm';
import { ensurePgRlsPatchApplied } from '../common/tenancy/pg-rls.patch.js';
import { runWithTenantContext } from '../common/tenancy/tenant-context.js';

/**
 * MT-10 (ACCEPTANCE-2.md) — standalone skriptlar (`seed.ts`, `audit-prune.ts`,
 * `fiscal-retry.ts`) TIZIM darajasidagi fon-joblar — bironta aniq do'konga
 * tegishli EMAS, shuning uchun RLS ularni CHEKLAMASLIGI kerak (A.2/MT-06).
 *
 * Bu skriptlar NestJS ilovasidan MUSTAQIL, o'z `DataSource`'larini
 * to'g'ridan-to'g'ri (`.env`dagi `DB_USER`/`DB_PASSWORD` bilan) ochadi.
 * Joriy dev/test muhitida bu rol `postgres` (SUPERUSER) — PostgreSQL
 * superuserni RLS siyosatlaridan SO'ZSIZ chetlab o'tadi (FORCE ROW LEVEL
 * SECURITY bunga ta'sir qilmaydi — bu PostgreSQLning o'zi semantikasi),
 * shuning uchun bu funksiya dev/test'da HECH NARSAGA "amaliy" ta'sir
 * qilmaydi — lekin production'da `.env`dagi `DB_USER` cheklangan,
 * `BYPASSRLS` huquqisiz rolga (`binokor_app`, `27-rls-enforcement-role.sql`)
 * o'zgartirilgach, bu funksiya CHINDAN kerak bo'ladi.
 *
 * ILGARI (MT-06 dastlabki ko'rigi) bu funksiya shunchaki `fn(dataSource.manager)`
 * chaqiradigan BO'SH joy edi — "kelajakda qo'shiladi" deb qoldirilgan edi.
 * Nachalnik ko'rigi: `TenancyInterceptor`/`pg-rls.patch.ts` qo'shilgandan
 * keyin bu funksiya endi CHINDAN ham `app.bypass_rls = 'on'` sessiya
 * o'zgaruvchisini o'rnatadi (RLS siyosatidagi ANIQ OR-shart,
 * `27-rls-enforcement-role.sql`) — shu bilan "ANIQ chaqiriladigan util"
 * talabi (A.3) endi AMALDA ham bajariladi, nafaqat hujjatda.
 */
export async function withSuperadminContext<T>(
  dataSource: DataSource,
  fn: (manager: EntityManager) => Promise<T>,
): Promise<T> {
  ensurePgRlsPatchApplied();
  return runWithTenantContext({ storeId: null, bypass: true }, () => fn(dataSource.manager));
}
