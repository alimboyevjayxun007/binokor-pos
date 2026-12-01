import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';
import { SuperadminPermissionsService } from './superadmin-permissions.service.js';
import { PatchUserPermissionDto } from './dto/patch-user-permission.dto.js';
import { DeleteUserPermissionQueryDto } from './dto/delete-user-permission-query.dto.js';

/**
 * PRM-02/04/06/07 (ACCEPTANCE-2.md, A.5) — foydalanuvchi darajasidagi
 * ruxsat override (grant/revoke). FAQAT SUPERADMIN uchun:
 *
 * - `@Roles(UserRole.SUPERADMIN)` — QATTIQ chegara (PRM-06, do'kon
 *   ADMINi 403 oladi).
 * - `@RequirePermission('platform.permissions.manage')` — PRM-03'ning
 *   "yangi SA/MT endpointi granular ruxsat bilan himoyalanadi" talabining
 *   HAQIQIY, ishlatiladigan namunasi (ikkisi ham qondirilishi SHART — AND,
 *   guard zanjirining tabiiy natijasi).
 */
@ApiTags('Superadmin — foydalanuvchi ruxsatlari')
@ApiBearerAuth()
@Roles(UserRole.SUPERADMIN)
@RequirePermission('platform.permissions.manage')
@Controller('superadmin/users')
export class SuperadminUserPermissionsController {
  constructor(private readonly service: SuperadminPermissionsService) {}

  @Get(':id/permissions')
  @ApiOperation({ summary: "Foydalanuvchining rol-standart VA override ruxsatlari (ALOHIDA ko'rsatiladi)" })
  @ApiResponse({ status: 404, description: 'Foydalanuvchi topilmadi' })
  getUserPermissions(@Param('id', ParseIntPipe) id: number) {
    return this.service.getUserPermissions(id);
  }

  @Patch(':id/permissions')
  @ApiOperation({ summary: 'Ruxsat GRANT/REVOKE qilish (UPSERT)' })
  @ApiResponse({
    status: 400,
    description: "Do'konga biriktirilmagan foydalanuvchi yoki o'zgartirib bo'lmaydigan ruxsat kodi",
  })
  @ApiResponse({ status: 404, description: 'Foydalanuvchi yoki ruxsat kodi topilmadi' })
  setUserPermission(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PatchUserPermissionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.setUserPermission(id, dto, actor);
  }

  @Delete(':id/permissions/:code')
  @ApiOperation({ summary: "Override'ni o'chirish — rol standart holatiga qaytadi" })
  @ApiResponse({ status: 400, description: "Foydalanuvchi ko'rsatilgan do'konga biriktirilmagan" })
  @ApiResponse({ status: 404, description: 'Foydalanuvchi topilmadi yoki bu override mavjud emas' })
  deleteUserPermission(
    @Param('id', ParseIntPipe) id: number,
    @Param('code') code: string,
    @Query() query: DeleteUserPermissionQueryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.deleteUserPermission(id, code, query.store_id, actor);
  }
}
