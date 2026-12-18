/* oxlint-disable unicorn/no-thenable -- Joi `.when()` API talab qiladigan `then`/`otherwise`
   kalitlari, haqiqiy "thenable" obyekt emas (false-positive). */
import Joi from 'joi';
import { parseIpv4CidrList } from '../common/ipv4-cidr.util.js';
import { DEV_PRINTER_TEST_ALLOWED_CIDRS } from './configuration.js';
import { DEFAULT_FISCAL_OPERATOR, FISCAL_OPERATOR_NAMES } from '../modules/fiscal/fiscal-adapter.registry.js';

/**
 * Muhit o'zgaruvchilarini ishga tushishdan OLDIN tekshiramiz.
 * Masalan `DB_PASSWORD` unutilgan bo'lsa, ilova noaniq xato bilan emas,
 * aniq xabar bilan to'xtaydi.
 *
 * `NODE_ENV=production` bo'lganda qo'shimcha qattiq qoidalar ishga kiradi
 * (PROBLEM_FIX_27_10_2026.md, BOSQICH 4 — konfiguratsiya auditi):
 *   - `JWT_SECRET` / `JWT_REFRESH_SECRET` kamida 32 belgi va dasturdagi
 *     standart (dev) qiymatlardan biri BO'LMASLIGI shart.
 *   - `DB_SYNCHRONIZE=true` ishlatish TAQIQLANADI (TypeORM entity bilan mos
 *     kelmagan ustunlarni ogohlantirishsiz o'chirib yuborishi mumkin).
 */

/** Dasturda ishlatiladigan standart (dev) sirlar — productionda man etiladi. */
const DEV_JWT_SECRETS = ['binokor-dev-secret', 'binokor-dev-secret-almashtiring'];
const DEV_JWT_REFRESH_SECRETS = ['binokor-dev-refresh-secret', 'binokor-dev-refresh-secret-almashtiring'];

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().default(3000),
  // Production da `*` yoki bo'sh satr TAQIQLANADI — aks holda CORS amalda
  // o'chib qoladi va istalgan sayt API ga so'rov yubora oladi. Diqqat: Joi da
  // `.default()` dan keyingi `.when()` branch'lari defaultni MEROS QILIB
  // OLMAYDI — shuning uchun har ikki branch (`then`/`otherwise`) o'z
  // defaultini alohida belgilaydi.
  CORS_ORIGIN: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.string().default('http://localhost:5173').invalid('*', '').messages({
      'any.invalid': "Production rejimida CORS_ORIGIN '*' yoki bo'sh bo'lishi TAQIQLANADI — aniq domen (masalan https://binokor.uz) ko'rsating",
    }),
    otherwise: Joi.string().default('http://localhost:5173'),
  }),

  /** `express-rate-limit`/`throttler` haqiqiy mijoz IP sini bilishi uchun (reverse-proxy orqasida). */
  TRUST_PROXY: Joi.boolean().default(false),
  /** Swagger (`/api/docs`) productionda sukut bo'yicha o'chiq. */
  SWAGGER_ENABLED: Joi.boolean().optional(),

  DB_HOST: Joi.string().required(),
  DB_PORT: Joi.number().default(5432),
  DB_USER: Joi.string().required(),
  DB_PASSWORD: Joi.string().allow('').required(),
  DB_NAME: Joi.string().required(),
  // MT-06 (ACCEPTANCE-2.md) — ilovaning HAQIQIY (cheklangan, RLS'ga
  // bo'ysunadigan) ulanish hisobi. Ixtiyoriy — berilmasa `DB_USER`/
  // `DB_PASSWORD`ga qaytiladi (`configuration.ts`), lekin bu holda RLS
  // AMALDA ishlamaydi (superuser chetlab o'tadi) — faqat vaqtinchalik
  // moslik uchun qoldirilgan, production'da MAJBURIY to'ldiriladi.
  DB_APP_USER: Joi.string().optional(),
  DB_APP_PASSWORD: Joi.string().allow('').optional(),
  DB_SYNCHRONIZE: Joi.boolean()
    .default(false)
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.boolean().valid(false).messages({
        'any.only': "DB_SYNCHRONIZE production rejimida 'true' bo'lishi QAT'IYAN TAQIQLANADI — TypeORM entity bilan mos kelmagan ustun/indekslarni ogohlantirishsiz o'chirib yuborishi mumkin",
      }),
    }),
  DB_LOGGING: Joi.boolean().default(false),

  JWT_SECRET: Joi.string()
    .required()
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string()
        .min(32)
        .invalid(...DEV_JWT_SECRETS)
        .required()
        .messages({
          'string.min': "Production rejimida JWT_SECRET kamida 32 belgidan iborat bo'lishi SHART",
          'any.invalid': 'Production rejimida standart (dev) JWT_SECRET qiymatini ishlatish TAQIQLANADI — tasodifiy uzun satr bilan almashtiring',
        }),
      otherwise: Joi.string().min(16),
    }),
  JWT_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_SECRET: Joi.string()
    .required()
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string()
        .min(32)
        .invalid(...DEV_JWT_REFRESH_SECRETS)
        .required()
        .messages({
          'string.min': "Production rejimida JWT_REFRESH_SECRET kamida 32 belgidan iborat bo'lishi SHART",
          'any.invalid': 'Production rejimida standart (dev) JWT_REFRESH_SECRET qiymatini ishlatish TAQIQLANADI — tasodifiy uzun satr bilan almashtiring',
        }),
      otherwise: Joi.string().min(16),
    }),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),

  /** SYS-01 — global so'rov cheklovi (hamma endpointlar uchun). */
  THROTTLE_TTL: Joi.number().default(60),
  THROTTLE_LIMIT: Joi.number().default(100),
  /**
   * SYS-01 — `/auth/login`, `/auth/refresh`, `/auth/register` uchun qattiqroq
   * cheklov, IP bo'yicha hisoblanadi (`@nestjs/throttler` standart tracker'i).
   *
   * Soha mutaxassisi auditi (A++ 3-band): standart 10/60s real do'konda juda
   * tig'iz — bitta Wi-Fi/IP ortida 3-5 kassir ertalab deyarli bir vaqtda
   * kirishga urinadi, bir-ikki marta parol xato bo'lsa butun do'kon 429 bilan
   * bloklanib qoladi. Shu sababli standart `30`ga bo'shatildi — bu IP
   * darajasidagi "DDOS/skript" himoyasi, HAQIQIY brute-force himoyasi esa
   * pastdagi `LOGIN_LOCKOUT_*` (email bo'yicha, IP'dan MUSTAQIL) orqali
   * ta'minlanadi: bitta email uchun 5 xato urinishdan keyin 15 daqiqaga
   * bloklanadi — buzg'unchi IP almashtirsa ham bu cheklov ishlayveradi.
   */
  AUTH_THROTTLE_TTL: Joi.number().default(60),
  AUTH_THROTTLE_LIMIT: Joi.number().default(30),
  /** SYS-01 — ketma-ket muvaffaqiyatsiz login urinishida vaqtincha blok. */
  LOGIN_LOCKOUT_THRESHOLD: Joi.number().default(5),
  LOGIN_LOCKOUT_MINUTES: Joi.number().default(15),

  /**
   * SEC-01 — ochiq `POST /auth/register` orqali yaratilgan hisob darhol
   * faollashsinmi (token qaytarilsinmi)? `development`/`test`da `true`
   * sukut bo'yicha ruxsat etiladi, lekin `production`da QAT'IYAN faqat
   * `false` bo'lishi mumkin — standart (dev) qiymat bilan ishga tushishi
   * taqiqlangan boshqa bayroqlar (`DB_SYNCHRONIZE`) kabi.
   */
  AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE: Joi.boolean().when('NODE_ENV', {
    is: 'production',
    then: Joi.boolean().valid(false).default(false).messages({
      'any.only': "Production rejimida AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE 'true' bo'lishi QAT'IYAN TAQIQLANADI — ochiq ro'yxatdan o'tgan hisob darhol faollashishi SEC-01 talabini buzadi",
    }),
    otherwise: Joi.boolean().default(true),
  }),

  /**
   * SYS-02 — soha mutaxassisi auditi (A++ 5-band, O'RQ-547 "maqsadga
   * muvofiq muddat" talabi). `audit_logs` jadvali IP manzil, xodim ID va
   * o'zgargan qiymatlarni (ba'zan mijoz F.I.Sh. kabi shaxsiy ma'lumotni)
   * saqlaydi — shuning uchun muddatsiz o'sishiga yo'l qo'yilmaydi.
   *
   * Standart 1095 kun (3 yil) — buxgalteriya hujjatlari muddati
   * (ACCEPTANCE.md: "kamida 3-5 yil") bilan uyg'un, ichki firibgarlik
   * tekshiruvi odatda 1-2 yil ichida boshlanadi. `audit:prune` skripti
   * (`src/database/audit-prune.ts`) shu muddatdan eski yozuvlarni o'chiradi.
   *
   * Juda kichik qiymat (masalan bir necha kun) ichki tekshiruv uchun
   * yetarli tarixni saqlamaydi — shuning uchun 30 kundan kam qiymat rad
   * etiladi (hatto development/testda ham — bu biznes/huquqiy qoida,
   * muhitga bog'liq emas).
   */
  AUDIT_RETENTION_DAYS: Joi.number().integer().min(30).default(1095).messages({
    'number.min': "AUDIT_RETENTION_DAYS kamida 30 kun bo'lishi SHART — bundan kichik qiymat ichki firibgarlik tekshiruvi uchun zarur tarixni saqlamaydi",
  }),

  /**
   * POS-04 — yangi mahsulotga standart QQS stavkasi (`products.vat_percent`
   * qiymat berilmaganda). QATTIQ KODLANMAGAN: 2026-yil standarti 12%, lekin
   * qonun o'zgarsa (masalan soddalashtirilgan 6% rejim) kodga tegmasdan
   * shu o'zgaruvchi orqali almashtiriladi.
   */
  TAX_DEFAULT_VAT_PERCENT: Joi.number().min(0).max(100).default(12),

  /**
   * POS-05 — onlayn-NKM/virtual kassa operatori. BRIEF.md 6-qoida: ikkisi
   * ham bo'sh bo'lsa `FiscalService` `NullFiscalAdapter`ni tanlaydi (haqiqiy
   * kalitsiz tashqi API ga HECH QACHON so'rov yubormaydi).
   */
  FISCAL_OPERATOR_API_KEY: Joi.string().allow('').default(''),
  FISCAL_OPERATOR_BASE_URL: Joi.string().allow('').default(''),
  /**
   * ADR-14 — which registered operator adapter is used when the key and URL
   * are set (`fiscal-adapter.registry.ts`). Unknown name: startup error.
   */
  FISCAL_OPERATOR: Joi.string().valid(...FISCAL_OPERATOR_NAMES).default(DEFAULT_FISCAL_OPERATOR),
  /**
   * `OFF` (standart) — erkin; `WARN` — sotuv davom etadi, ogohlantirish
   * bilan; `BLOCK` — kalitsiz holatda yangi sotuv 503 bilan rad etiladi.
   */
  FISCAL_ENFORCEMENT: Joi.string().valid('OFF', 'WARN', 'BLOCK').default('OFF'),
  /**
   * E1 (ACCEPTANCE.md POS-05 "chekka holatlar" — 943-son Qaror). Standart
   * 48 soat — shu muddatdan ko'p fiskallanmagan sotuv `GET
   * /fiscal/offline-warnings`da ALOHIDA ko'rinadi.
   */
  FISCAL_OFFLINE_WINDOW_HOURS: Joi.number().positive().default(48),
  /** E1 — `fiscal:retry` fon-job skripti shu chegaradan keyin `URINISH_TUGADI`ga o'tkazadi. */
  FISCAL_MAX_BACKGROUND_RETRIES: Joi.number().integer().positive().default(10),

  /**
   * POS-03 — standart `false` (regress yo'q). `true` qilinsa, naqd to'lovli
   * YANGI sotuv uchun shu omborda ochiq kassa smenasi majburiy bo'ladi.
   */
  CASH_SHIFT_REQUIRED: Joi.boolean().default(false),

  /**
   * ADR-13 — comma-separated IPv4 CIDRs the server-side printer test
   * (`POST /cash-registers/:id/test-print`) may connect to. Empty disables it;
   * that is the production default (a hosted server must not probe private
   * networks). A server installed inside the shop sets it explicitly, for
   * example `192.168.1.0/24`.
   */
  PRINTER_TEST_ALLOWED_CIDRS: Joi.string()
    .allow('')
    .custom((value: string) => {
      parseIpv4CidrList(value);
      return value;
    })
    .messages({
      'any.custom': "PRINTER_TEST_ALLOWED_CIDRS vergul bilan ajratilgan IPv4 CIDR ro'yxati bo'lishi kerak (masalan 192.168.1.0/24)",
    })
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string().allow('').default(''),
      otherwise: Joi.string().allow('').default(DEV_PRINTER_TEST_ALLOWED_CIDRS),
    }),

  /**
   * DE-FIX band 1 (POS-02, soha mutaxassisi qabul auditi) — chekdagi
   * qonuniy rekvizitlar (`docs/tahlil/03-QONUNCHILIK-VA-INTEGRATSIYALAR.md`).
   * Hammasi IXTIYORIY (bo'sh qoldirish mumkin — do'kon haqiqiy ro'yxatdan
   * o'tgunicha): bo'sh bo'lsa `GET /config/receipt` "—"/"sozlanmagan"
   * qaytaradi, chek hech qachon SOXTA STIR/raqam ko'rsatmaydi.
   */
  SHOP_LEGAL_NAME: Joi.string().allow('').default(''),
  SHOP_INN: Joi.string().allow('').default(''),
  SHOP_ADDRESS: Joi.string().allow('').default(''),
  SHOP_PHONE: Joi.string().allow('').default(''),
  /** Kassa/fiskal modul raqami (943-son Qaror). Bo'sh — chekda "sozlanmagan". */
  FISCAL_MODULE_NUMBER: Joi.string().allow('').default(''),

  /**
   * ADR-16 — Payme. All keys are optional (empty: `POST /payme` answers -32504
   * to everything and checkout answers 503). `PAYME_MODE=prod` selects
   * `PAYME_KEY`, `test` (default) selects `PAYME_TEST_KEY`.
   */
  PAYME_MODE: Joi.string().valid('test', 'prod').default('test'),
  PAYME_MERCHANT_ID: Joi.string().allow('').default(''),
  PAYME_LOGIN: Joi.string().allow('').default('Paycom'),
  PAYME_KEY: Joi.string().allow('').default(''),
  PAYME_TEST_KEY: Joi.string().allow('').default(''),
  PAYME_CHECKOUT_URL: Joi.string().uri().allow('').default(''),
  PAYME_SUBSCRIBE_API_URL: Joi.string().uri().allow('').default(''),
  PAYME_SUBSCRIBE_ID: Joi.string().allow('').default(''),
  PAYME_SUBSCRIBE_KEY: Joi.string().allow('').default(''),
  PAYME_RETURN_URL: Joi.string().allow('').default(''),
  PAYME_IKPU_CODE: Joi.string().allow('').default(''),
  PAYME_PACKAGE_CODE: Joi.string().allow('').default(''),
  PAYME_VAT_PERCENT: Joi.number().min(0).max(100).default(0),
  SUBSCRIPTION_REFUND_GRACE_HOURS: Joi.number().min(0).default(24),
});
