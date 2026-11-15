import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpException, HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { LoginAttemptsService } from './login-attempts.service.js';

function fakeConfig(overrides: Record<string, number> = {}): ConfigService {
  const values: Record<string, number> = {
    'auth.loginLockoutThreshold': 5,
    'auth.loginLockoutMinutes': 15,
    ...overrides,
  };
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

describe('LoginAttemptsService', () => {
  let service: LoginAttemptsService;

  beforeEach(() => {
    service = new LoginAttemptsService(fakeConfig());
  });

  it('bloklanmagan hisob uchun xato tashlamaydi', () => {
    expect(() => service.assertNotLocked('admin@binokor.uz')).not.toThrow();
  });

  it("chegaradan kam muvaffaqiyatsiz urinishda bloklamaydi", () => {
    for (let i = 0; i < 4; i += 1) service.recordFailure('admin@binokor.uz');
    expect(() => service.assertNotLocked('admin@binokor.uz')).not.toThrow();
  });

  it("chegaraga (standart 5) yetganda hisobni bloklaydi va 429 tashlaydi", () => {
    for (let i = 0; i < 5; i += 1) service.recordFailure('admin@binokor.uz');

    try {
      service.assertNotLocked('admin@binokor.uz');
      expect.fail("xato tashlashi kerak edi");
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      expect((err as HttpException).message).toContain('bloklandi');
    }
  });

  it('email katta-kichik harfga sezgir emas (email@X.uz va EMAIL@x.uz bir xil hisob)', () => {
    for (let i = 0; i < 5; i += 1) service.recordFailure('Admin@Binokor.uz');
    expect(() => service.assertNotLocked('admin@binokor.uz')).toThrow(HttpException);
  });

  it('muvaffaqiyatli kirish hisoblagichni tozalaydi', () => {
    for (let i = 0; i < 4; i += 1) service.recordFailure('admin@binokor.uz');
    service.recordSuccess('admin@binokor.uz');
    for (let i = 0; i < 4; i += 1) service.recordFailure('admin@binokor.uz');
    // Jami 8 marta xato, lekin orasida reset bo'lgani uchun hali bloklanmagan
    expect(() => service.assertNotLocked('admin@binokor.uz')).not.toThrow();
  });

  it("boshqa hisoblarga ta'sir qilmaydi", () => {
    for (let i = 0; i < 5; i += 1) service.recordFailure('admin@binokor.uz');
    expect(() => service.assertNotLocked('menejer@binokor.uz')).not.toThrow();
  });

  it('muddat tugagandan keyin blok avtomatik yechiladi', () => {
    vi.useFakeTimers();
    const shortLock = new LoginAttemptsService(
      fakeConfig({ 'auth.loginLockoutThreshold': 1, 'auth.loginLockoutMinutes': 1 }),
    );
    shortLock.recordFailure('user@binokor.uz');
    expect(() => shortLock.assertNotLocked('user@binokor.uz')).toThrow(HttpException);

    vi.advanceTimersByTime(61_000);
    expect(() => shortLock.assertNotLocked('user@binokor.uz')).not.toThrow();
    vi.useRealTimers();
  });
});
