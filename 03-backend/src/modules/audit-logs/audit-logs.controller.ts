import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLogsService } from './audit-logs.service.js';
import { QueryAuditLogDto } from './dto/query-audit-log.dto.js';
import { CurrentUser, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

/**
 * SYS-02/AUD-02 (ACCEPTANCE-2.md, A.7) — audit jurnalini ko'rish.
 *
 * ADMIN — faqat o'z do'koni (AUD-01, servis darajasida MAJBURIY filtr).
 * SUPERADMIN — barcha do'konlar, bitta ro'yxatda (AUD-02), ixtiyoriy
 * `?storeId=` bilan toraytirish mumkin. Ikkisi HAM BIR XIL `audit_logs.read`
 * kodiga yoziladi (`role_permissions`, `29-audit-superadmin-permission.sql`)
 * — `@RequirePermission` BU YERDA ishlatilmaydi (faqat `@Roles`), shuning
 * uchun ikki xil kodga ehtiyoj yo'q (PermissionsGuard AND mantig'i bu
 * yerga aralashmaydi).
 */
@ApiTags('Audit jurnali')
@ApiBearerAuth()
@Controller('audit-logs')
@Roles(UserRole.ADMIN, UserRole.SUPERADMIN)
export class AuditLogsController {
  constructor(private readonly auditLogs: AuditLogsService) {}

  @Get()
  @ApiOperation({ summary: "Audit jurnali ro'yxati (filtr va sahifalash bilan)" })
  findAll(@Query() dto: QueryAuditLogDto, @CurrentUser() user: AuthUser) {
    return this.auditLogs.findAll(dto, user);
  }
}
