import {
  CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ALLOW_WHEN_RESTRICTED_KEY } from '../decorators/allow-when-restricted.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { AuthUser } from '../decorators/current-user.decorator.js';
import { UserRole } from '../../database/entities/enums.js';

export const SUBSCRIPTION_REQUIRED_CODE = 'SUBSCRIPTION_REQUIRED';
export const SUBSCRIPTION_REQUIRED_MESSAGE =
  "Obuna muddati tugagan yoki do'kon cheklangan. Obunani yangilash uchun /subscription sahifasiga o'ting.";

/** 402 with a machine-readable `code` (the exception filter passes it through). */
export class SubscriptionRequiredException extends HttpException {
  constructor(message: string = SUBSCRIPTION_REQUIRED_MESSAGE) {
    super({ message, error: 'Payment Required', code: SUBSCRIPTION_REQUIRED_CODE }, HttpStatus.PAYMENT_REQUIRED);
  }
}

/**
 * ADR-16 — global guard (after `PermissionsGuard` in `app.module.ts`). When the
 * caller's store is restricted (`AuthUser.storeRestricted`, filled by
 * `JwtStrategy.validate()` on every request) only `@AllowWhenRestricted()` and
 * `@Public()` routes pass; the rest answers 402 `SUBSCRIPTION_REQUIRED`.
 * SUPERADMIN is never restricted. Data is never deleted: login still works so
 * that the store ADMIN can pay.
 */
@Injectable()
export class SubscriptionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, targets)) return true;

    const user = context.switchToHttp().getRequest<Request & { user?: AuthUser }>().user;
    if (!user || user.role === UserRole.SUPERADMIN || !user.storeRestricted) return true;

    if (this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_WHEN_RESTRICTED_KEY, targets)) return true;
    throw new SubscriptionRequiredException();
  }
}
