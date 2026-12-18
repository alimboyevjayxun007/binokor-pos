/**
 * Muhit o'zgaruvchilari — bitta joyda, tiplangan holda.
 *
 * `.env` fayli repoga tushmaydi (`.gitignore`), namunasi `.env.example` da.
 */
export interface AppConfig {
  port: number;
  nodeEnv: string;
  corsOrigin: string;
  trustProxy: boolean;
  swaggerEnabled: boolean;
  database: {
    host: string;
    port: number;
    username: string;
    password: string;
    database: string;
    synchronize: boolean;
    logging: boolean;
  };
  jwt: {
    secret: string;
    expiresIn: string;
    refreshSecret: string;
    refreshExpiresIn: string;
  };
  throttle: {
    ttl: number;
    limit: number;
    authTtl: number;
    authLimit: number;
  };
  auth: {
    loginLockoutThreshold: number;
    loginLockoutMinutes: number;
    /**
     * SEC-01 — `POST /auth/register` orqali yaratilgan hisob darhol
     * (`is_active: true`) faollashsinmi? `development`/`test`da `true`
     * (hozirgidek darhol kirish), `production`da Joi (`validation.ts`)
     * tomonidan QAT'IY `false`ga majburlanadi — ochiq ro'yxatdan o'tish
     * orqali darhol ishlaydigan hisob yaratish production uchun xavfli.
     */
    publicRegisterAutoActivate: boolean;
  };
  audit: {
    /**
     * SYS-02 — soha mutaxassisi auditi (A++ 5-band, O'RQ-547). `audit:prune`
     * skripti (`src/database/audit-prune.ts`) shu muddatdan eski
     * `audit_logs` yozuvlarini o'chiradi. Standart 1095 kun (3 yil).
     */
    retentionDays: number;
  };
  tax: {
    /**
     * POS-04 (ACCEPTANCE.md, E-bo'lim) — yangi mahsulot QQS stavkasi
     * BERILMAGANDA ishlatiladigan standart qiymat. QATTIQ KODLANMAGAN —
     * qonun bilan o'zgarishi mumkin (hozir 12%), shuning uchun `.env`
     * orqali sozlanadi. Har bir mahsulot bu qiymatni override qilishi
     * mumkin (`products.vat_percent`).
     */
    defaultVatPercent: number;
  };
  fiscal: {
    /**
     * POS-05 — onlayn-NKM/virtual kassa operatorining API kaliti/manzili.
     * BRIEF.md 6-qoida: HAQIQIY shartnoma/kalit yo'q bo'lsa bu maydonlar
     * bo'sh qoladi va `FiscalService` avtomatik `NullFiscalAdapter`ni
     * tanlaydi — ilova YIQILMAYDI, lekin hech qachon soxta muvaffaqiyat
     * ham qaytarmaydi.
     */
    operatorApiKey: string;
    operatorBaseUrl: string;
    /** ADR-14 — `FISCAL_OPERATOR`, a name of `fiscal-adapter.registry.ts` (default `generic`). */
    operator: string;
    /**
     * `OFF` (standart, dev/demo) — erkin, bloklanmaydi.
     * `WARN` — sotuv davom etadi, lekin fiskal ulanmagan holat saqlanadi.
     * `BLOCK` — kalitsiz holatda `POST /orders` 503 bilan rad etiladi
     * (operator shartnoma imzolangandan keyin yoqiladi).
     */
    enforcement: 'OFF' | 'WARN' | 'BLOCK';
    /**
     * E1 (ACCEPTANCE.md POS-05 "chekka holatlar" — 943-son Qaror, 48
     * soatlik offlayn-urinish oynasi). Shu muddatdan ko'p vaqt o'tib hamon
     * fiskallanmagan sotuvlar `GET /fiscal/offline-warnings` (ADMIN/MENEJER)
     * ro'yxatida ALOHIDA ko'rinadi.
     */
    offlineWindowHours: number;
    /**
     * E1 — `fiscal:retry` fon-job skripti shu chegaradan ko'p marta
     * urinib hamon `MUVAFFAQIYATLI`ga erisha olmagan sotuvni
     * `URINISH_TUGADI` holatiga o'tkazadi (qo'lda tekshirish kerak degani).
     */
    maxBackgroundRetries: number;
  };
  /**
   * POS-03 (ACCEPTANCE.md, E-bo'lim) — kassa smenasi. Standart `false`
   * (regress yo'q — hozirgidek naqd sotuv ochiq smenasiz ham davom etadi).
   * `true` qilinsa, naqd (`NAQD`) to'lovli YANGI sotuv uchun shu omborda
   * OCHIQ kassa smenasi majburiy bo'ladi (`CashShiftsService.assertCashSaleAllowed`).
   */
  cashShiftRequired: boolean;
  /**
   * ADR-13 — IPv4 networks `POST /cash-registers/:id/test-print` may connect
   * to (`PRINTER_TEST_ALLOWED_CIDRS`). Empty disables the feature (the
   * production default: a hosted server never reaches a shop's LAN printers,
   * the desktop app does).
   */
  printerTestAllowedCidrs: string[];
  /**
   * DE-FIX band 1 (D/E-bo'lim soha mutaxassisi qabul auditi, POS-02) —
   * chekda qonun talab qiladigan do'kon rekvizitlari
   * (`docs/tahlil/03-QONUNCHILIK-VA-INTEGRATSIYALAR.md`, 48-53 qatorlar:
   * STIR/INN, rasmiy nomi, manzil, telefon, fiskal/kassa modul raqami).
   * Ilgari `ReceiptPrint.tsx` ichida `SHOP_NAME='BINOKOR'` QATTIQ
   * KODLANGAN edi — endi `.env` orqali sozlanadi va `GET /config/receipt`
   * (`ShopConfigController`) orqali frontendga uzatiladi. Bo'sh qoldirilsa
   * (sozlanmagan) frontend/chek "—"/"sozlanmagan" ko'rsatadi — SOXTA raqam
   * HECH QACHON chiqarilmaydi (BRIEF.md 6-qoida, `NullFiscalAdapter` bilan
   * BIR XIL falsafa).
   */
  shop: {
    legalName: string;
    inn: string;
    address: string;
    phone: string;
    /** Kassa/fiskal modul raqami (943-son Qaror rekviziti). */
    fiscalModuleNumber: string;
  };
  /**
   * ADR-16 — Payme (Merchant API + Subscribe API + checkout). Every key is
   * optional: with no key `POST /payme` rejects every request with -32504 and
   * the checkout endpoints answer 503 "Payme sozlanmagan". The values are
   * never logged.
   */
  payme: PaymeConfig;
}

export interface PaymeConfig {
  /** `test` (default) uses `testKey` and the test hosts, `prod` uses `key`. */
  mode: 'test' | 'prod';
  merchantId: string;
  /** Basic-auth login of the Merchant API; Payme sends `Paycom`. */
  login: string;
  key: string;
  testKey: string;
  checkoutUrl: string;
  subscribeApiUrl: string;
  subscribeId: string;
  subscribeKey: string;
  returnUrl: string;
  /** Fiscal receipt item data (IKPU, package code, VAT %). */
  ikpuCode: string;
  packageCode: string;
  vatPercent: number;
  /** `SUBSCRIPTION_REFUND_GRACE_HOURS` — refund window after the paid block started (default 24). */
  refundGraceHours: number;
}

export const PAYME_TEST_CHECKOUT_URL = 'https://test.paycom.uz';
export const PAYME_PROD_CHECKOUT_URL = 'https://checkout.paycom.uz';
export const PAYME_TEST_SUBSCRIBE_API_URL = 'https://checkout.test.paycom.uz/api';
export const PAYME_PROD_SUBSCRIBE_API_URL = 'https://checkout.paycom.uz/api';

/** Outside production the test print may reach loopback and the private ranges. */
export const DEV_PRINTER_TEST_ALLOWED_CIDRS = '127.0.0.0/8,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16';

export default (): AppConfig => {
  // MUHIM: `nodeEnv`/`isProd` FAKTORIYA ICHIDA hisoblanishi SHART, moduldagi
  // tashqi (top-level) konstanta emas — faktoriya Nest tomonidan `ConfigModule`
  // `.env` faylni (dotenv) yuklab bo'lgandan KEYIN chaqiriladi. Agar bu
  // tashqarida hisoblansa, qiymat modul BIRINCHI marta import qilingan paytdagi
  // (hali `.env` o'qilmagan) `process.env.NODE_ENV` bilan "muzlab" qoladi.
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';

  return {
    port: Number(process.env.PORT ?? 3000),
    nodeEnv,
    corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    trustProxy: process.env.TRUST_PROXY === 'true',
    // Production da sukut bo'yicha o'chiq — faqat `SWAGGER_ENABLED=true` bilan ataylab yoqiladi.
    swaggerEnabled:
      process.env.SWAGGER_ENABLED !== undefined
        ? process.env.SWAGGER_ENABLED === 'true'
        : !isProd,
    database: {
      host: process.env.DB_HOST ?? '127.0.0.1',
      port: Number(process.env.DB_PORT ?? 5432),
      // MT-06 (ACCEPTANCE-2.md, nachalnik ko'rigi) — ILOVANING O'ZI
      // `DB_USER` (odatda `postgres`, SUPERUSER — migratsiya/`psql`
      // vositalari UCHUN) BILAN EMAS, ALOHIDA, CHEKLANGAN `DB_APP_USER`
      // (`binokor_app`, `27-rls-enforcement-role.sql`) bilan ulanadi —
      // aks holda RLS (MT-06) AMALDA hech narsani bloklamaydi (superuser
      // RLS'ni SO'ZSIZ chetlab o'tadi). `DB_APP_USER` berilmagan eski
      // `.env` (yoki boshqa muhit) uchun — orqaga moslik — `DB_USER`ga
      // qaytadi (ILGARIGI xulq-atvor, lekin bu holda RLS baribir
      // ishlamaydi, shuning uchun bu FAQAT vaqtinchalik moslik).
      username: process.env.DB_APP_USER ?? process.env.DB_USER ?? 'postgres',
      password: process.env.DB_APP_PASSWORD ?? process.env.DB_PASSWORD ?? '',
      database: process.env.DB_NAME ?? 'binokor_db',
      synchronize: process.env.DB_SYNCHRONIZE === 'true',
      logging: process.env.DB_LOGGING === 'true',
    },
    jwt: {
      // HECH QANDAY standart (dev) qiymat fallback qilinmaydi — `config/validation.ts`
      // (Joi) `JWT_SECRET`/`JWT_REFRESH_SECRET` ni `required()` qilgani uchun ilova
      // shu nuqtaga yetguncha ular aniq mavjud va (production'da) kuchli bo'lishi
      // tekshirilgan bo'ladi. `!` shu kafolatga tayanadi.
      secret: process.env.JWT_SECRET!,
      expiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
      refreshSecret: process.env.JWT_REFRESH_SECRET!,
      refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
    },
    throttle: {
      ttl: Number(process.env.THROTTLE_TTL ?? 60),
      limit: Number(process.env.THROTTLE_LIMIT ?? 100),
      authTtl: Number(process.env.AUTH_THROTTLE_TTL ?? 60),
      // Soha mutaxassisi auditi (A++ 3-band) — standart `10` dan `30`ga
      // bo'shatildi, sabab `config/validation.ts`dagi AUTH_THROTTLE_LIMIT izohi.
      authLimit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 30),
    },
    auth: {
      loginLockoutThreshold: Number(process.env.LOGIN_LOCKOUT_THRESHOLD ?? 5),
      loginLockoutMinutes: Number(process.env.LOGIN_LOCKOUT_MINUTES ?? 15),
      // Production'da har doim `false` — Joi (`validation.ts`) `true`
      // qiymatini production uchun rad etadi, lekin bu yerda ham ikkinchi
      // himoya qatlami sifatida aniq `isProd` bilan majburlaymiz (`.env`
      // o'qilmagan/unutilgan holatda ham xavfsiz tomonga og'ishi uchun).
      publicRegisterAutoActivate: isProd
        ? false
        : process.env.AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE !== 'false',
    },
    audit: {
      retentionDays: Number(process.env.AUDIT_RETENTION_DAYS ?? 1095),
    },
    tax: {
      defaultVatPercent: Number(process.env.TAX_DEFAULT_VAT_PERCENT ?? 12),
    },
    fiscal: {
      operatorApiKey: process.env.FISCAL_OPERATOR_API_KEY ?? '',
      operatorBaseUrl: process.env.FISCAL_OPERATOR_BASE_URL ?? '',
      operator: process.env.FISCAL_OPERATOR ?? 'generic',
      enforcement: (process.env.FISCAL_ENFORCEMENT ?? 'OFF') as 'OFF' | 'WARN' | 'BLOCK',
      // 943-son Qaror — 48 soatlik offlayn-urinish oynasi (standart).
      offlineWindowHours: Number(process.env.FISCAL_OFFLINE_WINDOW_HOURS ?? 48),
      maxBackgroundRetries: Number(process.env.FISCAL_MAX_BACKGROUND_RETRIES ?? 10),
    },
    cashShiftRequired: process.env.CASH_SHIFT_REQUIRED === 'true',
    printerTestAllowedCidrs: (process.env.PRINTER_TEST_ALLOWED_CIDRS ?? (isProd ? '' : DEV_PRINTER_TEST_ALLOWED_CIDRS))
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item !== ''),
    shop: {
      legalName: process.env.SHOP_LEGAL_NAME ?? '',
      inn: process.env.SHOP_INN ?? '',
      address: process.env.SHOP_ADDRESS ?? '',
      phone: process.env.SHOP_PHONE ?? '',
      fiscalModuleNumber: process.env.FISCAL_MODULE_NUMBER ?? '',
    },
    payme: paymeConfigFromEnv(process.env),
  };
};

/** Reads the `PAYME_*` variables (also used by the standalone scripts). */
function refundGraceHoursFromEnv(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 24;
  const hours = Number(raw);
  return Number.isFinite(hours) && hours >= 0 ? hours : 24;
}

export function paymeConfigFromEnv(env: Record<string, string | undefined>): PaymeConfig {
  const mode = env.PAYME_MODE === 'prod' ? 'prod' : 'test';
  return {
    mode,
    merchantId: env.PAYME_MERCHANT_ID ?? '',
    login: env.PAYME_LOGIN || 'Paycom',
    key: env.PAYME_KEY ?? '',
    testKey: env.PAYME_TEST_KEY ?? '',
    checkoutUrl: env.PAYME_CHECKOUT_URL || (mode === 'prod' ? PAYME_PROD_CHECKOUT_URL : PAYME_TEST_CHECKOUT_URL),
    subscribeApiUrl:
      env.PAYME_SUBSCRIBE_API_URL || (mode === 'prod' ? PAYME_PROD_SUBSCRIBE_API_URL : PAYME_TEST_SUBSCRIBE_API_URL),
    subscribeId: env.PAYME_SUBSCRIBE_ID ?? '',
    subscribeKey: env.PAYME_SUBSCRIBE_KEY ?? '',
    returnUrl: env.PAYME_RETURN_URL ?? '',
    ikpuCode: env.PAYME_IKPU_CODE ?? '',
    packageCode: env.PAYME_PACKAGE_CODE ?? '',
    vatPercent: Number(env.PAYME_VAT_PERCENT ?? 0),
    refundGraceHours: refundGraceHoursFromEnv(env.SUBSCRIPTION_REFUND_GRACE_HOURS),
  };
}

/**
 * Non-fatal configuration warnings (printed at startup and by `prod:check`).
 * Never contains a key value.
 */
export function paymeConfigWarnings(env: Record<string, string | undefined>): string[] {
  const warnings: string[] = [];
  const cfg = paymeConfigFromEnv(env);
  if (env.NODE_ENV === 'production' && cfg.mode === 'test' && (cfg.key || cfg.testKey)) {
    warnings.push(
      "NODE_ENV=production, lekin PAYME_MODE=test — Payme sinov kaliti/hosti ishlatiladi. Haqiqiy to'lov uchun PAYME_MODE=prod qiling.",
    );
  }
  return warnings;
}

/**
 * L3 — HARD startup errors: in production, Payme keys with no explicit `PAYME_MODE` would silently
 * run in the default `test` mode (test host, test key). `main.ts` refuses to start and `prod:check`
 * fails on these.
 */
export function paymeConfigErrors(env: Record<string, string | undefined>): string[] {
  const hasKeys = Boolean((env.PAYME_KEY ?? '').trim() || (env.PAYME_TEST_KEY ?? '').trim());
  const modeSet = (env.PAYME_MODE ?? '').trim() !== '';
  if (env.NODE_ENV === 'production' && hasKeys && !modeSet) {
    return [
      "NODE_ENV=production va Payme kalitlari berilgan, lekin PAYME_MODE aniq ko'rsatilmagan (standart 'test' bo'lib qoladi). PAYME_MODE=prod yoki PAYME_MODE=test deb ANIQ yozing.",
    ];
  }
  return [];
}
