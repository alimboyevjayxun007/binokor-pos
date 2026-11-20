import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SuppliersService } from './suppliers.service.js';
import { CreateSupplierDto } from './dto/create-supplier.dto.js';
import { UpdateSupplierDto } from './dto/update-supplier.dto.js';
import { QuerySupplierDto } from './dto/query-supplier.dto.js';
import { CreateSupplierPaymentDto } from './dto/supplier-payment.dto.js';
import { SupplierStatementQueryDto } from './dto/supplier-statement.dto.js';
import { CurrentUser, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

@ApiTags('Yetkazib beruvchilar')
@ApiBearerAuth()
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  // SEC-03 (ACCEPTANCE.md): ta'minotchining telefon/INN/manzili shaxsiy
  // ma'lumot — faqat boshqaruv darajasi (ADMIN/MENEJER) ko'radi.
  @Get()
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: "Yetkazib beruvchilar ro'yxati" })
  findAll(@Query() dto: QuerySupplierDto, @CurrentUser() user: AuthUser) {
    return this.suppliers.findAll(dto, user);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: 'Bitta yetkazib beruvchi' })
  @ApiResponse({ status: 404, description: 'Yetkazib beruvchi topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.suppliers.findOne(id, user);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: "Yangi yetkazib beruvchi qo'shish" })
  create(@Body() dto: CreateSupplierDto, @CurrentUser() user: AuthUser) {
    return this.suppliers.create(dto, user);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: 'Yetkazib beruvchini tahrirlash' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateSupplierDto, @CurrentUser() user: AuthUser) {
    return this.suppliers.update(id, dto, user);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Yetkazib beruvchini o'chirish" })
  @ApiResponse({ status: 409, description: 'Bu yetkazib beruvchining mahsulotlari bor' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.suppliers.remove(id, user);
  }

  // RET-05 — qarz daftari: to'lov yozish, eng eski OCHIQ fakturalarni FIFO
  // tartibida yopadi. SEC-03 bilan bir xil — faqat ADMIN/MENEJER.
  @Post(':id/payments')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: "Ta'minotchiga to'lov qilish (FIFO fakturalarni yopadi)" })
  @ApiResponse({ status: 404, description: 'Yetkazib beruvchi topilmadi' })
  recordPayment(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateSupplierPaymentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.suppliers.recordPayment(id, dto, user);
  }

  @Get(':id/statement')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: "Akt sverka — davr bo'yicha faktura/to'lov tarixi va qoldiq" })
  @ApiResponse({ status: 404, description: 'Yetkazib beruvchi topilmadi' })
  statement(@Param('id', ParseIntPipe) id: number, @Query() query: SupplierStatementQueryDto, @CurrentUser() user: AuthUser) {
    return this.suppliers.statement(id, query, user);
  }
}
