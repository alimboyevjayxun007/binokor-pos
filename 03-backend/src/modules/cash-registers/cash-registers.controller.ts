import {
  Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';
import { CashRegistersService } from './cash-registers.service.js';
import { CashRegisterQueryDto, CreateCashRegisterDto, UpdateCashRegisterDto } from './dto/cash-register.dto.js';

/**
 * ADR-13 — cash registers of the current store. Reading belongs to the sales
 * roles (ADMIN, MENEJER, SOTUVCHI; only ADMIN/MENEJER see deactivated ones),
 * managing to ADMIN. There is no DELETE: a register is deactivated instead.
 */
@ApiTags('Kassa apparatlari')
@ApiBearerAuth()
@Controller('cash-registers')
export class CashRegistersController {
  constructor(private readonly registers: CashRegistersService) {}

  @Get()
  @RequirePermission('cash_registers.read')
  @ApiOperation({ summary: "Kassa apparatlari ro'yxati (SOTUVCHI faqat faollarini ko'radi)" })
  findAll(@Query() query: CashRegisterQueryDto, @CurrentUser() user: AuthUser) {
    return this.registers.findAll(query, user);
  }

  @Get(':id')
  @RequirePermission('cash_registers.read')
  @ApiOperation({ summary: 'Bitta kassa apparati' })
  @ApiResponse({ status: 404, description: 'Kassa topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.registers.findOne(id, user);
  }

  @Post()
  @RequirePermission('cash_registers.manage')
  @ApiOperation({ summary: "Kassa apparatini qo'shish" })
  @ApiResponse({ status: 400, description: 'NETWORK uchun printer_host, USB uchun printer_name majburiy' })
  @ApiResponse({ status: 404, description: 'Ombor topilmadi' })
  @ApiResponse({ status: 409, description: 'Bu omborda shu nomli kassa allaqachon mavjud' })
  create(@Body() dto: CreateCashRegisterDto, @CurrentUser() user: AuthUser) {
    return this.registers.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('cash_registers.manage')
  @ApiOperation({ summary: 'Kassa apparatini tahrirlash yoki nofaol qilish' })
  @ApiResponse({ status: 404, description: 'Kassa topilmadi' })
  @ApiResponse({ status: 409, description: 'Nom band yoki kassada ochiq smena bor' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCashRegisterDto, @CurrentUser() user: AuthUser) {
    return this.registers.update(id, dto, user);
  }

  @Post(':id/test-print')
  @RequirePermission('cash_registers.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tarmoq printeriga sinov chekini yuborish (faqat NETWORK, faqat LAN manzil)' })
  @ApiResponse({ status: 400, description: 'Printer NETWORK emas yoki manzil LAN emas' })
  @ApiResponse({ status: 502, description: "Printerga ulanib bo'lmadi: <host>:<port>" })
  testPrint(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.registers.testPrint(id, user);
  }
}
