import { describe, expect, it } from 'vitest';
import { envValidationSchema } from './validation.js';

/** Minimal to'g'ri muhit — har bir testda shundan boshlab, kerakli maydon buziladi. */
function baseEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    DB_HOST: '127.0.0.1',
    DB_USER: 'postgres',
    DB_PASSWORD: 'parol',
    DB_NAME: 'binokor_db',
    JWT_SECRET: 'dev-rejim-uchun-16-belgidan-uzun-satr',
    JWT_REFRESH_SECRET: 'dev-rejim-uchun-16-belgidan-uzun-boshqa-satr',
    ...overrides,
  };
}

describe('envValidationSchema — development/test', () => {
  it("to'g'ri minimal muhitni qabul qiladi va standart qiymatlarni to'ldiradi", () => {
    const { error, value } = envValidationSchema.validate(baseEnv());
    expect(error).toBeUndefined();
    expect(value.NODE_ENV).toBe('development');
    expect(value.DB_SYNCHRONIZE).toBe(false);
    expect(value.THROTTLE_LIMIT).toBe(100);
    // Soha mutaxassisi auditi (A++ 3-band) — standart `30` (IP bo'yicha,
    // real do'konda bir necha kassir bitta IP ortida bo'lishi uchun bo'shroq).
    expect(value.AUTH_THROTTLE_LIMIT).toBe(30);
    expect(value.LOGIN_LOCKOUT_THRESHOLD).toBe(5);
  });

  it('dev rejimda 16 belgili qisqa (lekin 16dan kam bo\'lmagan) JWT_SECRET ga ruxsat beradi', () => {
    const { error } = envValidationSchema.validate(
      baseEnv({ JWT_SECRET: '1234567890123456', JWT_REFRESH_SECRET: '1234567890123456' }),
    );
    expect(error).toBeUndefined();
  });

  it('dev rejimda ham DB_SYNCHRONIZE=true ga ruxsat beradi', () => {
    const { error } = envValidationSchema.validate(baseEnv({ DB_SYNCHRONIZE: 'true' }));
    expect(error).toBeUndefined();
  });
});

describe('envValidationSchema — production (qat\'iy qoidalar)', () => {
  it('kuchli (32+ belgi) sirlar bilan production rejimini qabul qiladi', () => {
    const { error } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
      }),
    );
    expect(error).toBeUndefined();
  });

  it('production rejimida 32 belgidan qisqa JWT_SECRET ni rad etadi', () => {
    const { error } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(20),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
      }),
    );
    expect(error).toBeDefined();
    expect(error!.message).toContain('32 belgidan');
  });

  it("production rejimida standart (dev) JWT_SECRET qiymatini rad etadi", () => {
    const { error } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'binokor-dev-secret-almashtiring',
        JWT_REFRESH_SECRET: 'b'.repeat(32),
      }),
    );
    expect(error).toBeDefined();
    expect(error!.message).toContain('TAQIQLANADI');
  });

  it("production rejimida standart (dev) JWT_REFRESH_SECRET qiymatini rad etadi", () => {
    const { error } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'binokor-dev-refresh-secret',
      }),
    );
    expect(error).toBeDefined();
  });

  it('production rejimida DB_SYNCHRONIZE=true ni rad etadi', () => {
    const { error } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
        DB_SYNCHRONIZE: 'true',
      }),
    );
    expect(error).toBeDefined();
    expect(error!.message).toContain('TAQIQLANADI');
  });

  it('production rejimida DB_SYNCHRONIZE berilmagan bo\'lsa (standart false) xato bermaydi', () => {
    const { error } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
      }),
    );
    expect(error).toBeUndefined();
  });

  it("production rejimida CORS_ORIGIN='*' ni rad etadi", () => {
    const { error } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
        CORS_ORIGIN: '*',
      }),
    );
    expect(error).toBeDefined();
    expect(error!.message).toContain('TAQIQLANADI');
  });

  it("production rejimida bo'sh CORS_ORIGIN ni rad etadi", () => {
    const { error } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
        CORS_ORIGIN: '',
      }),
    );
    expect(error).toBeDefined();
  });

  it('production rejimida aniq domen bilan CORS_ORIGIN ni qabul qiladi', () => {
    const { error } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
        CORS_ORIGIN: 'https://binokor.uz',
      }),
    );
    expect(error).toBeUndefined();
  });

  it("dev rejimda CORS_ORIGIN='*' ga ruxsat beradi (faqat production cheklanadi)", () => {
    const { error } = envValidationSchema.validate(baseEnv({ CORS_ORIGIN: '*' }));
    expect(error).toBeUndefined();
  });

  it('production rejimida AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE=true ni rad etadi', () => {
    const { error } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
        AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE: 'true',
      }),
    );
    expect(error).toBeDefined();
    expect(error!.message).toContain('TAQIQLANADI');
  });

  it('production rejimida AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE berilmagan bo\'lsa (standart false) xato bermaydi', () => {
    const { error, value } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
      }),
    );
    expect(error).toBeUndefined();
    expect(value.AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE).toBe(false);
  });
});

describe('envValidationSchema — AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE (dev/test)', () => {
  it("dev rejimda berilmagan bo'lsa standart `true` (hozirgidek darhol faollashish)", () => {
    const { error, value } = envValidationSchema.validate(baseEnv());
    expect(error).toBeUndefined();
    expect(value.AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE).toBe(true);
  });

  it('dev rejimda false ga ham ruxsat beradi', () => {
    const { error, value } = envValidationSchema.validate(
      baseEnv({ AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE: 'false' }),
    );
    expect(error).toBeUndefined();
    expect(value.AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE).toBe(false);
  });
});

describe('envValidationSchema — AUDIT_RETENTION_DAYS (soha mutaxassisi auditi, A++ 5-band)', () => {
  it("berilmagan bo'lsa standart 1095 kun (3 yil)", () => {
    const { error, value } = envValidationSchema.validate(baseEnv());
    expect(error).toBeUndefined();
    expect(value.AUDIT_RETENTION_DAYS).toBe(1095);
  });

  it("muhit (development/test/production) qanday bo'lishidan qat'iy nazar 30 kundan kam qiymatni rad etadi", () => {
    const { error } = envValidationSchema.validate(baseEnv({ AUDIT_RETENTION_DAYS: '10' }));
    expect(error).toBeDefined();
    expect(error!.message).toContain('30 kun');
  });

  it('production rejimida ham 29 kunni rad etadi', () => {
    const { error } = envValidationSchema.validate(
      baseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
        AUDIT_RETENTION_DAYS: '29',
      }),
    );
    expect(error).toBeDefined();
  });

  it("30 kunni (chegara qiymat) qabul qiladi", () => {
    const { error, value } = envValidationSchema.validate(baseEnv({ AUDIT_RETENTION_DAYS: '30' }));
    expect(error).toBeUndefined();
    expect(value.AUDIT_RETENTION_DAYS).toBe(30);
  });

  it("aniq belgilangan uzoqroq muddatni (masalan 1825 kun = 5 yil) qabul qiladi", () => {
    const { error, value } = envValidationSchema.validate(baseEnv({ AUDIT_RETENTION_DAYS: '1825' }));
    expect(error).toBeUndefined();
    expect(value.AUDIT_RETENTION_DAYS).toBe(1825);
  });

  it("butun son bo'lmagan qiymatni rad etadi", () => {
    const { error } = envValidationSchema.validate(baseEnv({ AUDIT_RETENTION_DAYS: '90.5' }));
    expect(error).toBeDefined();
  });
});

describe('envValidationSchema — PRINTER_TEST_ALLOWED_CIDRS (ADR-13)', () => {
  const prod = (extra: Record<string, string> = {}) =>
    baseEnv({ NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32), JWT_REFRESH_SECRET: 'b'.repeat(32), ...extra });

  it('defaults to the loopback and private ranges outside production', () => {
    const { error, value } = envValidationSchema.validate(baseEnv());
    expect(error).toBeUndefined();
    expect(value.PRINTER_TEST_ALLOWED_CIDRS).toBe('127.0.0.0/8,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16');
  });

  it('defaults to empty (feature off) in production', () => {
    const { error, value } = envValidationSchema.validate(prod());
    expect(error).toBeUndefined();
    expect(value.PRINTER_TEST_ALLOWED_CIDRS).toBe('');
  });

  it('accepts an explicit list, also in production', () => {
    const { error } = envValidationSchema.validate(prod({ PRINTER_TEST_ALLOWED_CIDRS: '192.168.1.0/24, 10.10.0.0/16' }));
    expect(error).toBeUndefined();
  });

  it.each(['192.168.1.0', '192.168.1.0/33', '300.1.1.0/24', 'lan', '192.168.1.0/24,,x'])('rejects %j', (value) => {
    expect(envValidationSchema.validate(baseEnv({ PRINTER_TEST_ALLOWED_CIDRS: value })).error).toBeDefined();
    expect(envValidationSchema.validate(prod({ PRINTER_TEST_ALLOWED_CIDRS: value })).error).toBeDefined();
  });
});

describe('envValidationSchema — FISCAL_OPERATOR (ADR-14)', () => {
  it("defaults to 'generic'", () => {
    const { error, value } = envValidationSchema.validate(baseEnv());
    expect(error).toBeUndefined();
    expect(value.FISCAL_OPERATOR).toBe('generic');
  });

  it('accepts a registered operator', () => {
    expect(envValidationSchema.validate(baseEnv({ FISCAL_OPERATOR: 'generic' })).error).toBeUndefined();
  });

  it.each(['unknown-ofd', '', 'GENERIC'])('rejects %j at startup', (value) => {
    expect(envValidationSchema.validate(baseEnv({ FISCAL_OPERATOR: value })).error).toBeDefined();
  });
});
