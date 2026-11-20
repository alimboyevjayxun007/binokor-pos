import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CategoriesService } from './categories.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';
import { QueryCategoryDto } from './dto/query-category.dto.js';
import { CurrentUser, Roles, type AuthUser } from '../../common/index.js';
import { UserRole } from '../../database/entities/enums.js';

@ApiTags('Kategoriyalar')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: "Kategoriyalar ro'yxati" })
  findAll(@Query() dto: QueryCategoryDto, @CurrentUser() user: AuthUser) {
    return this.categories.findAll(dto, user);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: 'Yangi kategoriya yaratish' })
  @ApiResponse({ status: 404, description: 'Ota kategoriya topilmadi' })
  create(@Body() dto: CreateCategoryDto, @CurrentUser() user: AuthUser) {
    return this.categories.create(dto, user);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @ApiOperation({ summary: 'Kategoriyani tahrirlash' })
  @ApiResponse({
    status: 400,
    description: "Kategoriya o'zini yoki o'z ichki kategoriyasini ota qilib ololmaydi",
  })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCategoryDto, @CurrentUser() user: AuthUser) {
    return this.categories.update(id, dto, user);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.MENEJER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Kategoriyani o'chirish" })
  @ApiResponse({ status: 409, description: 'Kategoriyada mahsulotlar bor' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.categories.remove(id, user);
  }
}
