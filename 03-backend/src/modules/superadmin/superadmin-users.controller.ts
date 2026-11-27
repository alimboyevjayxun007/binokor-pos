import {
  Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';
import { SuperadminUsersService } from './superadmin-users.service.js';
import { CreateSuperadminUserDto } from './dto/create-superadmin-user.dto.js';
import { UpdateSuperadminUserDto } from './dto/update-superadmin-user.dto.js';
import { AssignStoreDto } from './dto/assign-store.dto.js';
import { QueryPlatformUserDto } from './dto/query-platform-user.dto.js';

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

  /**
   * SA-backend agentining ochiq bandi yopildi — `SuperadminUsersPage`/
   * `SuperadminStoreDetailPage` (B.3/B.2) shu ro'yxatga tayanadi.
   * Sahifalash/qidiruv/filtr + har bir qatorda do'konlar (N+1 YO'Q).
   */
  @Get()
  @ApiOperation({ summary: "Platforma bo'yicha foydalanuvchilar ro'yxati (sahifalash/qidiruv/filtr)" })
  findAll(@Query() dto: QueryPlatformUserDto) {
    return this.service.findAll(dto);
  }

  /** B.4 — `SuperadminUserDetailPage` sarlavhasi (F.I.Sh./email/rol) shu yerdan keladi. */
  @Get(':id')
  @ApiOperation({ summary: "Bitta platforma foydalanuvchisi + uning do'konlari" })
  @ApiResponse({ status: 404, description: 'Foydalanuvchi topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: "Platforma darajasida xodim (yoki yangi SUPERADMIN) yaratish" })
  @ApiResponse({ status: 409, description: 'Email allaqachon band' })
  create(@Body() dto: CreateSuperadminUserDto, @CurrentUser() actor: AuthUser) {
    return this.service.create(dto, actor);
  }

  /**
   * SA-backend ishchi agentining bo'shlig'i — `SuperadminUsersPage.tsx`
   * "Tahrirlash"/"Faollashtirish" tugmalari (`useUpdatePlatformUser`,
   * `superadmin.api.ts:132-137`) shu endpointga tayanadi, ILGARI backendda
   * UMUMAN YO'Q edi (haqiqiy ishlatishda 404).
   */
  @Patch(':id')
  @ApiOperation({ summary: "Platforma foydalanuvchisini tahrirlash (rol/holat/parol ham)" })
  @ApiResponse({ status: 404, description: 'Foydalanuvchi topilmadi' })
  @ApiResponse({ status: 409, description: 'Email allaqachon band' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateSuperadminUserDto) {
    return this.service.update(id, dto);
  }

  /**
   * SA-backend ishchi agentining bo'shlig'i — `SuperadminUsersPage.tsx`
   * "O'chirish" tugmasi (`useDeletePlatformUser`) shu endpointga tayanadi,
   * ILGARI backendda UMUMAN YO'Q edi (haqiqiy ishlatishda 404).
   */
  @Delete(':id')
  @ApiOperation({ summary: "Platforma foydalanuvchisini o'chirish" })
  @ApiResponse({ status: 400, description: "O'z hisobini o'chirishga urinish" })
  @ApiResponse({ status: 404, description: 'Foydalanuvchi topilmadi' })
  @ApiResponse({ status: 409, description: "Bog'liq yozuvlar bor (FK RESTRICT) — o'chirish o'rniga bloklang" })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: AuthUser) {
    return this.service.remove(id, actor);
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
