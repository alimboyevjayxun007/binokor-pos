import {
  Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';
import { WarehouseTransfersService } from './warehouse-transfers.service.js';
import { CreateTransferDto } from './dto/create-transfer.dto.js';
import { ReceiveTransferDto } from './dto/receive-transfer.dto.js';
import { QueryTransferDto } from './dto/query-transfer.dto.js';

/**
 * RET-06 — stock transfers between branches. A warehouse process
 * (LOYIHA-BRIEF.md section 3: OMBORCHI handles stock in and out) — by default
 * SOTUVCHI does not hold `warehouse_transfers.manage`.
 */
@ApiTags("Filiallararo ko'chirish")
@ApiBearerAuth()
@Controller('warehouse-transfers')
export class WarehouseTransfersController {
  constructor(private readonly transfers: WarehouseTransfersService) {}

  @Get()
  @RequirePermission('warehouse_transfers.manage')
  @ApiOperation({ summary: "Ko'chirish hujjatlari ro'yxati" })
  findAll(@Query() query: QueryTransferDto, @CurrentUser() user: AuthUser) {
    return this.transfers.findAll(query, user);
  }

  @Get(':id')
  @RequirePermission('warehouse_transfers.manage')
  @ApiOperation({ summary: 'Bitta ko\'chirish hujjati (qatorlari bilan)' })
  @ApiResponse({ status: 404, description: "Ko'chirish hujjati topilmadi" })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.transfers.findOne(id, user);
  }

  @Post()
  @RequirePermission('warehouse_transfers.manage')
  @ApiOperation({ summary: "Yangi ko'chirish — darhol jo'natuvchi ombordan CHIQIM qiladi" })
  @ApiResponse({ status: 400, description: "Bir xil ombordan o'ziga ko'chirish mumkin emas" })
  @ApiResponse({ status: 404, description: 'Ombor yoki mahsulot topilmadi' })
  @ApiResponse({ status: 409, description: "Omborda yetarli qoldiq yo'q" })
  create(@Body() dto: CreateTransferDto, @CurrentUser() user: AuthUser) {
    return this.transfers.create(dto, user);
  }

  @Patch(':id/receive')
  @RequirePermission('warehouse_transfers.manage')
  @ApiOperation({ summary: "Qabul qilish — qabul qiluvchi omborga KIRIM yozadi" })
  @ApiResponse({ status: 404, description: "Ko'chirish hujjati topilmadi" })
  @ApiResponse({ status: 409, description: 'Hujjat allaqachon qabul qilingan yoki bekor qilingan' })
  receive(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReceiveTransferDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.transfers.receive(id, dto, user);
  }

  @Patch(':id/cancel')
  @RequirePermission('warehouse_transfers.manage')
  @ApiOperation({ summary: "Bekor qilish — faqat yo'ldagi hujjat uchun, jo'natuvchi omborga ortga KIRIM" })
  @ApiResponse({ status: 404, description: "Ko'chirish hujjati topilmadi" })
  @ApiResponse({ status: 409, description: "Faqat yo'ldagi hujjatni bekor qilish mumkin" })
  cancel(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.transfers.cancel(id, user);
  }
}
