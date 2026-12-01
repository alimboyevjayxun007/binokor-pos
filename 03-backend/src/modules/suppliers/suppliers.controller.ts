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
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';

@ApiTags('Yetkazib beruvchilar')
@ApiBearerAuth()
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  // SEC-03 (ACCEPTANCE.md): supplier phone/INN/address are personal data —
  // `suppliers.read` belongs to ADMIN/MENEJER by default.
  @Get()
  @RequirePermission('suppliers.read')
  @ApiOperation({ summary: "Yetkazib beruvchilar ro'yxati" })
  findAll(@Query() dto: QuerySupplierDto, @CurrentUser() user: AuthUser) {
    return this.suppliers.findAll(dto, user);
  }

  @Get(':id')
  @RequirePermission('suppliers.read')
  @ApiOperation({ summary: 'Bitta yetkazib beruvchi' })
  @ApiResponse({ status: 404, description: 'Yetkazib beruvchi topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.suppliers.findOne(id, user);
  }

  @Post()
  @RequirePermission('suppliers.manage')
  @ApiOperation({ summary: "Yangi yetkazib beruvchi qo'shish" })
  create(@Body() dto: CreateSupplierDto, @CurrentUser() user: AuthUser) {
    return this.suppliers.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('suppliers.manage')
  @ApiOperation({ summary: 'Yetkazib beruvchini tahrirlash' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateSupplierDto, @CurrentUser() user: AuthUser) {
    return this.suppliers.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermission('suppliers.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Yetkazib beruvchini o'chirish" })
  @ApiResponse({ status: 409, description: 'Bu yetkazib beruvchining mahsulotlari bor' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.suppliers.remove(id, user);
  }

  // RET-05 — qarz daftari: to'lov yozish, eng eski OCHIQ fakturalarni FIFO
  // tartibida yopadi. By default ADMIN/MENEJER, as in SEC-03.
  @Post(':id/payments')
  @RequirePermission('suppliers.payments.create')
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
  @RequirePermission('suppliers.statement.read')
  @ApiOperation({ summary: "Akt sverka — davr bo'yicha faktura/to'lov tarixi va qoldiq" })
  @ApiResponse({ status: 404, description: 'Yetkazib beruvchi topilmadi' })
  statement(@Param('id', ParseIntPipe) id: number, @Query() query: SupplierStatementQueryDto, @CurrentUser() user: AuthUser) {
    return this.suppliers.statement(id, query, user);
  }
}
