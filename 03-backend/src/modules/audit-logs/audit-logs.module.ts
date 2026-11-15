import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../../database/entities/index.js';
import { AuditLogsController } from './audit-logs.controller.js';
import { AuditLogsService } from './audit-logs.service.js';
import { AuditInterceptor } from './audit.interceptor.js';
import { AuditedThrottlerGuard } from './audited-throttler.guard.js';

/**
 * SYS-02 — audit jurnali moduli.
 *
 * `AuditInterceptor` ni `app.module.ts` da `APP_INTERCEPTOR` sifatida
 * ro'yxatdan o'tkazish uchun (xuddi `JwtAuthGuard`/`RolesGuard` kabi)
 * shu modul export qiladi — Nest DI konteyneri uni global modul grafigi
 * orqali topadi.
 */
@Module({
  imports: [TypeOrmModule.forFeature([AuditLog])],
  controllers: [AuditLogsController],
  providers: [AuditLogsService, AuditInterceptor, AuditedThrottlerGuard],
  exports: [AuditLogsService, AuditInterceptor, AuditedThrottlerGuard],
})
export class AuditLogsModule {}
