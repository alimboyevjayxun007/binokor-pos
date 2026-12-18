import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ProductsService } from './products.service.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { QueryProductDto } from './dto/query-product.dto.js';
import { CurrentUser, PaginationDto, RequirePermission, type AuthUser } from '../../common/index.js';

@ApiTags('Mahsulotlar')
@ApiBearerAuth()
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  // E'tibor: 'low-stock' literal yo'l ':id' dan OLDIN e'lon qilinishi shart,
  // aks holda Nest uni mahsulot ID si deb talqin qilib yuboradi.
  @Get('low-stock')
  @RequirePermission('products.read')
  @ApiOperation({ summary: 'Kritik qoldiqdagi mahsulotlar (eng kritiklari birinchi)' })
  findLowStock(@Query() dto: PaginationDto, @CurrentUser() user: AuthUser) {
    return this.products.findLowStock(dto, user);
  }

  // POS-01 (ACCEPTANCE.md, E-bo'lim) — `'barcode/:code'` ikki segmentli yo'l
  // bo'lgani uchun `':id'` (bitta segment) bilan HECH QACHON to'qnashmaydi,
  // lekin boshqa statik yo'llar bilan BIR XIL joyda, `:id`dan OLDIN turadi.
  @Get('barcode/:code')
  @RequirePermission('products.read')
  @ApiOperation({ summary: "Shtrix-kod bo'yicha tez qidiruv (skaner)" })
  @ApiResponse({ status: 404, description: "Bu shtrix-kodli mahsulot topilmadi" })
  findByBarcode(
    @Param('code') code: string,
    @CurrentUser() user: AuthUser,
    @Query('warehouseId') warehouseId?: string,
  ) {
    // Review finding: `Number('abc')` is NaN and reached the database as a 500.
    if (warehouseId !== undefined && warehouseId !== '' && !/^[1-9]\d{0,9}$/.test(warehouseId)) {
      throw new BadRequestException("Ombor ID musbat butun son bo'lishi kerak");
    }
    const parsedWarehouseId = warehouseId !== undefined && warehouseId !== '' ? Number(warehouseId) : undefined;
    return this.products.findByBarcode(code, user, parsedWarehouseId);
  }

  @Get()
  @RequirePermission('products.read')
  @ApiOperation({ summary: "Mahsulotlar ro'yxati" })
  findAll(@Query() dto: QueryProductDto, @CurrentUser() user: AuthUser) {
    return this.products.findAll(dto, user);
  }

  @Get(':id')
  @RequirePermission('products.read')
  @ApiOperation({ summary: "Mahsulot tafsiloti (omborlar bo'yicha qoldiq bilan)" })
  @ApiResponse({ status: 404, description: 'Mahsulot topilmadi' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.products.findOne(id, user);
  }

  @Post()
  @RequirePermission('products.create')
  @ApiOperation({ summary: 'Yangi mahsulot yaratish' })
  @ApiResponse({ status: 409, description: 'SKU allaqachon mavjud' })
  create(@Body() dto: CreateProductDto, @CurrentUser() user: AuthUser) {
    return this.products.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('products.update')
  @ApiOperation({ summary: 'Mahsulotni tahrirlash' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProductDto, @CurrentUser() user: AuthUser) {
    return this.products.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermission('products.delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Mahsulotni o'chirish" })
  @ApiResponse({ status: 409, description: 'Mahsulot sotuvlarda ishtirok etgan' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.products.remove(id, user);
  }
}
