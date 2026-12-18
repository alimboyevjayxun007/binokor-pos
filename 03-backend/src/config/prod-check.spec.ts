/**
 * Soha mutaxassisi auditi (A++ 4-band) — `prod-check.ts` uchun unit test.
 * Haqiqiy `.env` fayl yozilmaydi/o'qilmaydi — faqat vaqtinchalik obyekt orqali.
 */
import { describe, expect, it } from 'vitest';
import { checkProdEnv, looksLikeProductionHost } from './prod-check.js';

/** `checkProdEnv` production talablariga to'liq mos minimal muhit. */
function validProdEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    DB_HOST: '10.0.0.5',
    DB_USER: 'binokor',
    DB_PASSWORD: 'kuchli-parol',
    DB_NAME: 'binokor_db',
    DB_SYNCHRONIZE: 'false',
    JWT_SECRET: 'x'.repeat(40),
    JWT_REFRESH_SECRET: 'y'.repeat(40),
    CORS_ORIGIN: 'https://binokor.uz',
    AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE: 'false',
    AUDIT_RETENTION_DAYS: '1095',
    ...overrides,
  };
}

describe('checkProdEnv — Payme (L3)', () => {
  it('fails when keys are set but PAYME_MODE is not explicit', () => {
    const result = checkProdEnv(validProdEnv({ PAYME_KEY: 'k'.repeat(20) }));
    expect(result.ok).toBe(false);
    expect(result.issues.join(' ')).toContain('PAYME_MODE');
    expect(result.issues.join(' ')).not.toContain('kkkk');
  });
  it('passes with an explicit mode, or with no Payme keys at all', () => {
    expect(checkProdEnv(validProdEnv({ PAYME_KEY: 'k'.repeat(20), PAYME_MODE: 'prod' })).ok).toBe(true);
    expect(checkProdEnv(validProdEnv()).ok).toBe(true);
  });
});

describe('checkProdEnv', () => {
  it("to'liq to'g'ri production .env uchun ok:true, issues bo'sh qaytaradi", () => {
    const result = checkProdEnv(validProdEnv());
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it('NODE_ENV joriy qiymati development bo\'lsa ham, FAQAT production qoidalari bo\'yicha tekshiradi', () => {
    const result = checkProdEnv(validProdEnv({ NODE_ENV: 'development' }));
    expect(result.ok).toBe(true);
  });

  it("DB_SYNCHRONIZE=true bo'lsa muammo ro'yxatida qayd etadi", () => {
    const result = checkProdEnv(validProdEnv({ DB_SYNCHRONIZE: 'true' }));
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.includes('DB_SYNCHRONIZE'))).toBe(true);
  });

  it("standart (dev) JWT_SECRET bilan rad etadi", () => {
    const result = checkProdEnv(validProdEnv({ JWT_SECRET: 'binokor-dev-secret-almashtiring' }));
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.toLowerCase().includes('jwt_secret'))).toBe(true);
  });

  it("qisqa JWT_SECRET (32 belgidan kam) bilan rad etadi", () => {
    const result = checkProdEnv(validProdEnv({ JWT_SECRET: 'qisqa-sir-16-belgidan-uzun' }));
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.includes('JWT_SECRET'))).toBe(true);
  });

  it("CORS_ORIGIN='*' bo'lsa rad etadi", () => {
    const result = checkProdEnv(validProdEnv({ CORS_ORIGIN: '*' }));
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.includes('CORS_ORIGIN'))).toBe(true);
  });

  it("AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE=true bo'lsa rad etadi", () => {
    const result = checkProdEnv(validProdEnv({ AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE: 'true' }));
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.includes('AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE'))).toBe(true);
  });

  it('AUDIT_RETENTION_DAYS juda kichik (30 dan kam) bo\'lsa rad etadi', () => {
    const result = checkProdEnv(validProdEnv({ AUDIT_RETENTION_DAYS: '5' }));
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.includes('AUDIT_RETENTION_DAYS'))).toBe(true);
  });

  it('bir nechta muammo bir vaqtda ro\'yxatga tushadi (abortEarly: false)', () => {
    const result = checkProdEnv(validProdEnv({ DB_SYNCHRONIZE: 'true', CORS_ORIGIN: '*' }));
    expect(result.ok).toBe(false);
    expect(result.issues.length).toBeGreaterThanOrEqual(2);
  });

  it("process.env'dagi daxlsiz o'zgaruvchilar (masalan PATH) sabab rad etilmaydi", () => {
    const result = checkProdEnv(validProdEnv({ PATH: '/usr/bin', HOME: '/home/user' }));
    expect(result.ok).toBe(true);
  });
});

describe('looksLikeProductionHost', () => {
  it("NODE_ENV=production bo'lsa hech qachon true qaytarmaydi (ogohlantirish shart emas)", () => {
    expect(
      looksLikeProductionHost({
        nodeEnv: 'production', corsOrigin: 'https://binokor.uz', dbHost: '10.0.0.5', port: 443,
      }),
    ).toBe(false);
  });

  it("development + hammasi localhost/standart bo'lsa false (ogohlantirish shart emas)", () => {
    expect(
      looksLikeProductionHost({
        nodeEnv: 'development', corsOrigin: 'http://localhost:5173', dbHost: '127.0.0.1', port: 3000,
      }),
    ).toBe(false);
  });

  it("development lekin CORS_ORIGIN real domen bo'lsa true (ogohlantirish kerak)", () => {
    expect(
      looksLikeProductionHost({
        nodeEnv: 'development', corsOrigin: 'https://binokor.uz', dbHost: '127.0.0.1', port: 3000,
      }),
    ).toBe(true);
  });

  it("development lekin DB_HOST uzoq server bo'lsa true (ogohlantirish kerak)", () => {
    expect(
      looksLikeProductionHost({
        nodeEnv: 'development', corsOrigin: 'http://localhost:5173', dbHost: '10.0.0.5', port: 3000,
      }),
    ).toBe(true);
  });

  it("development lekin PORT standart 3000 emas bo'lsa true (ogohlantirish kerak)", () => {
    expect(
      looksLikeProductionHost({
        nodeEnv: 'development', corsOrigin: 'http://localhost:5173', dbHost: '127.0.0.1', port: 8080,
      }),
    ).toBe(true);
  });
});
