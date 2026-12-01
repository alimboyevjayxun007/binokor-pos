import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission, type AuthUser } from '../../common/index.js';
import { WarehousesService } from './warehouses.service.js';
import { CreateWarehouseDto, UpdateWarehouseDto, WarehouseQueryDto } from './dto/warehouse.dto.js';

@ApiTags('Omborlar')
@ApiBearerAuth()
@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly warehouses: WarehousesService) {}

  @Get()
  @RequirePermission('warehouses.read')
  @ApiOperation({ summary: "Omborlar ro'yxati" })
  findAll(@Query() query: WarehouseQueryDto, @CurrentUser() user: AuthUser) {
    return this.warehouses.findAll(query, user);
  }

  @Get(':id')
  @RequirePermission('warehouses.read')
  @ApiOperation({ summary: 'Bitta ombor' })
  @ApiResponse({ status: 404, description: 'Ombor topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.warehouses.findOne(id, user);
  }

  @Post()
  @RequirePermission('warehouses.manage')
  @ApiOperation({ summary: 'Yangi ombor yaratish (barcha mahsulotlar uchun 0 qoldiq ochiladi)' })
  create(@Body() dto: CreateWarehouseDto, @CurrentUser() user: AuthUser) {
    return this.warehouses.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('warehouses.manage')
  @ApiOperation({ summary: 'Omborni tahrirlash' })
  @ApiResponse({ status: 404, description: 'Ombor topilmadi' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateWarehouseDto, @CurrentUser() user: AuthUser) {
    return this.warehouses.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermission('warehouses.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Omborni o'chirish" })
  @ApiResponse({ status: 409, description: "Omborda qoldiq yoki sotuvlar bor" })
  async remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.warehouses.remove(id, user);
  }
}
