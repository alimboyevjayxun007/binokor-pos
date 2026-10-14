import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ProductsService } from './products.service.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { QueryProductDto } from './dto/query-product.dto.js';
import { PaginationDto, Roles } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

@ApiTags('Mahsulotlar')
@ApiBearerAuth()
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  // E'tibor: 'low-stock' literal yo'l ':id' dan OLDIN e'lon qilinishi shart,
  // aks holda Nest uni mahsulot ID si deb talqin qilib yuboradi.
  @Get('low-stock')
  @ApiOperation({ summary: 'Kritik qoldiqdagi mahsulotlar (eng kritiklari birinchi)' })
  findLowStock(@Query() dto: PaginationDto) {
    return this.products.findLowStock(dto);
  }

  @Get()
  @ApiOperation({ summary: "Mahsulotlar ro'yxati" })
  findAll(@Query() dto: QueryProductDto) {
    return this.products.findAll(dto);
  }

  @Get(':id')
  @ApiOperation({ summary: "Mahsulot tafsiloti (omborlar bo'yicha qoldiq bilan)" })
  @ApiResponse({ status: 404, description: 'Mahsulot topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.products.findOne(id);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: 'Yangi mahsulot yaratish' })
  @ApiResponse({ status: 409, description: 'SKU allaqachon mavjud' })
  create(@Body() dto: CreateProductDto) {
    return this.products.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: 'Mahsulotni tahrirlash' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProductDto) {
    return this.products.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Mahsulotni o'chirish" })
  @ApiResponse({ status: 409, description: 'Mahsulot sotuvlarda ishtirok etgan' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.products.remove(id);
  }
}
