import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RequirePermission, Roles } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';
import { SuperadminTariffsService } from './superadmin-tariffs.service.js';
import {
  CreateTariffDto, QueryTariffDto, SetTariffActiveDto, UpdateTariffDto,
} from './dto/tariff.dto.js';

/** ADR-15 — tariff management, SUPERADMIN only (`@Roles` + `platform.tariffs.manage`). */
@ApiTags('Superadmin — tariflar')
@ApiBearerAuth()
@Roles(UserRole.SUPERADMIN)
@RequirePermission('platform.tariffs.manage')
@Controller('superadmin/tariffs')
export class SuperadminTariffsController {
  constructor(private readonly service: SuperadminTariffsService) {}

  @Get()
  @ApiOperation({ summary: "Tariflar ro'yxati (faol va nofaol) + obunachilar soni" })
  findAll(@Query() dto: QueryTariffDto) {
    return this.service.findAll(dto);
  }

  @Post()
  @ApiOperation({ summary: 'Tarif yaratish' })
  @ApiResponse({ status: 409, description: 'Kod band' })
  create(@Body() dto: CreateTariffDto) {
    return this.service.create(dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Tarif tafsiloti' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Patch(':id/active')
  @ApiOperation({ summary: 'Tarifni faol/nofaol qilish (o\'chirilmaydi)' })
  setActive(@Param('id', ParseIntPipe) id: number, @Body() dto: SetTariffActiveDto) {
    return this.service.setActive(id, dto.is_active);
  }

  @Patch(':id')
  @ApiOperation({ summary: "Tarifni tahrirlash (kod o'zgarmaydi; limit null = cheksiz)" })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateTariffDto) {
    return this.service.update(id, dto);
  }
}
