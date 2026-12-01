import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';
import { SuppliesService } from './supplies.service.js';
import { CreateSupplyDto } from './dto/create-supply.dto.js';
import { QuerySupplyDto } from './dto/query-supply.dto.js';

/**
 * RET-05 — supplier invoices. `supplies.manage` belongs to ADMIN/MENEJER by
 * default (same rule as SEC-03 in `suppliers.controller.ts`). The responses are
 * not masked: whoever is granted the code sees purchase prices and debts.
 */
@ApiTags("Ta'minotchi fakturalari")
@ApiBearerAuth()
@Controller('supplies')
export class SuppliesController {
  constructor(private readonly supplies: SuppliesService) {}

  @Get()
  @RequirePermission('supplies.manage')
  @ApiOperation({ summary: 'Fakturalar ro\'yxati' })
  findAll(@Query() query: QuerySupplyDto, @CurrentUser() user: AuthUser) {
    return this.supplies.findAll(query, user);
  }

  @Get(':id')
  @RequirePermission('supplies.manage')
  @ApiOperation({ summary: 'Bitta faktura (qatorlari bilan)' })
  @ApiResponse({ status: 404, description: 'Faktura topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.supplies.findOne(id, user);
  }

  @Post()
  @RequirePermission('supplies.manage')
  @ApiOperation({ summary: "Yangi faktura — darhol omborga KIRIM qiladi" })
  @ApiResponse({ status: 404, description: "Ta'minotchi, ombor yoki mahsulot topilmadi" })
  @ApiResponse({ status: 400, description: 'Bu faktura raqami allaqachon mavjud' })
  create(@Body() dto: CreateSupplyDto, @CurrentUser() user: AuthUser) {
    return this.supplies.create(dto, user);
  }
}
