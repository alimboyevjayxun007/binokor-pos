import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SuppliersService } from './suppliers.service.js';
import { CreateSupplierDto } from './dto/create-supplier.dto.js';
import { UpdateSupplierDto } from './dto/update-supplier.dto.js';
import { QuerySupplierDto } from './dto/query-supplier.dto.js';
import { Roles } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

@ApiTags('Yetkazib beruvchilar')
@ApiBearerAuth()
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()
  @ApiOperation({ summary: "Yetkazib beruvchilar ro'yxati" })
  findAll(@Query() dto: QuerySupplierDto) {
    return this.suppliers.findAll(dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Bitta yetkazib beruvchi' })
  @ApiResponse({ status: 404, description: 'Yetkazib beruvchi topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.suppliers.findOne(id);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: "Yangi yetkazib beruvchi qo'shish" })
  create(@Body() dto: CreateSupplierDto) {
    return this.suppliers.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: 'Yetkazib beruvchini tahrirlash' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateSupplierDto) {
    return this.suppliers.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Yetkazib beruvchini o'chirish" })
  @ApiResponse({ status: 409, description: 'Bu yetkazib beruvchining mahsulotlari bor' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.suppliers.remove(id);
  }
}
