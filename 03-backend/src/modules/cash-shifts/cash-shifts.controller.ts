import {
  Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CashShiftsService } from './cash-shifts.service.js';
import { CashShiftQueryDto, CloseCashShiftDto, OpenCashShiftDto } from './dto/cash-shift.dto.js';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';

/**
 * POS-03 (ACCEPTANCE.md, E-bo'lim) — kassa smenasi (X/Z hisobot).
 *
 * Default access: a cashier opens, closes and reads the X report of their own
 * shift (SOTUVCHI, ADMIN, MENEJER); the full history belongs to ADMIN/MENEJER
 * and force-close to ADMIN. Permissions can be granted per user, but only
 * ADMIN/MENEJER may close a shift opened by somebody else (see the service).
 */
@ApiTags('Kassa smenasi')
@ApiBearerAuth()
@Controller('cash-shifts')
export class CashShiftsController {
  constructor(private readonly cashShifts: CashShiftsService) {}

  @Get()
  @RequirePermission('cash_shifts.read')
  @ApiOperation({ summary: "Kassa smenalari tarixi (ADMIN/MENEJER)" })
  findAll(@Query() dto: CashShiftQueryDto, @CurrentUser() user: AuthUser) {
    return this.cashShifts.findAll(dto, user, dto.warehouseId, dto.status);
  }

  @Get('current')
  @RequirePermission('cash_shifts.current.read')
  @ApiQuery({ name: 'warehouseId', required: true, type: Number })
  @ApiQuery({ name: 'cashRegisterId', required: false, type: Number, description: "ADR-13 — kassa bo'yicha filtr" })
  @ApiOperation({ summary: "Joriy ochiq smena — X-hisobot (yopmaydi)" })
  @ApiResponse({ status: 404, description: 'Bu omborda sizning ochiq kassa smenangiz topilmadi' })
  current(
    @Query('warehouseId', ParseIntPipe) warehouseId: number,
    @CurrentUser() user: AuthUser,
    @Query('cashRegisterId', new ParseIntPipe({ optional: true })) cashRegisterId?: number,
  ) {
    return this.cashShifts.current(warehouseId, user, cashRegisterId);
  }

  @Post()
  @RequirePermission('cash_shifts.open')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Kassa smenasini ochish' })
  @ApiResponse({ status: 400, description: "Omborda faol kassa bor, lekin kassa tanlanmagan; kassa boshqa omborniki yoki nofaol" })
  @ApiResponse({ status: 404, description: 'Kassa topilmadi' })
  @ApiResponse({ status: 409, description: 'Ombor/kassada yoki foydalanuvchida allaqachon ochiq smena bor' })
  open(@Body() dto: OpenCashShiftDto, @CurrentUser() user: AuthUser) {
    return this.cashShifts.open(dto, user);
  }

  @Patch(':id/close')
  @RequirePermission('cash_shifts.close')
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
  @RequirePermission('cash_shifts.force_close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Ochiq qolgan smenani majburan yopish (ADMIN, natija 'tasdiqlanmagan')" })
  @ApiResponse({ status: 409, description: 'Bu kassa smenasi allaqachon yopilgan' })
  forceClose(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.cashShifts.forceClose(id, user);
  }
}
