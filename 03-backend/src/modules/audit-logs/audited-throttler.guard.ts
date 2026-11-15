import { Injectable } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions, InjectThrottlerStorage, ThrottlerGuard,
  type ThrottlerLimitDetail, type ThrottlerModuleOptions, type ThrottlerStorage,
} from '@nestjs/throttler';
import type { Request } from 'express';
import { AuditLogsService } from './audit-logs.service.js';
import type { AuthUser } from '../../common/index.js';

interface RequestWithUser extends Request {
  user?: AuthUser;
}

/**
 * SYS-01 + SYS-02 (ACCEPTANCE.md): oddiy `ThrottlerGuard`, lekin limitdan
 * oshganda (429) buni audit jurnaliga ham yozadi ("Limitdan oshish SYS-02
 * audit jurnaliga yoziladi"). Oddiy `ThrottlerGuard` buni o'zi qila
 * olmaydi — u so'rovni `AuditInterceptor`ga YETMASDAN rad etadi (guard
 * interceptor zanjiridan OLDIN ishlaydi).
 */
@Injectable()
export class AuditedThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    reflector: Reflector,
    private readonly auditLogs: AuditLogsService,
  ) {
    super(options, storageService, reflector);
  }

  protected override async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const path = (req.originalUrl ?? req.url ?? '').split('?')[0] ?? '';
    const entity = path.replace(/^\/api\/v1\/?/, '').split('/')[0] || 'root';

    await this.auditLogs.record({
      user_id: req.user?.id ?? null,
      user_role: req.user?.role ?? null,
      action: 'RATE_LIMITED',
      entity,
      entity_id: null,
      method: req.method,
      path: path.slice(0, 255),
      status_code: 429,
      ip_address: req.ip ? req.ip.slice(0, 64) : null,
      user_agent: req.headers['user-agent']?.toString().slice(0, 500) ?? null,
      summary: null,
    });

    return super.throwThrottlingException(context, throttlerLimitDetail);
  }
}
