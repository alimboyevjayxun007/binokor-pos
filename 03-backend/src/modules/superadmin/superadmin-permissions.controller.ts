import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';
import { SuperadminPermissionsService } from './superadmin-permissions.service.js';

/**
 * PRM-01 (ACCEPTANCE-2.md) — ruxsat kataloogini ko'rish: SUPERADMIN yangi
 * ruxsat berishdan OLDIN qaysi kodlar mavjudligini bilishi kerak.
 *
 * `@Roles(UserRole.SUPERADMIN)` QATTIQ — PRM-06 bilan BIR XIL qoida
 * (do'kon ADMINi UMUMAN kira olmaydi, 403).
 */
@ApiTags('Superadmin — ruxsatlar')
@ApiBearerAuth()
@Roles(UserRole.SUPERADMIN)
@Controller('superadmin/permissions')
export class SuperadminPermissionsController {
  constructor(private readonly service: SuperadminPermissionsService) {}

  @Get()
  @ApiOperation({ summary: "Barcha mavjud ruxsat kodlari ro'yxati" })
  list() {
    return this.service.listPermissions();
  }
}
