import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../../common/index.js';

/**
 * Global JWT guard. `@Public()` bilan belgilangan endpointlarni o'tkazib
 * yuboradi. Global bo'lgani uchun yangi endpoint yozilganda himoya
 * "unutilmaydi" — bu xavfsiz standart (secure by default).
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    return isPublic ? true : super.canActivate(context);
  }

  /**
   * Passport standart holatda inglizcha "Unauthorized" qaytaradi. Tizimning
   * qolgan barcha xabarlari o'zbekcha bo'lgani uchun buni ham almashtiramiz —
   * frontend `message` ni to'g'ridan-to'g'ri foydalanuvchiga ko'rsatadi.
   */
  override handleRequest<TUser>(err: unknown, user: TUser, info: unknown): TUser {
    if (err || !user) {
      const expired = info instanceof Error && info.name === 'TokenExpiredError';
      throw (
        (err as Error | undefined) ??
        new UnauthorizedException(
          expired
            ? 'Sessiya muddati tugadi. Iltimos, qaytadan tizimga kiring.'
            : 'Avtorizatsiya talab qilinadi. Iltimos, tizimga kiring.',
        )
      );
    }
    return user;
  }
}
