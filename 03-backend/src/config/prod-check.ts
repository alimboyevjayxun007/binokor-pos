/**
 * SYS-02 / A-2 — soha mutaxassisi auditi (A++ 4-band): `NODE_ENV=production`
 * unutilsa tizim JIM ravishda himoyalarsiz ishga tushib ketadi (DB_SYNCHRONIZE
 * taqiqi, kuchli JWT majburiyati, Swagger yopilishi, SEC-01 auto-activate
 * taqiqi — barchasi FAQAT `NODE_ENV==='production'` bo'lganda ishga tushadi).
 *
 * Bu fayl ikki narsani beradi:
 *
 * 1. `looksLikeProductionHost()` — `main.ts` ishga tushishda chaqiradi: agar
 *    `NODE_ENV !== 'production'` bo'lsa-yu, lekin sozlamalar (CORS_ORIGIN,
 *    DB_HOST, PORT) real serverga o'xshasa — ko'zga tashlanadigan
 *    ogohlantirish chiqaradi. Serverni TO'XTATMAYDI, faqat ko'rinadigan
 *    qiladi.
 * 2. `checkProdEnv()` + CLI — `npm run prod:check`: joriy `.env`ni, joriy
 *    `NODE_ENV` qanday bo'lishidan QAT'IY NAZAR, "agar hozir production
 *    bo'lsa nima bo'lardi" deb tekshiradi (`NODE_ENV` majburan
 *    `'production'`ga almashtiriladi). MAVJUD `envValidationSchema`
 *    (`config/validation.ts`) qayta ishlatiladi — qoidalar IKKI joyda
 *    yozilmaydi.
 *
 * Ishga tushirish: `npm run build && npm run prod:check`
 * (`node --env-file=.env dist/config/prod-check.js`).
 */
import { fileURLToPath } from 'node:url';
import { envValidationSchema } from './validation.js';
import { paymeConfigErrors, paymeConfigWarnings } from './configuration.js';

export interface ProdHostCheckInput {
  nodeEnv: string;
  corsOrigin: string;
  dbHost: string;
  port: number;
}

/**
 * Taxminiy heuristika — "bu .env haqiqiy serverga mo'ljallanganga o'xshaydi,
 * lekin NODE_ENV=production emas" holatini aniqlaydi. Aniq emas (masalan
 * kimdir ataylab localhost'da PORT=8080 ishlatsa ham rost signal chiqadi) —
 * shuning uchun bu FAQAT ogohlantirish, qattiq xato EMAS.
 */
export function looksLikeProductionHost(input: ProdHostCheckInput): boolean {
  if (input.nodeEnv === 'production') return false;

  const corsLooksLocal = /localhost|127\.0\.0\.1/i.test(input.corsOrigin);
  const dbLooksLocal = /^(localhost|127\.0\.0\.1|::1)$/i.test(input.dbHost.trim());
  const portIsDefault = input.port === 3000;

  return !corsLooksLocal || !dbLooksLocal || !portIsDefault;
}

export interface ProdCheckResult {
  ok: boolean;
  issues: string[];
}

/**
 * `env` (odatda `process.env`) ni, NODE_ENV MAJBURAN `'production'`ga
 * almashtirilgan holda, mavjud Joi sxemasi (`envValidationSchema`) orqali
 * tekshiradi. `allowUnknown: true` — `process.env` ichida dastur bilan
 * bog'liq bo'lmagan ko'plab o'zgaruvchi (PATH, HOME va h.k.) bo'ladi, ular
 * sabab rad etilmasligi kerak (`@nestjs/config` ham xuddi shunday ishlaydi).
 */
export function checkProdEnv(env: Record<string, string | undefined>): ProdCheckResult {
  const candidate = { ...env, NODE_ENV: 'production' };
  const { error } = envValidationSchema.validate(candidate, {
    abortEarly: false,
    allowUnknown: true,
  });

  const issues = [
    ...(error ? error.details.map((detail) => detail.message) : []),
    // ADR-16 / L3 — Payme keys without an explicit PAYME_MODE are a hard error in production.
    ...paymeConfigErrors(candidate),
  ];
  return issues.length === 0 ? { ok: true, issues: [] } : { ok: false, issues };
}

async function main(): Promise<void> {
  const result = checkProdEnv(process.env);
  // ADR-16 — non-fatal Payme warnings (never print a key value).
  for (const warning of paymeConfigWarnings({ ...process.env, NODE_ENV: 'production' })) {
    console.warn(`! prod:check ogohlantirish — ${warning}`);
  }

  if (result.ok) {
    console.log("✓ prod:check — joriy .env production talablariga MOS keladi.");
    return;
  }

  console.error("✗ prod:check — joriy .env production talablariga MOS KELMAYDI:\n");
  for (const issue of result.issues) console.error(`  - ${issue}`);
  console.error('\nTuzatib, qaytadan ishga tushiring: npm run prod:check');
  process.exitCode = 1;
}

// Faqat to'g'ridan-to'g'ri (`node dist/config/prod-check.js`) ishga
// tushirilganda bajariladi — `import`/unit test paytida side-effect yo'q.
const isMainModule = process.argv[1] !== undefined
  && fileURLToPath(import.meta.url) === process.argv[1];
if (isMainModule) {
  void main();
}
