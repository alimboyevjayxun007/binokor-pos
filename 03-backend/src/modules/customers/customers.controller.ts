import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CustomersService } from './customers.service.js';
import { CreateCustomerDto, CustomerPaymentDto, CustomerQueryDto, UpdateCustomerDto } from './dto/customer.dto.js';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';

@ApiTags('Mijozlar')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  // PII niqoblash qoidalari (ACCEPTANCE.md, B-bo'lim): OMBORCHI uchun
  // phone/email/address/inn javobdan olib tashlanadi — 403 emas, maydon
  // darajasida (`CustomersService.withStats`).
  @Get()
  @RequirePermission('customers.read')
  @ApiOperation({ summary: "Mijozlar ro'yxati" })
  findAll(@Query() query: CustomerQueryDto, @CurrentUser() user: AuthUser) {
    return this.customers.findAll(query, user);
  }

  @Get(':id')
  @RequirePermission('customers.read')
  @ApiOperation({ summary: 'Mijoz tafsiloti' })
  @ApiResponse({ status: 404, description: 'Mijoz topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.customers.findOne(id, user);
  }

  // Default matrix (ACCEPTANCE.md B): POST/PATCH /customers → ADMIN/MENEJER/
  // SOTUVCHI, not OMBORCHI (editing customer PII is not a warehouse task).
  @Post()
  @RequirePermission('customers.create')
  @ApiOperation({ summary: 'Yangi mijoz yaratish' })
  create(@Body() dto: CreateCustomerDto, @CurrentUser() user: AuthUser) {
    return this.customers.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('customers.update')
  @ApiOperation({ summary: "Mijoz ma'lumotlarini tahrirlash" })
  @ApiResponse({ status: 404, description: 'Mijoz topilmadi' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCustomerDto, @CurrentUser() user: AuthUser) {
    return this.customers.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermission('customers.delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Mijozni o'chirish" })
  @ApiResponse({ status: 404, description: 'Mijoz topilmadi' })
  @ApiResponse({ status: 409, description: "Bu mijozning sotuvlari bor — o'chirib bo'lmaydi" })
  async remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.customers.remove(id, user);
  }

  // O'RQ-547 (ACCEPTANCE.md): sotuv tarixi bor mijozni jismonan o'chirib
  // bo'lmaydi (409) — buning o'rniga PII anonimlashtiriladi, tarix saqlanadi.
  @Patch(':id/anonymize')
  @RequirePermission('customers.anonymize')
  @ApiOperation({ summary: "Mijozni anonimlashtirish (O'RQ-547)" })
  @ApiResponse({ status: 404, description: 'Mijoz topilmadi' })
  @ApiResponse({ status: 409, description: 'Mijoz allaqachon anonimlashtirilgan' })
  anonymize(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.customers.anonymize(id, user);
  }

  // RET-04 (ACCEPTANCE.md, D-bo'lim): umumiy to'lov — FIFO tartibida eng
  // eski to'lanmagan buyurtmalarni ketma-ket yopadi. Kassa amali — SEC-04
  // bilan bir xil standart rollar (`/orders/:id/payments`ga qarang).
  @Post(':id/payments')
  @RequirePermission('customers.payments.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Mijozning umumiy qarzini yopish (FIFO)" })
  @ApiResponse({ status: 404, description: 'Mijoz topilmadi' })
  @ApiResponse({ status: 409, description: "Ochiq buyurtma yo'q yoki to'lov umumiy qarzdan ko'p" })
  payDebt(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CustomerPaymentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.payDebt(id, dto, user);
  }
}
