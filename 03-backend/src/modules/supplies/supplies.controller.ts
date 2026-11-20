import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';
import { SuppliesService } from './supplies.service.js';
import { CreateSupplyDto } from './dto/create-supply.dto.js';
import { QuerySupplyDto } from './dto/query-supply.dto.js';

/**
 * RET-05 — ta'minotchi fakturalari. Butun kontroller faqat ADMIN/MENEJER ga
 * ochiq (SEC-03 bilan bir xil qoida — `suppliers.controller.ts`): kelish
 * narxi va qarz ma'lumoti OMBORCHI/SOTUVCHI uchun UMUMAN ko'rinmaydi.
 */
@ApiTags("Ta'minotchi fakturalari")
@ApiBearerAuth()
@Roles(UserRole.ADMIN, UserRole.MENEJER)
@Controller('supplies')
export class SuppliesController {
  constructor(private readonly supplies: SuppliesService) {}

  @Get()
  @ApiOperation({ summary: 'Fakturalar ro\'yxati' })
  findAll(@Query() query: QuerySupplyDto, @CurrentUser() user: AuthUser) {
    return this.supplies.findAll(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Bitta faktura (qatorlari bilan)' })
  @ApiResponse({ status: 404, description: 'Faktura topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.supplies.findOne(id, user);
  }

  @Post()
  @ApiOperation({ summary: "Yangi faktura — darhol omborga KIRIM qiladi" })
  @ApiResponse({ status: 404, description: "Ta'minotchi, ombor yoki mahsulot topilmadi" })
  @ApiResponse({ status: 400, description: 'Bu faktura raqami allaqachon mavjud' })
  create(@Body() dto: CreateSupplyDto, @CurrentUser() user: AuthUser) {
    return this.supplies.create(dto, user);
  }
}
