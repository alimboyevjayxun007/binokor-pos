import { AsyncResource } from 'node:async_hooks';
import { Pool, type PoolClient } from 'pg';
import { getTenantContext, type TenantContext } from './tenant-context.js';

/**
 * MT-06 (ACCEPTANCE-2.md) — RLS'ni AMALDA ishlatish mexanizmi.
 *
 * Nega "interceptor + oddiy `dataSource.query('SET LOCAL ...')`" YETARLI
 * EMAS: `SET LOCAL` faqat EXPLICIT tranzaksiya (`BEGIN...COMMIT`) ichida
 * ma'noga ega — TypeORM'ning oddiy (tranzaksiyasiz) `repository.find()`
 * chaqiruvi pool'dan ulanishni OLADI, BITTA so'rovni bajaradi va ulanishni
 * DARHOL qaytaradi (o'zining IMPLICIT, bir martalik tranzaksiyasi bilan) —
 * shuning uchun oldingi "SET LOCAL" keyingi chaqiruvga HECH QACHON
 * yetib bormaydi (har bir chaqiruv — YANGI checkout).
 *
 * Yechim — `node-postgres`ning HAR BIR pool-checkout'ini (`Pool.connect()`)
 * ushlab, checkout bo'lgan ZAHOTI (foydalanuvchi so'rovidan OLDIN) SESSIYA
 * darajasidagi (LOCAL EMAS) `SET`ni shu ulanishga yuboradi. Bu — HAR bir
 * `pool.connect()` chaqiruvi (ad-hoc so'rov HAM, `dataSource.transaction()`
 * ochgan uzoq ulanish HAM — ikkisi ham aynan shu metod orqali ulanish
 * oladi) uchun to'g'ri ishlaydi, chunki ulanish qaytarib berilgandan keyin
 * (`release()`) KEYINGI checkout baribir YANGI `SET` oladi — demak eski
 * qiymat hech qachon "oqib qolmaydi" (MT-06/rls-policy.e2e-spec.ts
 * talabi — pool darajasida ham ta'minlanadi).
 *
 * `app.bypass_rls = 'on'` — RLS siyosatidagi ANIQ OR-shart
 * (`26-stores-and-tenancy.sql`/`27-...sql`ga qarang), FAQAT
 * `withSuperadminContext()` orqali yoqiladi.
 */
const PATCH_APPLIED = Symbol.for('binokor.pg-rls-patch-applied');

type PatchablePool = typeof Pool & { [PATCH_APPLIED]?: boolean };

export function ensurePgRlsPatchApplied(): void {
  const PoolCtor = Pool as PatchablePool;
  if (PoolCtor[PATCH_APPLIED]) return;
  PoolCtor[PATCH_APPLIED] = true;

  // Monkeypatch — TypeORM/pg'ning TypeScript overload imzolariga TO'LIQ
  // mos kelmaydi (ataylab runtime darajasida ulanadi), shuning uchun `any`
  // bilan ishlaymiz.
  // `Reflect.get`: the method is invoked with an explicit `this` below.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const originalConnect: any = Reflect.get(Pool.prototype, 'connect');

  // `pg.Pool.prototype.connect` ham Promise, ham callback shaklida
  // chaqirilishi mumkin (TypeORM — callback shaklida ishlatadi). Ikkisini
  // HAM qo'llab-quvvatlaymiz.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (Pool.prototype as any).connect = function patchedConnect(this: Pool, callback?: unknown): unknown {
    // Read the context now, while still in the caller's async scope. When the
    // pool is saturated the checkout is queued and its callback later runs inside
    // another request's `release()`; reading it there handed the queued request
    // that request's store, or even its RLS bypass.
    const ctx: TenantContext | undefined = getTenantContext();
    const applyContext = async (client: PoolClient): Promise<void> => {
      try {
        if (ctx?.bypass) {
          await client.query("SELECT set_config('app.bypass_rls', 'on', false), set_config('app.current_store_id', '', false)");
        } else if (ctx && ctx.storeId !== null) {
          await client.query(
            "SELECT set_config('app.bypass_rls', 'off', false), set_config('app.current_store_id', $1, false)",
            [String(ctx.storeId)],
          );
        } else {
          // Kontekst yo'q (masalan autentifikatsiyasiz so'rov) YOKI
          // storeId=null (hali SUPERADMIN'siz Bosqich-1'da amalda
          // bo'lmaydi) — XAVFSIZ STANDART: hech narsa ko'rinmaydi
          // (A.3 — "standart holatda hech narsa qaytarmaydi").
          await client.query("SELECT set_config('app.bypass_rls', 'off', false), set_config('app.current_store_id', '', false)");
        }
      } catch (err) {
        // RLS kontekstini o'rnatib bo'lmasligi — jim qolmaydi (SYS-02dagi
        // "audit yozuvining jim yo'qolishi" nuqsoni bilan BIR XIL sinf):
        // ulanishni ishlatishdan OLDIN xato chiqarib, chaqiruvchiga aniq
        // signal beramiz (jim "hamma narsa ko'rinadi" holatidan ko'ra
        // xavfsizroq — xato ochiq-oshkor).
        // eslint-disable-next-line no-console
        console.error('[TenancyRLS] app.current_store_id/bypass_rls o\'rnatilmadi:', err);
        throw err;
      }
    };

    if (typeof callback === 'function') {
      // `bind` keeps the caller's async context inside the callback as well.
      const cb = AsyncResource.bind(
        callback as (err: Error | undefined, client: PoolClient | undefined, release: (err?: Error) => void) => void,
      );
      originalConnect.call(this, (err: Error | undefined, client: PoolClient | undefined, release: (err?: Error) => void) => {
        if (err || !client) return cb(err, client, release);
        // `then(ok, fail)`: an exception thrown by `cb` must not call it twice.
        void applyContext(client).then(
          () => cb(err, client, release),
          (contextError: Error) => {
            // Callers do not release a failed checkout; free the slot here.
            release(contextError);
            cb(contextError, undefined, () => {});
          },
        );
      });
      return undefined;
    }

    return originalConnect.call(this).then(async (client: PoolClient) => {
      try {
        await applyContext(client);
      } catch (contextError) {
        client.release(contextError as Error);
        throw contextError;
      }
      return client;
    });
  };
}
