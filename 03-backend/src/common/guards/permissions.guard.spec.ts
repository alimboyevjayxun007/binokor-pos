/**
 * PRM-03 (ACCEPTANCE-2.md) — `PermissionsGuard` uchun to'g'ri/noto'g'ri
 * ruxsat stsenariylari. `Reflector`/`ExecutionContext` qo'lda (DB'siz,
 * HTTP'siz) soxtalashtiriladi — bu yengil, tezkor unit test, mavjud 78
 * endpointga HECH QANDAY ta'siri yo'q (ular bu guard metadatasini
 * umuman olmaydi, pastdagi "dekoratorsiz — hamma o'tadi" testi buni
 * tasdiqlaydi).
 */
import type { ExecutionContext } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { PermissionsGuard } from './permissions.guard.js';
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator.js';
import type { AuthUser } from '../decorators/current-user.decorator.js';
import { UserRole } from '../../database/entities/enums.js';

function makeUser(permissions: string[]): AuthUser {
  return { id: 1, email: 'a@b.uz', role: UserRole.SUPERADMIN, storeId: null, permissions };
}

function makeContext(user: AuthUser | undefined): ExecutionContext {
  class FakeHandler {}
  return {
    getHandler: () => FakeHandler,
    getClass: () => FakeHandler,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

function activate(required: string[] | undefined, user: AuthUser | undefined): boolean {
  const reflector = { getAllAndOverride: () => required } as unknown as Reflector;
  const guard = new PermissionsGuard(reflector);
  return guard.canActivate(makeContext(user));
}

describe('PermissionsGuard (PRM-03)', () => {
  it("@RequirePermission YO'Q bo'lsa — hamma o'tadi (mavjud 78 endpoint shu holatda)", () => {
    expect(activate(undefined, undefined)).toBe(true);
  });

  it("@RequirePermission([]) — bo'sh ro'yxat ham hamma o'tadi", () => {
    expect(activate([], undefined)).toBe(true);
  });

  it('kerakli kod foydalanuvchining effektiv ruxsatlar ro\'yxatida BOR bo\'lsa — o\'tadi', () => {
    const user = makeUser(['platform.permissions.manage']);
    expect(activate(['platform.permissions.manage'], user)).toBe(true);
  });

  it("kerakli kod YO'Q bo'lsa — 403 (ForbiddenException)", () => {
    const user = makeUser(['platform.audit.read']);
    expect(() => activate(['platform.permissions.manage'], user)).toThrow(ForbiddenException);
  });

  it('foydalanuvchi umuman yo\'q (request.user undefined) bo\'lsa — 403', () => {
    expect(() => activate(['platform.permissions.manage'], undefined)).toThrow(ForbiddenException);
  });

  it('BIRDAN ORTIQ kod talab qilinsa — BARCHASI bo\'lishi shart (AND)', () => {
    const user = makeUser(['platform.permissions.manage']);
    expect(() => activate(['platform.permissions.manage', 'platform.audit.read'], user)).toThrow(
      ForbiddenException,
    );

    const fullUser = makeUser(['platform.permissions.manage', 'platform.audit.read']);
    expect(activate(['platform.permissions.manage', 'platform.audit.read'], fullUser)).toBe(true);
  });
});
