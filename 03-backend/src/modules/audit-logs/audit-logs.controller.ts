import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLogsService } from './audit-logs.service.js';
import { QueryAuditLogDto } from './dto/query-audit-log.dto.js';
import { CurrentUser, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

/** SYS-02 — audit jurnalini ko'rish, faqat ADMIN uchun. */
@ApiTags('Audit jurnali')
@ApiBearerAuth()
@Controller('audit-logs')
@Roles(UserRole.ADMIN)
export class AuditLogsController {
  constructor(private readonly auditLogs: AuditLogsService) {}

  @Get()
  @ApiOperation({ summary: "Audit jurnali ro'yxati (filtr va sahifalash bilan)" })
  findAll(@Query() dto: QueryAuditLogDto, @CurrentUser() user: AuthUser) {
    return this.auditLogs.findAll(dto, user);
  }
}
