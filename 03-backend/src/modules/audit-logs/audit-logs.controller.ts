import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLogsService } from './audit-logs.service.js';
import { QueryAuditLogDto } from './dto/query-audit-log.dto.js';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';

/**
 * SYS-02/AUD-02 (ACCEPTANCE-2.md, A.7) — audit log listing.
 *
 * A store user sees only their own store (AUD-01, mandatory filter in the
 * service). SUPERADMIN sees every store and may narrow with `?storeId=`. Both
 * use the `audit_logs.read` code (`role_permissions`).
 */
@ApiTags('Audit jurnali')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly auditLogs: AuditLogsService) {}

  @Get()
  @RequirePermission('audit_logs.read')
  @ApiOperation({ summary: "Audit jurnali ro'yxati (filtr va sahifalash bilan)" })
  findAll(@Query() dto: QueryAuditLogDto, @CurrentUser() user: AuthUser) {
    return this.auditLogs.findAll(dto, user);
  }
}
