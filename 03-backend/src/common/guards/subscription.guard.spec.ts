/** ADR-16 — `SubscriptionGuard`: 402 SUBSCRIPTION_REQUIRED for a restricted store. */
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { SubscriptionGuard, SubscriptionRequiredException } from './subscription.guard.js';
import { ALLOW_WHEN_RESTRICTED_KEY } from '../decorators/allow-when-restricted.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { AuthUser } from '../decorators/current-user.decorator.js';
import { UserRole } from '../../database/entities/enums.js';

function run(user: Partial<AuthUser> | undefined, metadata: Record<string, boolean> = {}): boolean {
  class Fake {}
  const reflector = {
    getAllAndOverride: (key: string) => metadata[key],
  } as unknown as Reflector;
  const context = {
    getHandler: () => Fake,
    getClass: () => Fake,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
  return new SubscriptionGuard(reflector).canActivate(context);
}

const store = (restricted: boolean, role = UserRole.ADMIN): Partial<AuthUser> =>
  ({ id: 1, role, storeId: 1, storeRestricted: restricted });

describe('SubscriptionGuard', () => {
  it('lets everything through for an unrestricted store', () => {
    expect(run(store(false))).toBe(true);
  });
  it('rejects a restricted store with 402 and the SUBSCRIPTION_REQUIRED code', () => {
    let caught: unknown;
    try { run(store(true)); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(SubscriptionRequiredException);
    const exception = caught as SubscriptionRequiredException;
    expect(exception.getStatus()).toBe(402);
    expect(exception.getResponse()).toMatchObject({ code: 'SUBSCRIPTION_REQUIRED' });
  });
  it('@AllowWhenRestricted() routes stay reachable', () => {
    expect(run(store(true), { [ALLOW_WHEN_RESTRICTED_KEY]: true })).toBe(true);
  });
  it('@Public() routes and anonymous requests pass', () => {
    expect(run(undefined)).toBe(true);
    expect(run(store(true), { [IS_PUBLIC_KEY]: true })).toBe(true);
  });
  it('SUPERADMIN is never restricted', () => {
    expect(run({ id: 1, role: UserRole.SUPERADMIN, storeId: null, storeRestricted: true })).toBe(true);
  });
});
