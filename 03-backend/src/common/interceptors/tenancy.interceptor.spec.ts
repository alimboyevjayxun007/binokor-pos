/**
 * `TenancyInterceptor` — which routes a SUPERADMIN (no store context) may reach.
 * Real `Reflector` and real decorators; no HTTP and no database.
 */
import 'reflect-metadata';
import { ForbiddenException, type CallHandler, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { TenancyInterceptor } from './tenancy.interceptor.js';
import { RequirePermission } from '../decorators/require-permission.decorator.js';
import { Roles } from '../decorators/roles.decorator.js';
import { UserRole } from '../../database/entities/enums.js';

class StoreController {
  @RequirePermission('audit_logs.read')
  guardedByPermission() {}

  @Roles(UserRole.SUPERADMIN)
  guardedByRole() {}

  @RequirePermission()
  emptyPermission() {}

  undecorated() {}
}

class UnitsController {
  undecorated() {}
}

function intercept(controller: new () => object, handler: string, role: UserRole) {
  const context = {
    getHandler: () => (controller.prototype as Record<string, unknown>)[handler],
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({ user: { id: 1, role, storeId: null } }) }),
  } as unknown as ExecutionContext;
  const handle = vi.fn(() => of('ok'));
  const next: CallHandler = { handle };
  const result = firstValueFrom(new TenancyInterceptor(new Reflector()).intercept(context, next));
  return { result, handle };
}

describe('TenancyInterceptor — SUPERADMIN access', () => {
  it('lets a route guarded by @RequirePermission through (PermissionsGuard already decided)', async () => {
    const { result } = intercept(StoreController, 'guardedByPermission', UserRole.SUPERADMIN);
    await expect(result).resolves.toBe('ok');
  });

  it('lets a route guarded by @Roles through', async () => {
    const { result } = intercept(StoreController, 'guardedByRole', UserRole.SUPERADMIN);
    await expect(result).resolves.toBe('ok');
  });

  it('lets a global exception controller through', async () => {
    const { result } = intercept(UnitsController, 'undecorated', UserRole.SUPERADMIN);
    await expect(result).resolves.toBe('ok');
  });

  it.each(['undecorated', 'emptyPermission'])('rejects %s without reaching the handler', async (handler) => {
    const { result, handle } = intercept(StoreController, handler, UserRole.SUPERADMIN);
    await expect(result).rejects.toBeInstanceOf(ForbiddenException);
    expect(handle).not.toHaveBeenCalled();
  });

  it('does not restrict store roles', async () => {
    const { result } = intercept(StoreController, 'undecorated', UserRole.SOTUVCHI);
    await expect(result).resolves.toBe('ok');
  });
});
