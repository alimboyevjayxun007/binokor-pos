import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { UserRole } from '../../database/entities/enums.js';

/** JWT dan ochilgan foydalanuvchi ma'lumoti. */
export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
}

/**
 * Kontrollerda joriy foydalanuvchini oladi:
 * `@CurrentUser() user: AuthUser`
 */
export const CurrentUser = createParamDecorator(
  (data: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const user = request.user;
    return data && user ? user[data] : user;
  },
);
