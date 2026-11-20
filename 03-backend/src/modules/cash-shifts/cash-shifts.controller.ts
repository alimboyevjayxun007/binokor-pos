import {
  Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CashShiftsService } from './cash-shifts.service.js';
import { CashShiftQueryDto, CloseCashShiftDto, OpenCashShiftDto } from './dto/cash-shift.dto.js';
import { CurrentUser, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

/**
 * POS-03 (ACCEPTANCE.md, E-bo'lim) — kassa smenasi (X/Z hisobot).
 *
 * Rollar: kassir o'z smenasini ochadi/yopadi/X-hisobotini ko'radi
 * (`SOTUVCHI` + `ADMIN`/`MENEJER`); to'liq TARIX (`GET /cash-shifts`) va
 * majburan yopish (`force-close`) faqat `ADMIN`/`MENEJER`/`ADMIN`.
 */
@ApiTags('Kassa smenasi')
@ApiBearerAuth()
@Controller('cash-shifts')
export class CashShiftsController {
  constructor(private readonly cashShifts: CashShiftsService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: "Kassa smenalari tarixi (ADMIN/MENEJER)" })
  findAll(@Query() dto: CashShiftQueryDto, @CurrentUser() user: AuthUser) {
    return this.cashShifts.findAll(dto, user, dto.warehouseId, dto.status);
  }

  @Get('current')
  @Roles(UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI)
  @ApiQuery({ name: 'warehouseId', required: true, type: Number })
  @ApiOperation({ summary: "Joriy ochiq smena — X-hisobot (yopmaydi)" })
  @ApiResponse({ status: 404, description: 'Bu omborda ochiq kassa smenasi topilmadi' })
  current(@Query('warehouseId', ParseIntPipe) warehouseId: number, @CurrentUser() user: AuthUser) {
    return this.cashShifts.current(warehouseId, user);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Kassa smenasini ochish' })
  @ApiResponse({ status: 409, description: 'Bu ombor uchun allaqachon ochiq kassa smenasi mavjud' })
  open(@Body() dto: OpenCashShiftDto, @CurrentUser() user: AuthUser) {
    return this.cashShifts.open(dto, user);
  }

  @Patch(':id/close')
  @Roles(UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI)
  @ApiOperation({ summary: 'Kassa smenasini yopish — Z-hisobot' })
  @ApiResponse({ status: 403, description: "Faqat o'zingiz ochgan smenani yopa olasiz" })
  @ApiResponse({ status: 409, description: 'Bu kassa smenasi allaqachon yopilgan' })
  close(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CloseCashShiftDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.cashShifts.close(id, dto, user);
  }

  // ACCEPTANCE.md POS-03 "chekka holatlar" — ADMIN ochiq qolgan smenani majburan yopadi.
  @Post(':id/force-close')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Ochiq qolgan smenani majburan yopish (ADMIN, natija 'tasdiqlanmagan')" })
  @ApiResponse({ status: 409, description: 'Bu kassa smenasi allaqachon yopilgan' })
  forceClose(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.cashShifts.forceClose(id, user);
  }
}
