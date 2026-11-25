import {
  Body, Controller, Delete, Get, Param, ParseIntPipe, Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';
import { SuperadminUsersService } from './superadmin-users.service.js';
import { CreateSuperadminUserDto } from './dto/create-superadmin-user.dto.js';
import { AssignStoreDto } from './dto/assign-store.dto.js';

/**
 * SA-03/SA-04/SA-07 (ACCEPTANCE-2.md) — platforma darajasida xodim
 * yaratish va do'kon biriktirish, FAQAT SUPERADMIN.
 *
 * `@Controller('superadmin/users')` — `superadmin-user-permissions.
 * controller.ts` BILAN BIR XIL prefiks, lekin TO'LIQ yo'llar (`POST
 * /superadmin/users`, `.../:id/stores`) u yerdagi (`.../:id/permissions`)
 * bilan TO'QNASHMAYDI — Nest bir xil prefiksli ikki kontrollerni muammosiz
 * ro'yxatdan o'tkazadi.
 */
@ApiTags('Superadmin — foydalanuvchilar')
@ApiBearerAuth()
@Roles(UserRole.SUPERADMIN)
@RequirePermission('platform.users.manage')
@Controller('superadmin/users')
export class SuperadminUsersController {
  constructor(private readonly service: SuperadminUsersService) {}

  @Post()
  @ApiOperation({ summary: "Platforma darajasida xodim (yoki yangi SUPERADMIN) yaratish" })
  @ApiResponse({ status: 409, description: 'Email allaqachon band' })
  create(@Body() dto: CreateSuperadminUserDto, @CurrentUser() actor: AuthUser) {
    return this.service.create(dto, actor);
  }

  @Post(':id/stores')
  @ApiOperation({ summary: "Foydalanuvchini do'konga biriktirish" })
  @ApiResponse({ status: 400, description: "SUPERADMIN roli do'konga biriktirilmaydi" })
  @ApiResponse({ status: 404, description: "Foydalanuvchi yoki do'kon topilmadi" })
  @ApiResponse({ status: 409, description: 'Foydalanuvchi allaqachon shu do\'konga biriktirilgan' })
  assignStore(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AssignStoreDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.assignStore(id, dto.store_id, actor);
  }

  @Get(':id/stores')
  @ApiOperation({ summary: "Foydalanuvchining barcha do'konlari ro'yxati" })
  @ApiResponse({ status: 404, description: 'Foydalanuvchi topilmadi' })
  listStores(@Param('id', ParseIntPipe) id: number) {
    return this.service.listStores(id);
  }

  @Delete(':id/stores/:storeId')
  @ApiOperation({ summary: "Do'konga biriktirishni olib tashlash (ruxsat override'lari HAM o'chadi)" })
  @ApiResponse({ status: 404, description: "Foydalanuvchi, do'kon yoki biriktirish topilmadi" })
  removeStore(
    @Param('id', ParseIntPipe) id: number,
    @Param('storeId', ParseIntPipe) storeId: number,
  ) {
    return this.service.removeStoreAssignment(id, storeId);
  }
}
