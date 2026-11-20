import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * MT-06 (ACCEPTANCE-2.md) — har bir so'rov/skript uchun "joriy do'kon"
 * konteksti. Bu qiymat `pg-rls.patch.ts` tomonidan HAR bir pool-checkout'da
 * o'qiladi va `app.current_store_id`/`app.bypass_rls` Postgres sessiya
 * o'zgaruvchilariga yoziladi — shu orqali 04-database/sql/26-...sql va
 * 01-schema.sqldagi `store_isolation` RLS siyosatlari AMALDA ishlaydi.
 *
 * NEGA AsyncLocalStorage (va QueryRunner/transaction emas): loyihada
 * avval `dataSource.transaction()`ni o'rab turuvchi/`typeorm-transactional`
 * yondashuvi SINALGAN va RAD ETILGAN — sabab: ko'p servis (masalan
 * `cash-shifts.service.ts`dagi `close()`) O'ZI ICHKI `dataSource.transaction()`
 * ochadi, va tashqi "so'rov-transaction" bilan ICHKI "amal-transaction"
 * bir-biriga TO'QNASHIB, kontekst/ulanish nomuvofiqligi (eskirgan ma'lumot
 * o'qilishi) keltirib chiqargan edi. `AsyncLocalStorage` + pool-checkout
 * darajasidagi `SET` (pastga qarang) bu muammodan XOLI: u HECH QANDAY
 * tranzaksiya/ulanishni "o'rab turmaydi", shunchaki HAR safar pool'dan
 * ulanish OLINGANDA (ichki `dataSource.transaction()` ochgan ulanish
 * UCHUN HAM, chunki u ham xuddi shu `pg.Pool.connect()` orqali oladi)
 * joriy kontekstni sessiya darajasida yozib qo'yadi — ichki/tashqi
 * tranzaksiyalar sonidan MUSTAQIL.
 */
export interface TenantContext {
  /** Joriy foydalanuvchining do'koni (tokendan, MT-02). `null` — SUPERADMIN
   * (Bosqich-2gacha amalda bo'lmaydi) yoki kontekst hali aniqlanmagan. */
  storeId: number | null;
  /**
   * `true` — RLS'ni ANIQ, ko'rinadigan tarzda chetlab o'tish (A.3 — "hech
   * qachon unutilgan yo'l bilan EMAS, ANIQ chaqiriladigan util orqali").
   * FAQAT `runWithTenantContext({bypass:true}, ...)` orqali, aniq
   * joylarda (standalone skriptlar, ro'yxatdan o'tishdagi standart do'kon
   * biriktirish, JwtStrategy'dagi "qaysi do'konga tegishliman" so'rovi).
   */
  bypass: boolean;
}

const storage = new AsyncLocalStorage<TenantContext>();

export function getTenantContext(): TenantContext | undefined {
  return storage.getStore();
}

/** Berilgan kontekst bilan `fn`ni ishga tushiradi (AsyncLocalStorage orqali,
 * ichidagi BARCHA keyingi await/promise zanjiriga tarqaladi). */
export function runWithTenantContext<T>(ctx: TenantContext, fn: () => T): T {
  return storage.run(ctx, fn);
}
